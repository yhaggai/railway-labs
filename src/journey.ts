import type { Route } from './routes.ts';
import type { Coord } from './model.ts';
import { distance } from './track.ts';

export type Fix = { mono:number; epoch:number; latitude:number; longitude:number; accuracy:number; speed?:number|null };
export type JourneyEvent = { mono:number; epoch:number; name:string; detail?:unknown; seconds:number };
export type Journey = { name:string; start:number; fixes:Fix[]; events:JourneyEvent[] };
export function parseJourney(raw:unknown):Journey {
  const r=raw as {session?:{name?:string;start?:{mono?:number}};streams?:{gps?:unknown[];events?:unknown[]};events?:unknown[];markers?:unknown[]};
  if(!r || !Array.isArray(r.streams?.gps)) throw new Error('Expected Sensor Recorder JSON with streams.gps');
  const fixes=r.streams.gps.filter((x):x is Fix=>{
    if(!x || typeof x!=='object') return false;
    const f=x as Fix;
    return [f.mono,f.epoch,f.latitude,f.longitude,f.accuracy].every(Number.isFinite) && Math.abs(f.latitude)<=90 && Math.abs(f.longitude)<=180 && f.accuracy>=0;
  }).sort((a,b)=>a.mono-b.mono);
  if(!fixes.length) throw new Error('No valid GPS fixes');
  const start=r.session?.start?.mono??fixes[0].mono;
  const rawEvents=r.streams.events??r.events??r.markers??[];
  const events=rawEvents.filter((x):x is Omit<JourneyEvent,'seconds'>=>{
    if(!x || typeof x!=='object') return false;
    const e=x as JourneyEvent;
    return Number.isFinite(e.mono)&&Number.isFinite(e.epoch)&&typeof e.name==='string';
  }).map(e=>({...e,seconds:(e.mono-start)/1000})).sort((a,b)=>a.mono-b.mono);
  return {name:r.session?.name??'Journey',start,fixes,events};
}
export function analyzeJourney(journey:Journey,route:Route) {
  return journey.fixes.map((fix,i)=>{
    const coordinates:Coord=[fix.longitude,fix.latitude];
    const projected=route.track.project(coordinates);
    const nearest=route.stops.reduce((a,b)=>distance(coordinates,b.platform.coordinates)<distance(coordinates,a.platform.coordinates)?b:a);
    const previous=journey.fixes[i-1];
    return {fix,coordinates,projected,seconds:(fix.mono-journey.start)/1000,
      gap:previous?(fix.mono-previous.mono)/1000:null,
      repeated:!!previous && previous.latitude===fix.latitude && previous.longitude===fix.longitude,
      station:nearest.station.nameEn,stationDistance:distance(coordinates,nearest.platform.coordinates),
      level:route.track.levelAt(projected.meters)};
  });
}
export type AnalyzedFix = ReturnType<typeof analyzeJourney>[number];

export function analyzeArrivals(journey:Journey,route:Route,windowSeconds=30) {
  const fixes=analyzeJourney(journey,route);
  return journey.events.filter(e=>e.name==='Arrived at station').map(event=>{
    const nearby=fixes.filter(f=>Math.abs(f.seconds-event.seconds)<=windowSeconds);
    const closest=nearby.reduce<AnalyzedFix|undefined>((a,b)=>!a||Math.abs(b.seconds-event.seconds)<Math.abs(a.seconds-event.seconds)?b:a,undefined);
    return {event,closest,nearby,possibleDuplicate:journey.events.some(e=>e!==event&&e.name===event.name&&Math.abs(e.seconds-event.seconds)<15)};
  });
}
