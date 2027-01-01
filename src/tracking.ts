import type { Route } from './routes.ts';

/** All timestamps are elapsed seconds on a single monotonic clock. */
export type TrackingInput =
  | { type:'gps'; time:number; latitude:number; longitude:number; accuracy:number; speed?:number|null }
  | { type:'motion'; time:number; acceleration:number; rotation:number }
  | { type:'tick'; time:number };
export type CandidateRoute = { id:string; line?:string; route:Route };
export type TrackingState = {
  status:'searching'|'possible'|'tracking'|'uncertain'|'not-detected';
  routeId:string|null; nextStation:string|null; previousStation:string|null;
  progress:number|null; meters:number|null; speed:number|null; confidence:number;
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
  private lastMotion=-Infinity;
  private quietSince=Infinity;
  private movingSince=Infinity;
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
    if(this.now-this.lastMotion<3&&this.motion>.3)this.movingSeconds+=Math.min(2,input.time-this.now);
    this.now=input.time;
    if(input.type==='motion'&&[input.acceleration,input.rotation].every(Number.isFinite)){
      const gap=this.now-this.lastMotion;
      if(gap>3)this.movingSince=this.quietSince=Infinity;
      const evidence=input.rotation<35&&input.acceleration>.19&&input.acceleration<2.6?1:0;
      this.motion+=(evidence-this.motion)*(1-Math.exp(-gap/2));
      this.lastMotion=this.now;
      this.quietSince=input.acceleration<.19&&input.rotation<10?Math.min(this.quietSince,this.now):Infinity;
      this.movingSince=this.motion>.55?Math.min(this.movingSince,this.now):Infinity;
    }
    if(input.type==='gps')this.observe(input);
    this.detectStop();
    return this.state();
  }
  private reset(reason:string){
    this.matches=[];this.history=[];this.dwell=this.passed=null;
    this.speed=0;this.fix=null;this.event=null;this.correction=reason;
  }
  private observe(g:Fix){
    this.raw=g;
    if(![g.latitude,g.longitude,g.accuracy].every(Number.isFinite)||Math.abs(g.latitude)>90||
       Math.abs(g.longitude)>180||g.accuracy<=0||g.accuracy>50){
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
      .filter(m=>m.offset<=Math.min(48,Math.max(22,g.accuracy*1.25))).sort((a,b)=>a.offset-b.offset);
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
    const anchor=this.history.findLast(o=>matches.some(m=>Math.abs(delta(m,o))>85));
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
        this.matches=forward;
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
  private estimate(m:Match){
    const age=this.now-this.fix!.time;
    const stops=m.source.route.stops;
    const held=stops.find(s=>s.station.id===this.dwell);
    if(held)return held.position.meters;
    const departed=stops.find(s=>s.station.id===this.passed);
    const base=Math.max(m.meters,departed?.position.meters??0);
    const i=stops.findLastIndex(s=>s.position.meters<=base);
    const next=stops[i+1];
    if(i<0||!next)return base;
    const cruise=(next.position.meters-stops[i].position.meters)/Math.max(1,stops[i].scheduled.median);
    const elapsed=this.event?.type==='departure'?Math.min(age,this.now-this.event.time):age;
    const moving=Math.min(elapsed,this.movingSeconds);
    const advance=Math.min(elapsed,6)*this.speed+Math.max(0,moving-6)*cruise;
    return Math.min(next.position.meters-.1,base+advance);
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
      const moved=m.meters-stop.position.meters>65;
      if(moved||(fresh&&age>10&&this.now-this.movingSince>5&&this.now-this.event!.time>10)){
        this.event={type:'departure',time:this.now,station:stop.station.nameHe};
        this.passed=this.dwell;this.dwell=null;this.movingSeconds=0;this.speed=0;
      }
      return;
    }
    const pos=this.estimate(m);
    const stop=nearest({...m,meters:pos});
    if(stop.station.id===this.passed||Math.abs(pos-stop.position.meters)>85)return;
    const quiet=fresh&&this.now-this.quietSince>=3;
    const slow=age<4&&this.fix.speed!=null&&this.fix.speed>=0&&this.fix.speed<1.5;
    const cluster=this.history.some(o=>this.now-o.time>=5&&this.now-o.time<40&&
      o.matches.some(p=>p.source===m.source&&Math.abs(p.meters-m.meters)<25));
    const sparse=this.history.length>=2&&this.fix.time-this.history.at(-2)!.time>45;
    if(quiet||slow||(age<3&&this.fix.speed==null&&(cluster||sparse))){
      this.dwell=stop.station.id;
      this.event={type:'arrival',time:this.now,station:stop.station.nameHe};
    }
  }
  state():TrackingState{
    const age=this.fix?this.now-this.fix.time:Infinity;
    const fresh=this.now-this.lastMotion<4;
    const m=this.matches[0];
    const base:TrackingState={
      status:this.off>=2?'not-detected':this.history.length?'possible':'searching',
      routeId:null,previousStation:null,nextStation:null,meters:null,speed:null,progress:null,
      level:'unknown',etaSeconds:null,confidence:0,stationConfidence:0,positionConfidence:0,
      uncertaintyMeters:null,direction:null,atStation:null,event:this.event,
      candidates:this.matches.map(p=>p.source.id),gpsAge:Number.isFinite(age)?age:null,
      rawGps:this.raw,reason:this.reason,correction:this.correction,
      motionState:!fresh?'unknown':this.now-this.quietSince>=3?'still':this.motion>.4?'moving':'unclear'
    };
    if(!m||!this.fix||this.off)return base;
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
    const uncertaintyMeters=Math.round(this.fix.accuracy+m.offset+age*5);
    const precise=age<=10&&uncertaintyMeters<=60&&Math.abs(pos-m.meters)<=65;
    const stationConfidence=!next||ambiguous?0:clamp(.94-age/240);
    const length=next?next.position.meters-previous.position.meters:0;
    const progress=precise&&next&&!ambiguous&&this.dwell===null&&length>0&&next.position.meters-pos>uncertaintyMeters?
      clamp((pos-previous.position.meters)/length):null;
    const reason=ambiguous?'Shared track — waiting for branch evidence':age>10?
      'GPS gap — motion and scheduled segment time':this.reason;
    return {...base,status:precise?'tracking':'uncertain',routeId:m.source.id,meters:pos,
      direction:stops[0].station.sortOrder>stops.at(-1)!.station.sortOrder?'Eastbound':'Westbound',
      previousStation:previous.station.nameHe,nextStation:ambiguous?null:next?.station.nameHe??null,
      atStation:this.dwell!==null?previous.station.nameHe:null,progress,reason,
      stationConfidence,confidence:stationConfidence,positionConfidence:clamp(1-uncertaintyMeters/100),
      uncertaintyMeters,speed:this.dwell!==null?0:precise?this.speed:null,level:track.levelAt(pos),
      etaSeconds:next&&!ambiguous&&this.dwell===null?Math.max(0,(next.position.meters-pos)/
        (precise&&this.speed>2?this.speed:length/previous.scheduled.median)):null};
  }
}
