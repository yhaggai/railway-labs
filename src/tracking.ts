import type { Route } from './routes.ts';

/** All timestamps are elapsed seconds on a single monotonic clock. */
export type TrackingInput =
  | { type:'gps'; time:number; latitude:number; longitude:number; accuracy:number; speed?:number|null }
  | { type:'motion'; time:number; acceleration:number; rotation:number }
  | { type:'tick'; time:number };
export type CandidateRoute = { id:string; route:Route };
export type TrackingState = {
  status:'searching'|'possible'|'tracking'|'uncertain'|'not-detected';
  routeId:string|null; nextStation:string|null; previousStation:string|null;
  progress:number|null; meters:number|null; speed:number|null; confidence:number;
  level:'underground'|'surface'|'unknown'; etaSeconds:number|null;
};
type Hypothesis = { source:CandidateRoute; meters:number; speed:number; score:number; initialized:boolean; lastFix:number; lastMeters:number; movement:number };
const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x));
/** MVP heuristic, not a calibrated probability or a full inertial filter. */
export class TrackingEngine {
  private hypotheses:Hypothesis[];
  private time:number|null=null;
  private motion=0;
  private lastGoodFix=-Infinity;
  private lastMotion=-Infinity;
  private lastCoords:string|null=null;
  private rejected=0;
  private lastGps=-Infinity;
  constructor(routes:CandidateRoute[]) {
    this.hypotheses=routes.filter(r=>r.route.stops.length>1).map(source=>({source,meters:0,speed:0,score:0,initialized:false,lastFix:-Infinity,lastMeters:0,movement:0}));
  }
  ingest(input:TrackingInput):TrackingState {
    if(!Number.isFinite(input.time)||(this.time!==null&&input.time<this.time)) return this.state();
    const dt=this.time===null?0:input.time-this.time;
    this.time=input.time;
    for(const h of this.hypotheses) if(h.initialized) {
      h.meters=clamp(h.meters+h.speed*Math.min(dt,3),0,h.source.route.track.length);
      // Without signed acceleration or fresh location, velocity is only a short-lived prior.
      h.speed*=Math.exp(-dt/45);
      h.score*=Math.exp(-dt/180);
    }
    if(input.type==='motion'&&Number.isFinite(input.acceleration)&&Number.isFinite(input.rotation)) {
      const evidence=input.rotation<30&&input.acceleration>0.12&&input.acceleration<2.5?1:0;
      this.motion+=(evidence-this.motion)*(1-Math.exp(-dt/3));
      this.lastMotion=input.time;
    }
    if(input.type==='gps'&&[input.latitude,input.longitude,input.accuracy].every(Number.isFinite)&&input.accuracy>0&&input.accuracy<=50&&Math.abs(input.latitude)<=90&&Math.abs(input.longitude)<=180) {
      this.lastGps=input.time;
      const coords=input.latitude+','+input.longitude;
      if(coords!==this.lastCoords) {
        this.lastCoords=coords;
        let near=false;
        for(const h of this.hypotheses) {
          const projected=h.source.route.track.project([input.longitude,input.latitude]);
          const tolerance=Math.max(35,input.accuracy*1.5);
          if(projected.offset>tolerance){h.score=Math.max(-12,h.score-2);continue;}
          near=true;
          const elapsed=input.time-h.lastFix;
          if(!h.initialized||elapsed>180||Math.abs(projected.meters-h.lastMeters)>35*elapsed+100) {
            h.initialized=true;h.meters=projected.meters;h.speed=0;h.movement=0;h.score=0;
          } else if(elapsed>0.5) {
            const delta=projected.meters-h.lastMeters;
            const threshold=Math.max(5,input.accuracy*.45);
            if(delta>threshold&&delta/elapsed<=35){h.score=Math.min(8,h.score+(delta>150?4:1.5));h.movement+=delta;}
            else if(delta< -threshold){h.score=Math.max(-12,Math.min(0,h.score)-3);h.movement=Math.max(0,h.movement+delta);}
            const observed=input.speed!=null&&Number.isFinite(input.speed)?input.speed:delta/elapsed;
            if(observed>=0&&observed<=35) h.speed=.45*h.speed+.55*observed;
            const gain=clamp(35/input.accuracy,.2,.9);
            h.meters=clamp(h.meters+gain*(projected.meters-h.meters),0,h.source.route.track.length);
          }
          if(!Number.isFinite(h.lastFix)||Math.abs(projected.meters-h.lastMeters)>Math.max(5,input.accuracy*.45)||elapsed>30){h.lastFix=input.time;h.lastMeters=projected.meters;}
        }
        if(near){this.lastGoodFix=input.time;this.rejected=0;}else this.rejected++;
      }
    }
    return this.state();
  }
  state():TrackingState {
    const now=this.time??0;
    const empty=(status:TrackingState['status']):TrackingState=>({status,routeId:null,nextStation:null,previousStation:null,progress:null,meters:null,speed:null,confidence:0,level:'unknown',etaSeconds:null});
    if(this.rejected>=3&&now-this.lastGoodFix>15)return empty('not-detected');
    const ranked=this.hypotheses.filter(h=>h.initialized).sort((a,b)=>b.score-a.score);
    const best=ranked[0];
    if(!best)return empty('searching');
    const stops=best.source.route.stops;
    const next=stops.findIndex(s=>s.position.meters>best.meters+10);
    const currentNext=stops[next];
    // Service variants sharing the same next station are not competing directions.
    const rival=ranked.find(h=>h.source.route.stops.find(s=>s.position.meters>h.meters+10)?.station.id!==currentNext?.station.id);
    const margin=best.score-(rival?.score??0);
    const age=now-this.lastGoodFix;
    const motionFresh=now-this.lastMotion<5;
    const confirmed=best.movement>80&&best.score>=1.5&&margin>=1.5&&(best.movement>150||(motionFresh&&this.motion>.15));
    if(!confirmed)return empty(best.movement>20?'possible':'searching');
    if(age>120||!currentNext||next<1)return empty('uncertain');
    const previous=stops[next-1];
    const length=currentNext.position.meters-previous.position.meters;
    const progress=clamp((best.meters-previous.position.meters)/Math.max(1,length),0,1);
    const confidence=clamp((best.score/12)*.6+.4*(1-age/120),0,1);
    return {status:age>12?'uncertain':'tracking',routeId:best.source.id,nextStation:currentNext.station.nameHe,previousStation:previous.station.nameHe,progress:age>12?null:progress,meters:best.meters,speed:best.speed,confidence,level:best.source.route.track.levelAt(best.meters),etaSeconds:best.speed>2?(currentNext.position.meters-best.meters)/best.speed:null};
  }
}
