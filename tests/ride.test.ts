import {Mesh,Raycaster,Vector2,Vector3} from 'three';
import {openRamps} from '../src/ride/underpass.ts';
import {clearPitch} from '../src/ride/sightline.ts';
import {kind,scenery} from '../src/ride/geodata.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {routes} from '../scripts/benchmark.ts';
import {local,railway} from '../src/ride/geometry.ts';
import {nearby,type Place} from '../src/ride/places.ts';
import {drawRadius,fadeEnd,patchStep} from '../src/ride/daylight.ts';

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
test('Beilinson has two open tracks and a separate covered crossing east of the platforms',()=>{
  const services=routes.filter(({route})=>route.stops.some(s=>s.station.id===36322));
  assert.ok(services.length>=2);
  const lanes=new Set<number>();
  for(const {route} of services){
    const rail=railway(route.track,route.stops);
    const station=rail.station;
    const ground=new Mesh();
    ground.position.copy(rail.at(station));
    openRamps(ground,840,rail,true);
    ground.updateMatrixWorld();
    const hasRoad=(east:number,side=0)=>{
      const ray=new Raycaster(rail.onTrack(rail.atEast(east),12,side),new Vector3(0,0,-1));
      return ray.intersectObject(ground).length>0;
    };
    const stop=rail.trainPosition(station);
    lanes.add(Math.sign(rail.runningPose(stop,8).p.y-rail.at(stop).y));
    assert.equal(rail.eastOfStation(stop),-12);
    assert.equal(rail.slope(stop),0);
    assert.ok(rail.depth(stop)>0);
    assert.ok(!rail.underground(stop));
    for(const side of [-2.7,2.7]){
      for(const east of [-135,-45,0,25,78,290,360])assert.ok(!hasRoad(east,side));
      for(const east of [-180,90,170,255,395])assert.ok(hasRoad(east,side));
    }
    assert.ok(hasRoad(0,9));
    assert.ok(rail.at(rail.atEast(90)).x>rail.at(station).x);
    assert.ok(rail.underground(rail.atEast(90)));
    assert.ok(!rail.underground(rail.atEast(270)));
    assert.ok(rail.depth(rail.atEast(170))>rail.depth(stop));
    assert.equal(rail.depth(rail.atEast(-165)),0);
    assert.equal(rail.depth(rail.atEast(385)),0);
  }
  assert.equal(lanes.size,2);
});
test('3D uses station-specific surface and underground geometry',()=>{
  const {route}=routes[2];
  const rail=railway(route.track);
  for(const [name,below] of [['Bloomfield Stadium',false],['Carlebach',true],['Arlozorov',true],['Kroll',false]] as const){
    const stop=route.stops.find(s=>s.station.nameEn===name)!;
    assert.equal(rail.underground(stop.position.meters),below);
  }
});
test('a roof over a tunnel does not lock the camera, but a building in front still lifts it',()=>{
  const [roof,wall]=scenery([
    [kind.building,200,-50,-50,50,-50,50,50,-50,50],
    [kind.building,300,200,-50,300,-50,300,50,200,50]
  ],[]);
  const target=new Vector3(0,0,3);
  const offset=new Vector3(100,0,25);
  const base=clearPitch([],target,offset);
  assert.equal(clearPitch([roof],target,offset),base);
  assert.ok(clearPitch([roof,wall],target,offset)>base);
  assert.equal(clearPitch([roof,wall],target,offset.set(-100,0,25)),base);
});
test('city data is decodable and includes OSM buildings, streets and green areas',()=>{
  const rows:number[][]=JSON.parse(gunzipSync(readFileSync(new URL('../public/ride/corridor.gz',import.meta.url))).toString());
  for(const kind of [1,2,3,4,5,6,7,8,9,10,11])assert.ok(rows.some(r=>r[0]===kind));
  assert.ok(rows.every(r=>r.length%2===0&&r.length>=([2,5,8,11].includes(r[0])?6:8)&&r.every(Number.isFinite)));
});
test('the extended skyline surrounds both branches and fades before a patch boundary',()=>{
  assert.ok(fadeEnd>=2000&&fadeEnd+patchStep<=drawRadius);
  const rows:number[][]=JSON.parse(gunzipSync(readFileSync(new URL('../public/ride/horizon.gz',import.meta.url))).toString());
  assert.ok(rows.every(row=>row.length>=6&&row.length%2===0&&row.every(Number.isFinite)));
  assert.ok(rows.some(row=>row[0]===kind.street));
  const skyline=scenery(rows,[]).filter(f=>f.kind===kind.building);
  for(const {id,route} of routes){
    const rail=railway(route.track);
    for(const fraction of [0,.25,.5,.75,1]){
      const p=rail.at(fraction*route.track.length);
      const center=new Vector2(p.x,p.y);
      assert.ok(skyline.some(f=>{
        const d=f.center.distanceTo(center);
        return d>1500&&d<fadeEnd;
      }),'Missing distant buildings along '+id+' at '+fraction);
    }
  }
});
test('underground fixes locate streets and landmarks on the surface',()=>{
  const data:Place[]=JSON.parse(gunzipSync(readFileSync(new URL('../public/ride/places.gz',import.meta.url))).toString());
  const route=railway(routes[2].route.track);
  assert.ok(route.underground(11300));
  const places=nearby(data,route.at(11300));
  assert.equal(places[0].name,'מנחם בגין');
  assert.ok(places[0].distance<6);
  assert.ok(places.some(p=>p.name==='מרכז עזריאלי'&&p.distance<100&&p.kind==='p'));
  assert.ok(!data.some(([kind,name])=>kind!=='p'&&name.startsWith('מנהרת')));
  assert.ok(nearby(data,route.at(8500)).some(p=>p.name==='פארק המסילה'));
});

test('city scenery spans all six directional variants, including both branches',()=>{
  const layer=(file:string):number[][]=>JSON.parse(gunzipSync(readFileSync(new URL('../public/ride/'+file+'.gz',import.meta.url))).toString());
  const data=scenery(layer('corridor'),layer('heights'));
  assert.equal(routes.length,6);
  const az=railway(routes[2].route.track).at(11300);
  const center=new Vector2(az.x,az.y);
  const towers=data.filter(f=>f.kind===kind.building&&center.distanceTo(f.center)<170&&f.size>148);
  assert.deepEqual(towers.map(f=>f.size).sort((a,b)=>a-b),[154,169,187]);
  assert.ok(layer('canopy').some(([x,y,d])=>d>0&&Math.hypot(x-az.x,y-az.y)<100));
  for(const {id,route} of routes){
    const rail=railway(route.track);
    for(let m=0;m<route.track.length;m+=100){
      const {x,y}=rail.at(m);
      let buildings=0,streets=0;
      for(const f of data){
        if(Math.abs(x-f.center.x)>300||Math.abs(y-f.center.y)>300)continue;
        if(f.kind===kind.building)buildings++;
        if(f.kind===kind.street)streets++;
        if(buildings&&streets)break;
      }
      assert.ok(buildings&&streets,'Empty patch on variant '+id+' at '+m+' m');
    }
  }
});

test('station tours cover each exit once and keep railway stations distinct',async()=>{
  const {entrances,stationViews}=await import('../src/ride/railStations.ts');
  const {exits}=await import('../src/exits.ts');
  assert.equal(entrances.length,exits.length);
  assert.equal(new Set(entrances.map(e=>e.key)).size,exits.length);
  for(const [id,ref,lat,lon] of exits){
    const entry=entrances.find(e=>e.station===id&&e.ref===ref)!;
    const view=stationViews[entry.key];
    assert.ok(view.eye.every(Number.isFinite));
    assert.ok(entry.centre.distanceTo(local([lon,lat]))<6);
  }
  assert.equal(Object.keys(stationViews).length,exits.length+6);
});

test('stadium tours target the mapped grounds and replace duplicate place labels',async()=>{
  const {stationViews}=await import('../src/ride/railStations.ts');
  const {inStadium}=await import('../src/ride/stadium.ts');
  const names=['אצטדיון בלומפילד','אצטדיון המושבה'];
  for(const [i,id] of (['bloomfield','stadium'] as const).entries()){
    const {at:[x,y],venue}=stationViews[id];
    assert.ok(venue&&inStadium(x,y));
    assert.ok(inStadium(x+34,y+52));
    assert.ok(!inStadium(x+145,y));
    const places:Place[]=[['p',names[i],x,y],['p','פארק',x+120,y]];
    assert.deepEqual(nearby(places,new Vector3(x,y,0)).map(p=>p.name),['פארק']);
  }
});
