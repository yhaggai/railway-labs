import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {atlasSize,facade,facadeLayout} from '../src/ride/facades.ts';
import {buildings} from '../src/ride/architecture.ts';
import {scenery} from '../src/ride/geodata.ts';
import {disposeGroup} from '../src/ride/models.ts';

test('twice the window resolution fits inside the previous four-sheet pixel budget',()=>{
  const {width,height,layers}=atlasSize;
  assert.equal(width/8,128);
  assert.equal(height/4,128);
  assert.equal(layers,Object.keys(facade).length);
  assert.ok(width*height*layers<4*768*768);
});

test('each façade repeats whole bays on bends and aligns storeys with the roof',()=>{
  for(const [size,radius,seed,style] of [
    [187,31,495156,facade.ribbed],[95,49,477235,facade.curtain],
    [15,126,498933,facade.curtain],[12.8,13,46,facade.shutters],[19.2,9,47,facade.balconies]
  ]){
    const layout=facadeLayout({size,radius,seed});
    assert.equal(layout.style,style);
    let u=layout.u;
    for(const length of [6.85,7.59,7.6,7.5,7.46,7.51,.85,69.6]){
      const width=layout.width(length);
      assert.ok(width>=1/8);
      u+=width;
      assert.ok(Number.isInteger(u*8));
    }
    for(let floor=0;floor<=layout.floors;floor++){
      const v=layout.v(size*floor/layout.floors);
      assert.ok(Math.abs(4*v-Math.round(4*v))<1e-6);
    }
  }
});

function patch(reversed=false){
  const rect=(x:number,h:number)=>{
    const corners=[[x,0],[x+130,0],[x+130,90],[x,90]];
    return [1,h*10,...(reversed?corners.reverse():corners).flat()];
  };
  const group=new T.Group(),streets=new T.Texture(),blocks=new T.Texture();
  const map=new T.DataArrayTexture();
  const features=scenery([rect(0,187),rect(230,12.8)],[]);
  buildings(group,features,new T.Vector2(),streets,blocks,null,{map,detailed:{value:true}});
  const walls=group.children.filter(o=>o instanceof T.Mesh&&o.geometry.hasAttribute('facadeIndex')) as T.Mesh[];
  assert.equal(walls.length,1);
  return {group,wall:walls[0],map,streets,blocks};
}

test('wall normals point outward for both orders of mapped polygons',()=>{
  for(const winding of [false,true]){
    const {group,wall,map,streets,blocks}=patch(winding);
    const attrs=wall.geometry.attributes;
    const {position,normal,facadeIndex}=attrs;
    assert.equal(facadeIndex.count,position.count);
    assert.equal(new Set(facadeIndex.array).size,2);
    for(let i=0;i<position.count;i++){
      const x=position.getX(i),y=position.getY(i);
      const dx=x-(x>20?29.5:6.5),dy=y-4.5;
      assert.ok(normal.getX(i)*dx+normal.getY(i)*dy>0);
    }
    disposeGroup(group);map.dispose();streets.dispose();blocks.dispose();
  }
});

test('drawing 51 floors requires the same number of wall triangles as four floors',()=>{
  const {group,wall,map,streets,blocks}=patch();
  const counts=new Map<number,number>();
  for(const index of wall.geometry.getAttribute('facadeIndex').array)counts.set(index,(counts.get(index)??0)+1);
  assert.deepEqual([...counts.values()],[48,48]);
  disposeGroup(group);map.dispose();streets.dispose();blocks.dispose();
});

test('recycling a city patch leaves the shared façade texture alive',()=>{
  const {group,wall,map,streets,blocks}=patch();
  let released=false;
  map.addEventListener('dispose',()=>{released=true;});
  // Patch lighting is disposable but the sampler belongs to the ride.
  const uniforms:Record<string,{value:unknown}>={};
  const material=wall.material as T.MeshLambertMaterial;
  const shader={uniforms,vertexShader:'',fragmentShader:''} as Parameters<typeof material.onBeforeCompile>[0];
  material.onBeforeCompile(shader,{} as T.WebGLRenderer);
  assert.equal(uniforms.facades.value,map);
  disposeGroup(group);
  assert.equal(released,false);
  map.dispose();streets.dispose();blocks.dispose();
  assert.equal(released,true);
});
