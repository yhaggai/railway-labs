import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { distance, Track, turn } from '../src/track.ts';
import { buildRoute } from '../src/routes.ts';
import type { Coord, OSMData, Snapshot, Variant } from '../src/model.ts';
import type { Interval } from '../src/track.ts';

const read = (file:string) => JSON.parse(readFileSync(new URL('../public/data/v1/'+file,import.meta.url),'utf8'));
const snapshot:Snapshot=read('routes.json');
const osm:OSMData=read('osm.json');
const comparisons:Record<string,{intervals:Interval[]}>=read('comparison.json');
const east=snapshot.variants.find(v=>v.routeId===34448)!;
const west=snapshot.variants.find(v=>v.routeId===34447)!;
const route=buildRoute(snapshot,east,comparisons[east.id].intervals);
const {track}=route;
function near(actual:number,expected:number,tolerance:number) {
  assert.ok(Math.abs(actual-expected)<=tolerance,`${actual} should be within ${tolerance} of ${expected}`);
}

test('WGS84 geodesic distances accumulate over the full shape and between stations',()=>{
  near(track.length,21170.91,.02);
  const shape=east.geometry.coordinates;
  near(track.length,shape.slice(1).reduce((total,next,i)=>total+distance(shape[i],next),0),1e-7);
  const research=route.research;
  assert.ok(research.slice(1).every((stop,i)=>stop.position.meters-research[i].position.meters >
    distance(stop.position.coordinates,research[i].position.coordinates)-.001));
});

test('distance interpolation reaches endpoints, clamps, and preserves vertices',()=>{
  const coords=track.geometry.coordinates;
  assert.ok(distance(track.at(-5).coordinates,coords[0])<.001);
  assert.ok(distance(track.at(track.length+5).coordinates,coords.at(-1)!)<.001);
  for(let i=1;i<coords.length;i+=19) {
    const length=track.cumulative[i]-track.cumulative[i-1];
    const mid=track.at(track.cumulative[i-1]+length/2);
    near(distance(coords[i-1],mid.coordinates),length/2,.001);
    near(distance(mid.coordinates,coords[i]),length/2,.001);
  }
});

test('coordinate projection locates recorded platform coordinates and interpolated points',()=>{
  for(const stop of route.stops) assert.ok(track.project(stop.platform.coordinates).offset<1);
  for(let meters=100;meters<track.length;meters+=300) {
    const result=track.project(track.at(meters).coordinates);
    near(result.meters,meters,.01);
    assert.ok(result.offset<.01);
  }
  const offTrack:Coord=osm.platforms[0].coordinates[0];
  const projected=track.project(offTrack);
  assert.ok(projected.offset>1);
  near(distance(offTrack,projected.coordinates),projected.offset,.001);
});

test('the selected R1 trip patterns contain the exact ten-stop research sequence in both directions',()=>{
  const wanted=[20711,20713,20715,20717,20719,36309,36313,36322,36347,36370];
  assert.deepEqual(snapshot.researchIds,wanted);
  assert.deepEqual(route.research.map(s=>s.station.id),wanted);
  assert.deepEqual(buildRoute(snapshot,west,[]).research.map(s=>s.station.id),wanted.toReversed());
});

test('headings and curvature follow bends and reverse with orientation',()=>{
  const reversed=track.reverse();
  near(reversed.length,track.length,.001);
  const curved=track.cumulative.find((value,i)=>i>10 && i<track.segments.length-10 &&
    Math.abs(track.curvature(value,45).headingChange)>12)!;
  assert.ok(curved>0);
  for(const meters of [curved,555,3050,15902]) {
    const here=track.at(meters), back=reversed.at(track.length-meters);
    assert.ok(distance(here.coordinates,back.coordinates)<.001);
    near(Math.abs(turn(here.heading,back.heading)),180,.03);
    near(track.curvature(meters,45).radiansPerMeter,-reversed.curvature(track.length-meters,45).radiansPerMeter,1e-7);
    assert.equal(track.levelAt(meters),reversed.levelAt(track.length-meters));
  }
});

test('all six shapes are continuous and preserve station projection order',()=>{
  for(const variant of snapshot.variants) {
    const {track,stops}=buildRoute(snapshot,variant,comparisons[variant.id].intervals);
    assert.ok(track.segments.every(s=>s.length>0 && s.length<650));
    assert.ok(stops.every(s=>s.position.offset<4));
    assert.ok(stops.slice(1).every((s,i)=>s.position.meters>stops[i].position.meters));
    assert.ok(track.intervals.every((interval,i)=>interval.start===(track.intervals[i-1]?.end ?? 0) && interval.end>interval.start));
    near(track.intervals.at(-1)!.end,track.length,1e-8);
  }
});

test('data integrity links GTFS IDs, trip timings, GeoJSON, and real mapped OSM portals',()=>{
  assert.equal(snapshot.variants.length,6);
  assert.equal(new Set(snapshot.stations.map(s=>s.id)).size,34);
  assert.equal(new Set(snapshot.platforms.map(p=>p.id)).size,68);
  for(const station of snapshot.stations) {
    assert.ok(station.nameHe && station.nameEn);
    const platforms=snapshot.platforms.filter(p=>station.id===p.stationID);
    near(platforms.reduce((sum,p)=>sum+p.coordinates[0],0)/platforms.length,station.coordinates[0],1e-9);
    near(platforms.reduce((sum,p)=>sum+p.coordinates[1],0)/platforms.length,station.coordinates[1],1e-9);
  }
  const geojson=read('routes.geojson');
  assert.equal(geojson.type,'FeatureCollection');
  snapshot.variants.forEach((variant:Variant,i)=>{
    assert.ok(variant.tripCount>0);
    assert.equal(variant.schedule.length,variant.platformIds.length-1);
    assert.ok(variant.schedule.every(t=>t.min>=0 && t.min<=t.median && t.median<=t.max));
    assert.equal(geojson.features[i].properties.id,variant.id);
    assert.deepEqual(geojson.features[i].geometry,variant.geometry);
  });
  assert.equal(osm.portals.length,10);
  for(const portal of osm.portals) {
    const ways=osm.ways.filter(w=>portal.ways.includes(w.id));
    assert.ok(ways.some(w=>w.tags.tunnel==='yes') && ways.some(w=>!w.tags.tunnel));
    assert.ok(ways.every(w=>w.nodes[0]===portal.id || w.nodes.at(-1)===portal.id));
  }
});
