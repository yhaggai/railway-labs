import type { Route } from './routes.ts';

/** All timestamps are elapsed seconds on a single monotonic clock. */
export type TrackingInput =
  | { type:'gps'; time:number; latitude:number; longitude:number; accuracy:number; speed?:number|null }
  | { type:'motion'; time:number; acceleration:number; rotation:number }
  | { type:'tick'; time:number };
export type CandidateRoute = { id:string; line?:string; directionId?:number; route:Route };
export type TrackingState = {
  status:'searching'|'possible'|'tracking'|'uncertain'|'not-detected';
  routeId:string|null; nextStation:string|null; previousStation:string|null;
  progressKind:'gps'|'estimated'|'arrived'|null; progress:number|null; meters:number|null; speed:number|null; confidence:number;
  level:'underground'|'surface'|'unknown'; etaSeconds:number|null;
  stationConfidence:number; positionConfidence:number; uncertaintyMeters:number|null;
  direction:string|null; candidates:string[]; motionState:string; gpsAge:number|null;
  rawGps:Extract<TrackingInput,{type:"gps"}>|null; reason:string; correction:string|null;
  atStation:string|null; event:{type:"arrival"|"departure";station:string;time:number}|null;
};
type Fix=Extract<TrackingInput,{type:'gps'}>;
type Match={source:CandidateRoute; meters:number;offset:number};
type Observation={time:number;matches:Match[]};
const clamp=(x:number)=>Math.max(0,Math.min(1,x));
const nearest=(m:Match)=>m.source.route.stops.reduce((a,b)=>
  Math.abs(b.position.meters-m.meters)<Math.abs(a.position.meters-m.meters)?b:a);

/** Forward-only filter. Scores are heuristic evidence, not probabilities. */
export class TrackingEngine {
  private routes:CandidateRoute[];
  private history:Observation[]=[];
  private matches:Match[]=[];
  private now=-Infinity;
  private raw:Fix|null=null;
  private fix:Fix|null=null;
  private speed=0;
  private motion=0;
  private movingSeconds=0;
  private departureTime=-Infinity;
  private runningTime=0;
  private approachAnchor:{station:number;run:number;remaining:number}|null=null;
  private coarse:Observation|null=null;
  private platformSince=Infinity;
  private platformId:number|null=null;
  private motionRun=0;
  private lastRun=-Infinity;
  private lastMotion=-Infinity;
  private quietSince=Infinity;
  private rested=false;
  private off=0;
  private reason='Waiting for distinct railway fixes';
  private correction:string|null=null;
  private event:TrackingState['event']=null;
  private dwell:number|null=null;
  private passed:number|null=null;
  private recent=new Map<string,number>();

  constructor(routes:CandidateRoute[]){
    this.routes=routes.filter(r=>r.route.stops.length>1);
  }
  ingest(input:TrackingInput):TrackingState{
    if(!Number.isFinite(input.time)||input.time<this.now)return this.state();
    if(this.now-this.lastMotion<3){
      const dt=Math.min(2,input.time-this.now);
      if(this.motion>.3)this.movingSeconds+=dt;
      if(this.now-this.lastRun<3)this.runningTime+=dt;
    }
    this.now=input.time;
    if(input.type==='motion'&&[input.acceleration,input.rotation].every(Number.isFinite)){
      const gap=this.now-this.lastMotion;
      if(gap>3)this.quietSince=Infinity;
      const evidence=input.rotation<35&&input.acceleration>.19&&input.acceleration<2.6?1:0;
      this.motion+=(evidence-this.motion)*(1-Math.exp(-gap/2));
      // Integrate sustained vibration, allowing short quiet intervals between samples.
      if(gap>3)this.motionRun=0;
      if(this.motion>.38&&input.rotation<20){
        this.motionRun+=Math.min(gap,1);this.lastRun=this.now;
      }else if(this.now-this.lastRun>1)this.motionRun=0;
      this.lastMotion=this.now;
      this.quietSince=input.acceleration<.19&&input.rotation<10?Math.min(this.quietSince,this.now):Infinity;
      if(this.dwell!==null&&this.motion<.2)this.rested=true;
    }
    if(input.type==='gps')this.observe(input);
    this.detectStop();
    this.updateApproach();
    return this.state();
  }
  private reset(reason:string){
    this.matches=[];this.history=[];this.dwell=this.passed=null;
    this.departureTime=-Infinity;this.coarse=null;this.platformId=null;
    this.speed=0;this.fix=null;this.event=null;this.correction=reason;
  }
  private observe(g:Fix){
    this.raw=g;
    if(![g.latitude,g.longitude,g.accuracy].every(Number.isFinite)||Math.abs(g.latitude)>90||
       Math.abs(g.longitude)>180||g.accuracy<=0||g.accuracy>100){
      this.reason='Ignored invalid or low accuracy GPS';return;
    }
    const key=g.latitude+','+g.longitude;
    for(const [k,t] of this.recent)if(this.now-t>180)this.recent.delete(k);
    if(this.recent.has(key)||this.fix&&this.fix.latitude===g.latitude&&this.fix.longitude===g.longitude){
      this.reason='Repeated coordinates ignored';return;
    }
    this.recent.set(key,this.now);
    // Always project against every service and direction, including after a gap.
    const matches=this.routes.map(source=>({source,...source.route.track.project([g.longitude,g.latitude] as [number,number])}))
      .filter(m=>m.offset<=Math.min(48,Math.max(this.matches.length&&(g.speed==null||this.dwell!==null)?42:22,g.accuracy*1.25))).sort((a,b)=>a.offset-b.offset);
    // A coarse underground fix can support a later station-to-station
    // direction decision, but never updates position, speed or GPS freshness.
    if(g.accuracy>50){
      if(!this.matches.length&&this.now-this.lastMotion<3){
        const near=matches.filter(m=>Math.abs(nearest(m).position.meters-m.meters)<100);
        if(near.length&&!this.coarse)this.coarse={time:this.now,matches:near};
      }
      this.reason='Coarse GPS excluded from position';return;
    }
    if(!matches.length){
      if(++this.off>=2)this.reset('Successive fixes outside railway');
      this.reason='Outside railway corridor';return;
    }
    this.off=0;
    const dt=this.now-(this.fix?.time??-Infinity);
    const old=this.history.at(-1);
    const delta=(m:Match,o:Observation)=>m.meters-(o.matches.find(p=>p.source===m.source)?.meters??NaN);
    if(old&&(dt>180||!matches.some(m=>Math.abs(delta(m,old))<=35*dt+80))){
      this.reset('Discontinuous GPS — reacquiring across all routes');
    }
    this.history=this.history.filter(o=>this.now-o.time<=180);
    if(this.matches.length&&this.history.length&&this.now-this.history[0].time>=150&&
       !this.history.some(o=>matches.some(m=>Math.abs(delta(m,o))>85))){
      this.reset('No meaningful movement for 150 seconds');
    }
    // Prefer recent, significant displacement. Short GPS steps accumulate against
    // earlier observations. A stationary cluster cannot establish direction.
    if(this.coarse&&this.now-this.coarse.time>150)this.coarse=null;
    const prior=this.coarse;
    const seed=prior&&this.now-prior.time>25&&matches.some(m=>
      Math.abs(nearest(m).position.meters-m.meters)<100&&Math.abs(delta(m,prior))>400);
    const threshold=g.speed==null?110:85;
    const anchor=this.history.findLast(o=>matches.some(m=>Math.abs(delta(m,o))>threshold))??
      (seed?prior:undefined);
    if(anchor){
      const elapsed=this.now-anchor.time;
      const forward=matches.filter(m=>{
        const d=delta(m,anchor);
        const previous=anchor.matches.find(p=>p.source===m.source);
        const stationPair=previous&&Math.abs(nearest(previous).position.meters-previous.meters)<95&&
          Math.abs(nearest(m).position.meters-m.meters)<95;
        return d>80&&d/elapsed>=2.6&&d/elapsed<=35&&
          (this.history.length>=2||!!stationPair||g.speed!=null&&g.speed>3);
      });
      if(forward.length){
        if(this.matches.length&&!this.matches.some(m=>forward.some(f=>f.source===m.source))){
          this.correction='Direction or branch changed';this.dwell=this.passed=null;this.event=null;
        }else if(dt>12)this.correction='Reacquired after '+Math.round(dt)+' s without accepted GPS';
        this.matches=forward;this.coarse=null;
        const observed=delta(forward[0],anchor)/elapsed;
        this.speed=g.speed!=null&&g.speed>=0&&g.speed<=35?g.speed:observed;
      }else if(!this.matches.length||elapsed<4){
        this.matches=[];
      }else{
        this.matches=matches.filter(m=>this.matches.some(p=>p.source===m.source));
      }
    }else{
      this.matches=matches.filter(m=>this.matches.some(p=>p.source===m.source));
    }
    this.history.push({time:this.now,matches});
    this.fix=g;this.movingSeconds=0;
    if(g.speed!=null&&g.speed>=0&&g.speed<=35)this.speed=g.speed;
    this.reason=this.matches.length?'Forward displacement along track':'Waiting for sustained directional movement';
  }
  // Stop-centre coordinates are not platform boundaries. Keep the inbound
  // segment selected throughout the approach, even if GPS overshoots it.
  private platform(m:Match){
    const stop=nearest(m);
    const radius=this.fix?.speed==null?110:35;
    return stop.station.id!==this.passed&&Math.abs(stop.position.meters-m.meters)<=radius?stop:null;
  }
  private leg(m:Match){
    const stops=m.source.route.stops;
    const i=stops.findIndex(s=>s.station.id===this.passed);
    if(i<0||!stops[i+1]||!Number.isFinite(this.departureTime))return null;
    const start=stops[i].position.meters,end=stops[i+1].position.meters;
    const length=end-start;
    if(m.meters<start-115||m.meters>end+110)return null;
    // GTFS medians include timetable slack. Bound the running time by
    // plausible cruise speed plus acceleration and braking time.
    const seconds=Math.min(stops[i].scheduled.median,length/14+14);
    const elapsed=this.now-this.departureTime;
    const fraction=clamp(this.runningTime/seconds);
    return {start,end,length,seconds,elapsed,fraction};
  }
  private estimate(m:Match){
    const age=this.now-this.fix!.time;
    const stops=m.source.route.stops;
    const held=stops.find(s=>s.station.id===this.dwell);
    if(held)return held.position.meters;
    const approach=this.platform(m);
    if(approach){
      const inbound=approach.position.meters-.1;
      if(this.fix!.speed==null)return inbound;
      if(this.fix!.speed<4&&age<6)return Math.min(inbound,m.meters+age*this.speed);
    }
    const leg=this.leg(m);
    if(leg&&Math.abs(m.meters-leg.start)<115&&(this.fix!.speed==null||age>8)){
      return leg.start+leg.length*Math.min(.92,leg.fraction);
    }
    const base=Math.max(m.meters,leg?.start??0);
    const i=stops.findLastIndex(s=>s.position.meters<=base);
    const next=stops[i+1];
    if(i<0||!next)return base;
    const cruise=(next.position.meters-stops[i].position.meters)/Math.max(1,stops[i].scheduled.median);
    const advance=Math.min(age,6)*this.speed+Math.max(0,this.movingSeconds-6)*cruise;
    return Math.min(next.position.meters-.1,base+advance);
  }
  // Underground fixes often jump from one platform to the next. Use the first
  // destination fix as a distance bound, not as proof of arrival. Only active
  // motion advances this estimate. Repeated platform fixes don't restart it.
  private updateApproach(){
    const m=this.matches[0];
    const leg=m&&this.leg(m);
    const stop=m&&this.platform(m);
    if(!leg||!stop||this.dwell!==null||stop.position.meters!==leg.end){
      this.approachAnchor=null;
      return;
    }
    if(this.approachAnchor?.station!==stop.station.id){
      this.approachAnchor={
        station:stop.station.id,run:this.runningTime,
        remaining:Math.max(leg.end-m.meters,this.fix!.accuracy+m.offset)
      };
    }
  }
  private detectStop(){
    const m=this.matches[0];
    if(!m||!this.fix||this.off||this.now-this.fix.time>180)return;
    const age=this.now-this.fix.time;
    const fresh=this.now-this.lastMotion<3;
    const stops=m.source.route.stops;
    if(this.dwell!==null){
      const stop=stops.find(s=>s.station.id===this.dwell);
      if(!stop){this.dwell=null;return;}
      const distance=m.meters-stop.position.meters;
      const moved=distance>120||(distance>45&&(this.fix.speed??0)>3&&
        this.fix.accuracy<=15&&(!fresh||this.motion>.45));
      const vibration=fresh&&this.motionRun>=5&&this.now-this.event!.time>(this.rested?10:24)&&
        (age>6||this.fix.speed==null);
      if(moved||vibration){
        this.event={type:'departure',time:this.now,station:stop.station.nameHe};
        this.departureTime=this.now-(vibration?Math.min(6,this.motionRun):0);
        this.runningTime=this.now-this.departureTime;
        this.passed=this.dwell;this.dwell=null;this.movingSeconds=0;
        if(!moved){this.speed=0;return;}
      }else return;
    }
    const pos=this.estimate(m);
    const stop=nearest({...m,meters:pos});
    const near=Math.abs(pos-stop.position.meters)<=100;
    if(!near||stop.station.id===this.passed){this.platformId=null;return;}
    if(this.platformId!==stop.station.id){
      this.platformId=stop.station.id;this.platformSince=this.now;
    }
    const quiet=fresh&&(age>6||(this.fix.speed??0)<1.5)&&(this.now-this.quietSince>=3||this.motion<.18);
    const slow=age<4&&this.fix.speed!=null&&this.fix.speed>=0&&this.fix.speed<1.5;
    const sparse=this.history.length>=2&&this.fix.time-this.history.at(-2)!.time>45;
    const stable=this.now-this.platformSince>=8&&age<10&&this.history.some(o=>
      this.now-o.time>=6&&this.now-o.time<30&&o.matches.some(p=>
        p.source===m.source&&Math.abs(p.meters-m.meters)<45));
    if(quiet||slow||(this.fix.speed==null&&(stable||(sparse&&(!fresh||this.motion<.4))))){
      this.dwell=stop.station.id;this.motionRun=0;this.rested=quiet;
      this.event={type:'arrival',time:this.now,station:stop.station.nameHe};
    }
  }
  state():TrackingState{
    const age=this.fix?this.now-this.fix.time:Infinity;
    const fresh=this.now-this.lastMotion<4;
    const m=this.matches[0];
    const base:TrackingState={
      status:this.off>=2?'not-detected':this.history.length?'possible':'searching',
      routeId:null,previousStation:null,nextStation:null,meters:null,speed:null,progressKind:null,progress:null,
      level:'unknown',etaSeconds:null,confidence:0,stationConfidence:0,positionConfidence:0,
      uncertaintyMeters:null,direction:null,atStation:null,event:this.event,
      candidates:this.matches.map(p=>p.source.id),gpsAge:Number.isFinite(age)?age:null,
      rawGps:this.raw,reason:this.reason,correction:this.correction,
      motionState:!fresh?'unknown':this.now-this.quietSince>=3?'still':this.motion>.4?'moving':'unclear'
    };
    if(!m||!this.fix||this.off>=2)return base;
    if(age>180||(!fresh&&age>35))return {...base,status:'uncertain',reason:'Position evidence expired'};
    const pos=this.estimate(m);
    const {track,stops}=m.source.route;
    const index=stops.findLastIndex(s=>s.position.meters<=pos+.01);
    const previous=stops[index],next=stops[index+1];
    if(!previous)return base;
    const ambiguous=this.matches.some(other=>{
      const along=this.estimate(other);
      return other.source.route.stops.find(s=>s.position.meters>along+.01)?.station.id!==next?.station.id;
    });
    const gpsUncertainty=this.fix.accuracy+m.offset+age*5;
    const leg=this.leg(m);
    const approach=this.approachAnchor;
    const coasting=leg&&this.dwell===null&&next&&
      (age>8||(this.fix.speed==null||this.fix.time<=(this.event?.time??-Infinity))&&Math.abs(m.meters-leg.start)<115);
    const inbound=leg&&next?.position.meters===leg.end&&this.dwell===null&&!ambiguous;
    const approaching=inbound&&approach&&age<12&&this.fix.speed==null;
    const estimated=inbound&&fresh&&(approaching||coasting&&this.now-this.lastRun<6&&
      leg.elapsed<leg.seconds*1.3&&pos>=leg.start);
    const uncertaintyMeters=Math.round(coasting?Math.max(gpsUncertainty,leg.length*.2):gpsUncertainty);
    const precise=!this.off&&!coasting&&age<=10&&uncertaintyMeters<=60&&Math.abs(pos-m.meters)<=65;
    const stationConfidence=this.dwell!==null?clamp(.95-age/240):!next||ambiguous?0:clamp(.94-age/240);
    const length=next?next.position.meters-previous.position.meters:0;
    let progress:number|null=null;
    if(this.dwell!==null){
      // Completion belongs to the arriving train, never to the outbound leg.
      progress=1;
    }else if(estimated){
      let fraction=(pos-leg.start)/leg.length;
      if(approaching){
        const moving=this.runningTime-approach.run;
        const remaining=approach.remaining-moving*Math.min(8,leg.length/leg.seconds);
        // Blend a sparse position correction over active motion, not wall time.
        const target=Math.max(leg.fraction,1-remaining/leg.length);
        fraction=leg.fraction+(target-leg.fraction)*clamp(moving/3);
      }else if(Math.abs(m.meters-leg.start)<115){
        fraction=leg.fraction;
      }
      progress=Math.min(.99,clamp(fraction));
    }else if(precise&&next&&!ambiguous&&length>0&&(this.fix.speed!=null||!this.platform(m))){
      progress=Math.min(.99,clamp((pos-previous.position.meters)/length));
    }
    const reason=this.dwell!==null?'Platform hold — waiting for departure':estimated?'Estimated from departure, vibration and running time':ambiguous?'Shared track — waiting for branch evidence':age>10?
      'GPS gap — motion and scheduled segment time':this.reason;
    return {...base,status:precise?'tracking':'uncertain',routeId:m.source.id,meters:pos,
      direction:stops[0].station.sortOrder>stops.at(-1)!.station.sortOrder?'Eastbound':'Westbound',
      previousStation:previous.station.nameHe,nextStation:ambiguous?null:next?.station.nameHe??null,
      progressKind:progress===null?null:this.dwell!==null?'arrived':estimated?'estimated':'gps',atStation:this.dwell!==null?previous.station.nameHe:null,progress,reason,
      stationConfidence,confidence:stationConfidence,positionConfidence:estimated?Math.min(.45,clamp(1-uncertaintyMeters/leg.length)):clamp(1-uncertaintyMeters/100),
      uncertaintyMeters,speed:this.dwell!==null?0:precise?this.speed:null,level:track.levelAt(pos),
      etaSeconds:estimated?Math.max(1,leg.seconds*(leg.end-pos)/leg.length):next&&!ambiguous&&this.dwell===null?Math.max(0,(next.position.meters-pos)/
        (precise&&this.speed>2?this.speed:length/previous.scheduled.median)):null};
  }
}
