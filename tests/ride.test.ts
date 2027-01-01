import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {routes} from '../scripts/benchmark.ts';
import {local,railway} from '../src/ride/geometry.ts';

test('3D follows measured chainage on every service, including bends and terminals',()=>{
  for(const {route} of routes){
    const rail=railway(route.track);
    for(const stop of route.stops){
      const {p,angle}=rail.pose(stop.position.meters);
      assert.ok(p.distanceTo(local(stop.position.coordinates))<.2);
      const next=rail.at(stop.position.meters+2).sub(p);
      assert.ok(next.y*Math.cos(angle)-next.x*Math.sin(angle)>1);
    }
    for(const m of [0,route.track.length]){
      assert.ok(rail.at(m-13).distanceTo(rail.at(m+13))>22);
    }
  }
});
test('3D uses station-specific surface and underground geometry',()=>{
  const {route}=routes[2];
  const rail=railway(route.track);
  for(const [name,below] of [['Bloomfield Stadium',false],['Carlebach',true],['Arlozorov',true],['Kroll',false]] as const){
    const stop=route.stops.find(s=>s.station.nameEn===name)!;
    assert.equal(rail.underground(stop.position.meters),below);
  }
});
test('city data is decodable and includes OSM buildings, streets and green areas',()=>{
  const rows:number[][]=JSON.parse(gunzipSync(readFileSync(new URL('../public/ride/corridor.gz',import.meta.url))).toString());
  for(const kind of [1,2,3])assert.ok(rows.some(r=>r[0]===kind));
  assert.ok(rows.every(r=>r.length%2===0&&r.length>=(r[0]===2?6:8)&&r.every(Number.isFinite)));
});
