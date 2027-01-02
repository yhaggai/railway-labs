import { MathUtils, Vector3 } from 'three';
import type { Route } from '../routes.ts';
import type { Track } from '../track.ts';
import type { Coord } from '../model.ts';

export const local=([lon,lat]:Coord)=>new Vector3((lon-34.8)*94450,(lat-32)*110890,0);

// Eastward metres from the GTFS stop. OSM ways 668041647–650, 652 and
// 654 mark the two cuttings and the covered crossing of Kaplan. Heights
// are illustrative. The two mapped track centres are about 5.4 m apart.
export const passage={
  west:-162,platformStart:-54,platformEnd:30,portal:84,exit:262,east:382,
  stationDepth:4.2,drop:6.5,halfWidth:8.6,trackOffset:2.7
};

// Keep GTFS chainage (geodesic metres). Extrapolate the last few metres so
// the camera heading remains stable at each end of the trip.
export function railway(track:Track,stops:Route['stops']=[]){
  const station=stops.find(s=>s.station.id===36322)?.position.meters??Infinity;
  const p=track.geometry.coordinates.map(local),d=track.cumulative;
  function at(m:number){
    let i=0,j=d.length-1;
    while(j-i>1){
      const k=(i+j)>>1;
      if(d[k]<=m)i=k;else j=k;
    }
    return p[i].clone().lerp(p[j],(m-d[i])/(d[j]-d[i]));
  }
  const eastward=Number.isFinite(station)&&at(station+1).x<at(station).x?-1:1;
  const eastOfStation=(m:number)=>(m-station)*eastward;
  const atEast=(east:number)=>station+eastward*east;
  const {west,platformStart,platformEnd,portal,exit,east,stationDepth,drop,trackOffset}=passage;
  // The GTFS point is 12 m east of the centre of the mapped platforms
  // (OSM 1199408614 and 1207603065). Centre the whole consist at the stop.
  function trainPosition(m:number){
    const centre=(platformStart+platformEnd)/2;
    const weight=1-MathUtils.smoothstep(Math.abs(m-station),0,150);
    return m+eastward*centre*weight;
  }
  function depth(m:number){
    const x=eastOfStation(m);
    if(x<platformStart)return stationDepth*MathUtils.smoothstep(x,west,platformStart);
    if(x<portal)return stationDepth+(drop-stationDepth)*MathUtils.smoothstep(x,platformEnd,portal);
    return drop*(1-MathUtils.smoothstep(x,exit,east));
  }
  function slope(m:number,span=4){
    return Math.atan2(depth(m-span/2)-depth(m+span/2),span);
  }
  // Blend the active track back into the shared route on the surface.
  function lane(m:number){
    const x=eastOfStation(m);
    const outside=Math.max(west-x,x-east,0);
    return trackOffset*(1-MathUtils.smoothstep(outside,0,64));
  }
  function pose(m:number,span=5){
    const a=at(m-span/2),b=at(m+span/2);
    return {p:at(m),angle:Math.atan2(a.x-b.x,b.y-a.y)};
  }
  function onTrack(m:number,height:number,side=0){
    const {p,angle}=pose(m);
    p.x+=side*Math.cos(angle);
    p.y+=side*Math.sin(angle);
    p.z=height-depth(m);
    return p;
  }
  function runningPose(m:number,span:number){
    const offset=lane(m);
    if(!offset)return pose(m,span);
    const point=onTrack(m,0,offset);
    const left=lane(m-span/2),right=lane(m+span/2);
    const angle=pose(m,span).angle-Math.atan2(right-left,span);
    return {p:point,angle};
  }
  // Short unmapped intervals inside tunnels are not daylight portals.
  function underground(m:number){
    const x=eastOfStation(m);
    if(x>=west&&x<=east)return x>=portal&&x<=exit;
    const level=track.levelAt(m);
    if(level!=='unknown')return level==='underground';
    return track.intervals.some(i=>i.level==='underground'&&m>=i.start-110&&m<=i.end+110);
  }
  return {at,pose,underground,depth,slope,station,onTrack,eastOfStation,atEast,lane,runningPose,trainPosition};
}
export type Railway=ReturnType<typeof railway>;
