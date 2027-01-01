import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {gunzipSync} from 'node:zlib';
import {Vector2} from 'three';
import {kind,scenery} from '../src/ride/geodata.ts';
import {paintedTrack} from '../src/ride/railPaint.ts';
import {Batch} from '../src/ride/models.ts';
import {detail,furniture,openGround} from '../src/ride/streetDetails.ts';

function rows(name:string):number[][]{
  return JSON.parse(gunzipSync(readFileSync(new URL('../public/ride/'+name+'.gz',import.meta.url))).toString());
}

test('regional samples preserve the contrast between Bialik and the Kiryat Aryeh yard',()=>{
  const crowns=rows('regional-canopy');
  assert.ok(crowns.every(r=>r.length===4&&r.every(Number.isFinite)&&r[2]>0&&r[3]>=4));
  const count=(x:number,y:number)=>crowns.filter(([u,v])=>Math.hypot(x-u,y-v)<335).length;
  assert.ok(count(-5023,254)>100); // HaKomemiyut
  assert.ok(count(8174,10501)>100); // Petah Tikva Central Station
  assert.ok(count(1214,9679)>5*count(5846,11747));
});

test('later observations replace only selected regional crowns',()=>{
  const edits:{add:number[][];remove:number[][]}[]=JSON.parse(
    readFileSync(new URL('../scripts/railside-trees.json',import.meta.url),'utf8'));
  const crowns=new Map(rows('regional-canopy').map(([x,y,d])=>[[x,y].join(),d]));
  for(const {add,remove} of edits){
    assert.ok(add.length&&remove.length);
    for(const [x,y,d] of add)assert.equal(crowns.get([x,y].join()),d);
    for(const point of remove)assert.ok(!crowns.has(point.join()));
  }
});

test('red pavement follows mapped surface crossings and stops before platforms',()=>{
  assert.ok(paintedTrack(-4559,1254)); // Bat Yam
  assert.ok(paintedTrack(-5313,2013)); // bend south of Balfour
  assert.ok(paintedTrack(5824,10192)); // Petah Tikva
  assert.ok(!paintedTrack(5790,10197)); // Shaham stop
  assert.ok(!paintedTrack(-4559+20,1254)); // outside the rail bed
  assert.ok(!paintedTrack(1214,9679)); // underground
});

test('trunks avoid mapped surfaces on both sides of a grid boundary',()=>{
  const free=openGround(scenery([
    [kind.street,80,-320,-200,-320,200],
    [kind.rail,28,100,0,400,0],
    [kind.canal,60,0,100,500,100],
    ...[kind.building,kind.water,kind.works,kind.pitch].map((k,i)=>{
      const x=i*100;
      return [k,0,x,300,x+70,300,x+70,340,x,340];
    })
  ],[]),new Vector2());
  for(const x of [-35,-31])assert.equal(free(x,0),false);
  assert.ok(free(-27,0)&&free(-32,25)&&free(12,4));
  assert.ok(!free(15,0)&&!free(35,8));
  for(const x of [3,13,23,33])assert.ok(!free(x,33)&&free(x,35));
});

test('the street layer distinguishes sheltered stops and rectangular sports courts',()=>{
  const data=rows('street-details');
  for(const code of Object.values(detail))assert.ok(data.some(r=>r[0]===code));
  for(const [code,x,y,angle,length,width] of data){
    assert.ok([x,y,angle].every(Number.isFinite));
    if(code>=detail.tennis)assert.ok(length>=width&&width>0);
    else{
      const props=new Batch();
      furniture(props,code,x/10,y/10,angle/1000);
      assert.ok(props.items.length>0);
      assert.ok(props.items.every(([,m])=>m.elements.every(Number.isFinite)));
      // Only sheltered stops have a wide canopy above head height.
      const roof=props.items.some(([,m])=>m.elements[14]>2&&Math.hypot(m.elements[0],m.elements[1])>3);
      assert.equal(roof,code===detail.shelter);
    }
  }
});
