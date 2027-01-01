import { Vector3 } from 'three';
import type { Track } from '../track.ts';
import type { Coord } from '../model.ts';

export const local=([lon,lat]:Coord)=>new Vector3((lon-34.8)*94450,(lat-32)*110890,0);

// Keep GTFS chainage (geodesic metres). Extrapolate the last few metres so
// the rear cars don't stack up at the start or end of a trip.
export function railway(track:Track){
  const p=track.geometry.coordinates.map(local),d=track.cumulative;
  function at(m:number){
    let i=0,j=d.length-1;
    while(j-i>1){
      const k=(i+j)>>1;
      if(d[k]<=m)i=k;else j=k;
    }
    return p[i].clone().lerp(p[j],(m-d[i])/(d[j]-d[i]));
  }
  function pose(m:number,span=5){
    const a=at(m-span/2),b=at(m+span/2);
    return {p:at(m),angle:Math.atan2(a.x-b.x,b.y-a.y)};
  }
  // Short unmapped intervals inside tunnels are not daylight portals.
  function underground(m:number){
    const level=track.levelAt(m);
    if(level!=='unknown')return level==='underground';
    return track.intervals.some(i=>i.level==='underground'&&m>=i.start-110&&m<=i.end+110);
  }
  return {at,pose,underground};
}
export type Railway=ReturnType<typeof railway>;
