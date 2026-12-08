import { readFile, writeFile } from 'node:fs/promises';
import { Track, turn } from '../src/track.ts';
import type { Interval } from '../src/track.ts';
import type { Level, Snapshot, OSMData } from '../src/model.ts';

const folder = 'public/data/v1/';
const snapshot: Snapshot = JSON.parse(await readFile(folder+'routes.json','utf8'));
const osm: OSMData = JSON.parse(await readFile(folder+'osm.json','utf8'));
const rails = osm.ways.filter(way => way.tags['name:en'] === 'Red Line').map(way => {
  const track = new Track({type:'LineString',coordinates:way.coordinates});
  const lons = way.coordinates.map(c=>c[0]);
  const lats = way.coordinates.map(c=>c[1]);
  const bounds = [Math.min(...lons),Math.min(...lats),Math.max(...lons),Math.max(...lats)];
  const level: Level = way.tags.tunnel === 'yes' ? 'underground' : Number(way.tags.layer ?? 0)<0 ? 'unknown' : 'surface';
  return { track, bounds, level };
});
const stationPlatforms = new Map(snapshot.platforms.map(p=>[p.id,p]));
const platformWays = osm.platforms.map(way=>({id:way.id, track:new Track({type:'LineString',coordinates:way.coordinates})}));
const round = (value: number) => Number(value.toFixed(2));
function stats(values: number[]) {
  values.sort((a,b)=>a-b);
  return { median:round(values[Math.floor(values.length/2)]), p95:round(values[Math.floor((values.length-1)*.95)]), max:round(values.at(-1)!) };
}

const comparisons = Object.fromEntries(snapshot.variants.map(variant => {
  const track = new Track(variant.geometry);
  const opposite = snapshot.variants.find(other=>other.line===variant.line && other.directionId!==variant.directionId)!;
  const otherTrack = new Track(opposite.geometry);
  const intervals: Interval[] = [];
  const offsets: number[] = [];
  const oppositeOffsets: number[] = [];
  const flagged = [];
  for(let start=0;start<track.length;start+=10) {
    const end=Math.min(track.length,start+10);
    const sample=track.at((start+end)/2);
    const [lon,lat]=sample.coordinates;
    const candidates=rails.filter(({bounds:[west,south,east,north]}) =>
      lon>=west-.002 && lon<=east+.002 && lat>=south-.002 && lat<=north+.002)
      .map(({track:rail,level})=>({ ...rail.project(sample.coordinates), level }))
      .sort((a,b)=>a.offset-b.offset);
    const nearest=candidates[0];
    if (nearest) offsets.push(nearest.offset);
    if (!nearest || nearest.offset>20) flagged.push({meters:round(sample.meters), coordinates:sample.coordinates, offset:nearest ? round(nearest.offset) : null});
    oppositeOffsets.push(otherTrack.project(sample.coordinates).offset);
    const aligned=candidates.filter(c=> {
      const angle=Math.abs(turn(sample.heading,c.heading));
      return c.offset<=18 && Math.min(angle,180-angle)<=35;
    });
    const best=aligned[0];
    const level=best && !aligned.some(c=>c.level!==best.level && c.offset<=best.offset+4) ? best.level : 'unknown';
    const previous=intervals.at(-1);
    if(previous?.level===level) previous.end=end;
    else intervals.push({start,end,level});
  }
  const platforms=variant.platformIds.map(id=>{
    const platform=stationPlatforms.get(id)!;
    const nearest=platformWays.map(way=>({wayId:way.id,offset:way.track.project(platform.coordinates).offset})).sort((a,b)=>a.offset-b.offset)[0];
    const projection=track.project(platform.coordinates);
    return { id, nearestOsmPlatform:{...nearest,offset:round(nearest.offset)}, offset:round(projection.offset),
      meters:round(projection.meters) };
  });
  return [variant.id,{ intervals, routeLength:round(track.length), gtfsToOsm:stats(offsets),
    oppositeDirection:stats(oppositeOffsets), flagged, platforms }];
}));
await writeFile(folder+'comparison.json',JSON.stringify(comparisons)+'\n');
for(const [id,{routeLength,gtfsToOsm,oppositeDirection,flagged,intervals}] of Object.entries(comparisons)) {
  console.log(id,routeLength,gtfsToOsm,oppositeDirection,flagged.length, Object.groupBy(intervals,x=>x.level).unknown?.reduce((s,x)=>s+x.end-x.start,0));
}
