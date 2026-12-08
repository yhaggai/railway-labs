import type { Route } from './routes.ts';
import type { Coord } from './model.ts';
import { distance } from './track.ts';

export type Fix = { mono:number; epoch:number; latitude:number; longitude:number; accuracy:number; speed?:number|null };
export type Journey = { name:string; start:number; fixes:Fix[]; events:unknown[] };
export function parseJourney(raw:unknown):Journey {
  const r=raw as {session?:{name?:string;start?:{mono?:number}};streams?:{gps?:unknown[]};events?:unknown[];markers?:unknown[]};
  if(!r || !Array.isArray(r.streams?.gps)) throw new Error('Expected Sensor Recorder JSON with streams.gps');
  const fixes=r.streams.gps.filter((x):x is Fix=>{
    if(!x || typeof x!=='object') return false;
    const f=x as Fix;
    return [f.mono,f.epoch,f.latitude,f.longitude,f.accuracy].every(Number.isFinite) && Math.abs(f.latitude)<=90 && Math.abs(f.longitude)<=180 && f.accuracy>=0;
  }).sort((a,b)=>a.mono-b.mono);
  if(!fixes.length) throw new Error('No valid GPS fixes');
  return {name:r.session?.name??'Journey',start:r.session?.start?.mono??fixes[0].mono,fixes,events:Array.isArray(r.events)?r.events:Array.isArray(r.markers)?r.markers:[]};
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
