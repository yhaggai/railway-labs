import type { Snapshot, Variant } from './model.ts';
import { Track } from './track.ts';
import type { Interval } from './track.ts';

export function buildRoute(snapshot: Snapshot, variant: Variant, intervals: Interval[]) {
  const track = new Track(variant.geometry, intervals);
  const stations = new Map(snapshot.stations.map(s=>[s.id,s]));
  const platforms = new Map(snapshot.platforms.map(p=>[p.id,p]));
  const stops = variant.platformIds.map((id,i)=>{
    const platform=platforms.get(id)!;
    return { station:stations.get(platform.stationID)!, platform,
      position:track.project(platform.coordinates), scheduled:variant.schedule[i] };
  });
  const research = stops.filter(stop=>snapshot.researchIds.includes(stop.station.id));
  const hasResearch = research.length===snapshot.researchIds.length &&
    stops.slice(stops.indexOf(research[0]),stops.indexOf(research.at(-1)!)+1).length===research.length;
  return { track, stops, research:hasResearch ? research : [] };
}
export type Route = ReturnType<typeof buildRoute>;
export type Stop = Route['stops'][number];
