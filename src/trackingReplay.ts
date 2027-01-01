import { TrackingEngine } from './tracking.ts';
import type { CandidateRoute, TrackingInput, TrackingState } from './tracking.ts';

type Raw = {
  session?:{start?:{mono?:number};end?:{mono?:number}};
  streams?:Record<string,Record<string,unknown>[]>;
  inputs?:TrackingInput[];
};
export type ReplayFrame = { time:number; input:TrackingInput; state:TrackingState };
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
    if(Math.abs(n(g,'timestamp')-n(g,'epoch'))>15000)continue;
    if(inRange(t))inputs.push({type:'gps',time:t,latitude:n(g,'latitude'),longitude:n(g,'longitude'),accuracy:n(g,'accuracy'),speed:Number.isFinite(n(g,'speed'))?n(g,'speed'):null});
  }
  // Generic Sensor clocks can measure uptime instead of page time. A paired
  // first sample gives an approximate offset only for co-started streams.
  // Prefer DeviceMotion; avoid double counting the same physical sensor.
  const device=r.streams.acceleration??[], rotation=r.streams.rotation??[];
  const linear=r.streams.LinearAccelerationSensor??[], gyro=r.streams.Gyroscope??[];
  const generic=linear[0]??gyro[0]??r.streams.Accelerometer?.[0];
  const reference=device[0]??rotation[0];
  const offset=generic&&(time(generic)>end||Math.abs(time(generic))>3600||time(generic)<-1)?time(generic)-(reference?time(reference):0):0;
  // Gyroscope values are radians/s. Convert below before mixing with
  // DeviceMotion rotationRate, which is in degrees/s.
  const genericTime=(x:Record<string,unknown>)=>time(x)-offset;
  const buckets=new Map<number,{acc:number;rot:number;an:number;rn:number}>();
  const bucket=(t:number)=>{
    const k=Math.ceil(t*5)/5;
    let b=buckets.get(k);
    if(!b){b={acc:0,rot:0,an:0,rn:0};buckets.set(k,b);}
    return b;
  };
  for(const a of device.length?device:linear){
    const t=device.length?time(a):genericTime(a),v=Math.hypot(n(a,'x'),n(a,'y'),n(a,'z'));
    if(inRange(t)&&Number.isFinite(v)){const b=bucket(t);b.acc+=v;b.an++;}
  }
  for(const a of rotation.length?rotation:gyro){
    const t=rotation.length?time(a):genericTime(a),v=rotation.length?Math.hypot(n(a,'alpha'),n(a,'beta'),n(a,'gamma')):Math.hypot(n(a,'x'),n(a,'y'),n(a,'z'))*180/Math.PI;
    if(inRange(t)&&Number.isFinite(v)){const b=bucket(t);b.rot+=v;b.rn++;}
  }
  for(const [t,b] of buckets) if(inRange(t)&&b.an&&b.rn)inputs.push({type:'motion',time:t,acceleration:b.acc/b.an,rotation:b.rot/b.rn});
  const events:RecordedEvent[]=(r.streams.events??[]).filter(e=>inRange(time(e))&&typeof e.name==='string').map(e=>({time:time(e),name:e.name as string}));
  // Newly exported sessions retain the actual callback order and tick cadence.
  const logged=r.inputs?.filter(i=>inRange(i.time)&&['gps','motion','tick'].includes(i.type));
  const ordered=(logged?.length?logged:inputs).sort((a,b)=>a.time-b.time);
  return {inputs:ordered,events,genericOffsetSeconds:offset};
}
export function runReplay(raw:unknown,routes:CandidateRoute[],fromSeconds=0){
  const {inputs,events,genericOffsetSeconds}=replayInputs(raw,fromSeconds);
  const engine=new TrackingEngine(routes);
  if(fromSeconds===0&&(raw as Raw).inputs?.some(i=>i.time<0)){
    for(const i of (raw as Raw).inputs!)if(i.time>=-300&&i.time<0)engine.ingest(i);
    engine.ingest({type:'tick',time:0});
  }
  const frames:ReplayFrame[]=inputs.map(input=>({time:input.time,input,state:engine.ingest(input)}));
  // Ground truth never enters the engine.
  return {frames,events,genericOffsetSeconds};
}
