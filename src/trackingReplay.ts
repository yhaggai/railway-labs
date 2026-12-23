import { TrackingEngine } from './tracking.ts';
import type { CandidateRoute, TrackingInput, TrackingState } from './tracking.ts';

type Raw = {
  session?:{start?:{mono?:number};end?:{mono?:number}};
  streams?:{gps?:Record<string,unknown>[];acceleration?:Record<string,unknown>[];rotation?:Record<string,unknown>[];events?:Record<string,unknown>[]};
};
export type ReplayFrame = { time:number; state:TrackingState };
export type RecordedEvent = { time:number; name:string };
export function replayInputs(raw:unknown, fromSeconds=0) {
  const r=raw as Raw;
  const start=r?.session?.start?.mono;
  if(typeof start!=='number'||!Number.isFinite(start)||!r.streams) throw new Error('Invalid Sensor Recorder session');
  const inputs:TrackingInput[]=[];
  const n=(x:Record<string,unknown>,k:string)=>typeof x[k]==='number'?x[k] as number:NaN;
  const time=(x:Record<string,unknown>)=>(n(x,'mono')-start)/1000;
  const end=typeof r.session?.end?.mono==='number'?(r.session.end.mono-start)/1000:Infinity;
  const inRange=(t:number)=>Number.isFinite(t)&&t>=fromSeconds&&t<=end;
  const gps=r.streams.gps??[];
  for(const g of gps) {
    const t=time(g);
    if(inRange(t))inputs.push({type:'gps',time:t,latitude:n(g,'latitude'),longitude:n(g,'longitude'),accuracy:n(g,'accuracy'),speed:Number.isFinite(n(g,'speed'))?n(g,'speed'):null});
  }
  // Aggregate only preceding samples, on the DeviceMotion clock. Generic Sensor
  // timestamps are intentionally excluded until their clock offsets are verified.
  const buckets=new Map<number,{acc:number;rot:number;an:number;rn:number}>();
  const bucket=(t:number)=>{
    const k=Math.ceil(t*5)/5;
    let b=buckets.get(k);
    if(!b){b={acc:0,rot:0,an:0,rn:0};buckets.set(k,b);}
    return b;
  };
  for(const a of r.streams.acceleration??[]){
    const t=time(a),v=Math.hypot(n(a,'x'),n(a,'y'),n(a,'z'));
    if(inRange(t)&&Number.isFinite(v)){const b=bucket(t);b.acc+=v;b.an++;}
  }
  for(const a of r.streams.rotation??[]){
    const t=time(a),v=Math.hypot(n(a,'alpha'),n(a,'beta'),n(a,'gamma'));
    if(inRange(t)&&Number.isFinite(v)){const b=bucket(t);b.rot+=v;b.rn++;}
  }
  for(const [t,b] of buckets) if(inRange(t)&&b.an&&b.rn)inputs.push({type:'motion',time:t,acceleration:b.acc/b.an,rotation:b.rot/b.rn});
  const events:RecordedEvent[]=(r.streams.events??[]).filter(e=>inRange(time(e))&&typeof e.name==='string').map(e=>({time:time(e),name:e.name as string}));
  return {inputs:inputs.sort((a,b)=>a.time-b.time),events};
}
export function runReplay(raw:unknown,routes:CandidateRoute[],fromSeconds=0){
  const {inputs,events}=replayInputs(raw,fromSeconds);
  const engine=new TrackingEngine(routes);
  const frames:ReplayFrame[]=inputs.map(input=>({time:input.time,state:engine.ingest(input)}));
  // Ground truth never enters the engine.
  return {frames,events};
}
