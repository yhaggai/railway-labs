import test from 'node:test';
import assert from 'node:assert/strict';
import {Scene,Mesh,MeshBasicMaterial,PlaneGeometry,Vector3} from 'three';
import {local} from '../src/ride/geometry.ts';
import {decodeMesh,inScanArea,scanLayer,scanRadii,surfaceLevel,type ScanState} from '../src/ride/scan.ts';

const azrieli=local([34.79,32.074]);

test('I3S triangle offsets, altitudes and JPEG UVs survive local projection',()=>{
  const binary=new ArrayBuffer(8+32*3);
  new DataView(binary).setUint32(0,3,true);
  new Float32Array(binary,8,9).set([0,0,0, .001,0,-5, 0,.001,3]);
  new Float32Array(binary,8+24*3,6).set([0,0, 1,0, 0,1]);
  const geo=decodeMesh(binary,[34.79,32.074,18],3);
  const xyz=geo.getAttribute('position');
  assert.ok(Math.abs(xyz.getX(1)-azrieli.x-94.45)<.001);
  assert.ok(Math.abs(xyz.getY(2)-azrieli.y-110.89)<.001);
  assert.equal(xyz.getZ(1),13);
  assert.deepEqual([...geo.getAttribute('uv').array],[0,0,1,0,0,1]);
  geo.dispose();
  assert.throws(()=>decodeMesh(binary.slice(0,7),[0,0,0],3));
  assert.throws(()=>decodeMesh(binary.slice(0,-1),[0,0,0],3));
  assert.throws(()=>decodeMesh(binary,[0,0,0],6));
});

test('a roof does not raise the whole street and scattered triangles do not count as coverage',()=>{
  const plane=(span:number,z:number)=>new Mesh(new PlaneGeometry(span,span).translate(0,0,z),new MeshBasicMaterial());
  const road=plane(110,22),roof=plane(25,185);
  const p=new Vector3();
  assert.equal(surfaceLevel([road,roof],p),22);
  assert.equal(surfaceLevel([roof],p),null);
  assert.equal(surfaceLevel([road],new Vector3(80,0,0)),null);
  for(const tile of [road,roof]){tile.geometry.dispose();tile.material.dispose();}
});

test('HD adds local detail and zoom increases resolution only close to the track',()=>{
  const regular=scanRadii(240,false),hd=scanRadii(240,true),zoom=scanRadii(90,true);
  assert.deepEqual(hd.slice(0,-1),regular);
  assert.deepEqual(zoom.slice(0,-1),hd);
  assert.ok(zoom.at(-1)!<hd.at(-1)!&&hd.at(-1)!<regular.at(-1)!);
});

test('local mode and out-of-bounds views never request scans, an outage falls back and backs off',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:503}));
  const states:ScanState[]=[];
  const scene=new Scene();
  const layer=scanLayer(scene,s=>states.push(s));
  const batYam=local([34.75,32.02]);
  assert.ok(inScanArea(azrieli)&&!inScanArea(batYam));
  assert.equal(layer.update(false,azrieli,250),false);
  assert.equal(layer.update(true,batYam,250),false);
  assert.equal(fetch.mock.callCount(),0);
  assert.equal(layer.update(true,azrieli,250),false);
  await new Promise(r=>setImmediate(r));
  assert.deepEqual(states,['outside','loading','offline']);
  assert.equal(layer.update(true,azrieli.clone().add(new Vector3(100,0,0)),250),false);
  assert.equal(fetch.mock.callCount(),1);
  layer.dispose();
  assert.equal(scene.children.length,0);
});

test('disabling a scan cancels outstanding transfers and a late result cannot reactivate it',async t=>{
  let signal:AbortSignal|undefined,finish!:(response:Response)=>void;
  t.mock.method(globalThis,'fetch',(_url:string,opts:RequestInit)=>{
    signal=opts.signal!;
    assert.equal(opts.credentials,'omit');
    assert.equal(opts.referrerPolicy,'no-referrer');
    return new Promise<Response>(resolve=>{finish=resolve;});
  });
  const states:ScanState[]=[];
  const layer=scanLayer(new Scene(),s=>states.push(s));
  layer.update(true,azrieli,200);
  assert.equal(signal?.aborted,false);
  layer.update(false,azrieli,200);
  assert.ok(signal?.aborted);
  finish(Response.json({nodes:[]}));
  await new Promise(r=>setImmediate(r));
  assert.deepEqual(states,['loading','off']);
  layer.dispose();
});
