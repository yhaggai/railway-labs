import { useEffect, useMemo, useState } from 'react';
import type { Route } from './routes.ts';
import { analyzeJourney,parseJourney } from './journey.ts';
import type { Journey,AnalyzedFix,JourneyEvent } from './journey.ts';

export type JourneyLayers = { raw:boolean; accuracy:boolean; projected:boolean; error:boolean; arrivals:boolean; tunnels:boolean };
export const initialLayers:JourneyLayers={raw:true,accuracy:false,projected:true,error:false,arrivals:true,tunnels:true};
export type EventPoint={event:JourneyEvent;index:number;delta:number};
export function nearestFix(fixes:AnalyzedFix[],seconds:number) {
  return fixes.reduce((best,f,i)=>Math.abs(f.seconds-seconds)<Math.abs(fixes[best].seconds-seconds)?i:best,0);
}
const metrics = [
  {label:'Reported accuracy (m)',get:(f:AnalyzedFix)=>f.fix.accuracy},
  {label:'GPS speed (km/h)',get:(f:AnalyzedFix)=>f.fix.speed==null?null:f.fix.speed*3.6},
  {label:'Distance off track (m)',get:(f:AnalyzedFix)=>f.projected.offset},
  {label:'Projected chainage (m)',get:(f:AnalyzedFix)=>f.projected.meters},
  {label:'Gap since previous fix (s)',get:(f:AnalyzedFix)=>f.gap},
];
function Timeline({fixes,events,index,onSelect}:{fixes:AnalyzedFix[];events:EventPoint[];index:number;onSelect:(i:number)=>void}) {
  const end=Math.max(1,fixes.at(-1)!.seconds,...events.map(e=>e.event.seconds));
  const x=(t:number)=>40+Math.max(0,t)/end*740;
  return <div>{metrics.map(metric=>{
    const max=Math.max(1,...fixes.map(f=>metric.get(f)??0));
    const y=(v:number)=>90-70*v/max;
    return <div key={metric.label} style={{margin:'12px 0'}}>
      <strong>{metric.label}</strong>
      <svg viewBox="0 0 800 110" width="100%" role="img" aria-label={metric.label} onClick={e=>{
        const rect=e.currentTarget.getBoundingClientRect();
        const seconds=((e.clientX-rect.left)/rect.width*800-40)/740*end;
        onSelect(nearestFix(fixes,seconds));
      }}>
        <line x1="40" x2="780" y1="90" y2="90" stroke="#999"/>
        <text x="0" y="20" fontSize="10" fill="currentColor">{max.toFixed(0)}</text>
        <text x="0" y="90" fontSize="10" fill="currentColor">0</text>
        {events.map((p,i)=><line key={i} x1={x(p.event.seconds)} x2={x(p.event.seconds)} y1="10" y2="90" stroke={p.event.name==='Arrived at station'?'#8a53bc':'#e09c26'} opacity=".5"><title>{p.event.name}</title></line>)}
        {fixes.map((f,i)=>{const value=metric.get(f);return value==null?null:<circle key={i} cx={x(f.seconds)} cy={y(value)} r="2" fill="#3479bc"><title>{f.seconds.toFixed(1)}s: {value.toFixed(2)}</title></circle>;})}
        <line x1={x(fixes[index].seconds)} x2={x(fixes[index].seconds)} y1="8" y2="94" stroke="#e64b50" strokeWidth="2"/>
        <text x="40" y="106" fontSize="10" fill="currentColor">0 s</text><text x="780" y="106" textAnchor="end" fontSize="10" fill="currentColor">{end.toFixed(0)} s</text>
      </svg>
    </div>;
  })}</div>;
}
export function JourneyPanel({route,journey,setJourney,index,setIndex,layers,setLayers}:{route:Route;journey:Journey|undefined;setJourney:(j:Journey|undefined)=>void;index:number;setIndex:(i:number)=>void;layers:JourneyLayers;setLayers:(l:JourneyLayers)=>void}) {
  const [error,setError]=useState('');
  const [playing,setPlaying]=useState(false);
  const [rate,setRate]=useState(4);
  const fixes=useMemo(()=>journey?analyzeJourney(journey,route):[],[journey,route]);
  const current=fixes[index];
  const events=useMemo(()=>journey&&fixes.length?journey.events.filter(e=>/^(Arrived at station|Entered tunnel|Exited tunnel)$/.test(e.name)).map(event=>{const index=nearestFix(fixes,event.seconds);return {event,index,delta:fixes[index].seconds-event.seconds};}):[],[journey,fixes]);
  useEffect(()=>{
    if(!playing||!current) return;
    if(index>=fixes.length-1){setPlaying(false);return;}
    const timer=setTimeout(()=>setIndex(index+1),Math.max(20,(fixes[index+1].seconds-current.seconds)*1000/rate));
    return ()=>clearTimeout(timer);
  },[playing,index,fixes,current,rate,setIndex]);
  async function load(file:File) {
    setPlaying(false);setError('');
    try {const parsed=parseJourney(JSON.parse(await file.text()));setIndex(0);setJourney(parsed);}
    catch(e){setError(String(e));}
  }
  const layerNames:Record<keyof JourneyLayers,string>={raw:'Raw GPS',accuracy:'Accuracy circles',projected:'Projected GPS',error:'Projection error',arrivals:'Station events',tunnels:'Tunnel events'};
  return <section className="position-card" aria-label="GPS journey replay">
    <h2>GPS journey replay</h2><p>Import locally. No recording is uploaded. Select the matching service and direction.</p>
    <input type="file" accept=".json,application/json" onChange={e=>{const file=e.target.files?.[0];if(file) void load(file);}}/>
    {error&&<p role="alert">{error}</p>}
    {journey&&current&&<>
      <p>{journey.name} · {fixes.length} GPS fixes · {journey.events.length} recorded events</p>
      <div style={{display:'flex',gap:12,flexWrap:'wrap'}}>{(Object.keys(layerNames) as (keyof JourneyLayers)[]).map(key=><label key={key}><input type="checkbox" checked={layers[key]} onChange={e=>setLayers({...layers,[key]:e.target.checked})}/>{layerNames[key]}</label>)}</div>
      <button className="outline" onClick={()=>{if(index===fixes.length-1)setIndex(0);setPlaying(!playing);}}>{playing?'Pause':'Play'}</button>
      <label> Playback speed <select value={rate} onChange={e=>setRate(Number(e.target.value))}>{[1,4,10,30].map(n=><option key={n} value={n}>{n}×</option>)}</select></label>
      <button className="outline" onClick={()=>{setPlaying(false);setJourney(undefined);setIndex(0);}}>Clear recording</button>
      <input aria-label="GPS sample" type="range" min={0} max={fixes.length-1} value={index} onChange={e=>{setPlaying(false);setIndex(Number(e.target.value));}}/>
      <p>Elapsed: {current.seconds.toFixed(1)} s · Sample {index+1}/{fixes.length} · {current.repeated?'Repeated coordinates':'New coordinates'}</p>
      <p>Accuracy {current.fix.accuracy.toFixed(1)} m · Off track {current.projected.offset.toFixed(1)} m · Nearest station {current.station} ({current.stationDistance.toFixed(1)} m) · {current.level}</p>
      <Timeline fixes={fixes} events={events} index={index} onSelect={i=>{setPlaying(false);setIndex(i);}}/>
      <h3>Manual events</h3>
      <p>Event markers use the nearest recorded fix for display, not a measured event location. Station identity is unconfirmed.</p>
      <div style={{overflowX:'auto'}}><table><thead><tr><th>Event</th><th>Elapsed (s)</th><th>Nearest fix offset (s)</th><th>Nearest station</th><th>Distance (m)</th><th>Accuracy (m)</th></tr></thead><tbody>
      {events.map((p,i)=><tr key={i}><td><button className="outline" onClick={()=>{setPlaying(false);setIndex(p.index);}}>{p.event.name}</button>{events.some(q=>q!==p&&q.event.name===p.event.name&&p.event.name==='Arrived at station'&&Math.abs(q.event.seconds-p.event.seconds)<15)?' · possible duplicate':''}</td><td>{p.event.seconds.toFixed(1)}</td><td>{p.delta.toFixed(1)}</td><td>{fixes[p.index].station}</td><td>{fixes[p.index].stationDistance.toFixed(1)}</td><td>{fixes[p.index].fix.accuracy.toFixed(1)}</td></tr>)}
      </tbody></table></div>
      <p>All valid fixes are shown, including repeats. Projection is not a verified position estimate.</p>
    </>}
  </section>;
}
