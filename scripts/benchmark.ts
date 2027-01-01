import {readFileSync} from 'node:fs';
import {buildRoute} from '../src/routes.ts';
import type {Snapshot} from '../src/model.ts';
import {runReplay} from '../src/trackingReplay.ts';

const data=(name:string)=>JSON.parse(readFileSync('public/data/v1/'+name+'.json','utf8'));
const snapshot:Snapshot=data('routes'), comparison=data('comparison');
export const routes=snapshot.variants.map(v=>({id:v.id,line:v.line,route:buildRoute(snapshot,v,comparison[v.id].intervals)}));

// Artificial trace with independent ground truth. Positions use the actual GTFS polyline.
export function fixture(loss=true,offset=0,wrong=false){
  const route=routes[2].route;
  const stop=route.stops[21];
  const gps=[], acceleration=[], rotation=[], events=[{mono:120000,name:'Arrived at station'}];
  for(let t=0;t<=200;t++){
    const mono=t*1000, moving=t<120||t>=140;
    const meters=stop.position.meters+Math.min(0,t-120)*7+Math.max(0,t-140)*7;
    const [longitude,latitude]=route.track.at(wrong&&t<40?3000+t*7:meters).coordinates;
    if(!(t%2)&&(!loss||t<40||t>=154))gps.push({mono,latitude:latitude+offset,longitude,accuracy:9,speed:moving?7:0});
    acceleration.push({mono,x:moving?.5:.02,y:0,z:0});
    rotation.push({mono,alpha:1,beta:1,gamma:0});
  }
  return {session:{start:{mono:0},end:{mono:200000}},streams:{gps,acceleration,rotation,events}};
}
if(import.meta.main){
  for(const [name,raw,start] of [
    ['cold',fixture(false),0],['mid',fixture(false),55],['loss',fixture(),0],
    ['reset in tunnel',fixture(),80],['off route',fixture(false,.06),0],['wrong',fixture(false,0,true),0]
  ] as const){
    const {frames}=runReplay(raw,routes,start);
    const expected=routes[2].route.stops[21].station.nameHe;
    const pre=frames.filter(f=>f.time<120&&f.time>=start&&Number.isInteger(f.time)).filter((f,i,a)=>!i||a[i-1].time!==f.time);
    console.log(name,{correct:pre.filter(f=>f.state.nextStation===expected).length,total:pre.length,
      first:frames.find(f=>f.state.nextStation===expected)?.time,
      resume:frames.find(f=>f.time>=154&&f.state.progress!=null)?.time,
      tracked:frames.filter(f=>f.state.status==='tracking').length});
  }
}

// node scripts/benchmark.ts recording.json variantId firstArrivalIndex
// Labels are supplied only after inference, assuming consecutive manual stops.
export function evaluate(raw:unknown,id:string,first:number|number[],from=0,replay=runReplay){
  const {frames,events}=replay(raw,routes,from);
  const reference=routes.find(r=>r.id===id)!.route;
  const arrivals=events.filter(e=>e.name==='Arrived at station');
  const predictions=arrivals.map(({time},i)=>{
    const stop=reference.stops[Array.isArray(first)?first[i]:first+i];
    if(!stop)throw new Error('Supply a valid stop index for each marked arrival');
    const before=frames.findLast(f=>f.time<=time-10)?.state;
    const marked=frames.findLast(f=>f.time<=time)?.state;
    const route=routes.find(r=>r.id===marked?.routeId)?.route;
    const detection=frames.find(f=>f.state.event?.type==='arrival'&&
      f.state.event.station===stop.station.nameHe&&Math.abs(f.state.event.time-time)<=45);
    return {station:stop.station.nameEn,time:Math.round(time),
      prediction:before?.nextStation==null?'unknown':before.nextStation===stop.station.nameHe?'correct':'wrong',
      delayS:detection?+(detection.state.event!.time-time).toFixed(1):null,
      errorM:route&&marked?.meters!=null?Math.round(Math.abs(reference.track.project(
        route.track.at(marked.meters).coordinates).meters-stop.position.meters)):null};
  });
  return {predictions,firstPrediction:frames.find(f=>f.state.nextStation)?.time,
    coverage:frames.filter(f=>f.state.nextStation).length,frames:frames.length};
}
if(import.meta.main&&process.argv[2]){
  const raw=JSON.parse(readFileSync(process.argv[2],'utf8'));
  const id=process.argv[3],indices=process.argv[4].split(',').map(Number);
  const first=indices.length===1?indices[0]:indices;
  console.log(evaluate(raw,id,first));
  for(const start of [60,150,300,450,520]){
    const {frames}=runReplay(raw,routes,start);
    console.log('reset',start,'seconds to next estimate', (frames.find(f=>f.state.nextStation)?.time??Infinity)-start);
  }
}
