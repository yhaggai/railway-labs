import {stringsBridge} from './stringsBridge.ts';
import {stadium,inStadium} from './stadium.ts';
import {railStations,entrances} from './railStations.ts';
import type {Stop} from '../routes.ts';
import {car} from './car.ts';
import type {Railway} from './geometry.ts';
import {patchStep} from './daylight.ts';
import {lightMaterial,streetlights} from './streetlights.ts';
import type {Atmosphere} from './atmosphere.ts';
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {Batch} from './models.ts';
import type {Place} from './places.ts';
import {kind,type City} from './geodata.ts';
import {detail,furniture,openGround} from './streetDetails.ts';
import {stairs,streetAccess} from './beilinson.ts';
import {openRamps,underpass} from './underpass.ts';
import {ground,distantGround,extent} from './ground.ts';
import {buildings,skyline} from './architecture.ts';

// Three intersecting leaf clusters, with a dappled canopy visible from above.
// Alpha-tested edges keep the foliage and its shadows in one instanced draw.
let leaves:HTMLCanvasElement;
function foliage(){
  if(!leaves){
    leaves=document.createElement('canvas');
    leaves.width=leaves.height=256;
    const ctx=leaves.getContext('2d')!;
    let s=1234;
    const random=()=>((s=Math.imul(1664525,s)+1013904223>>>0)/4294967296);
    for(let i=0;i<130;i++){
      const a=random()*2*Math.PI,r=101*Math.sqrt(random()),x=128+Math.cos(a)*r,y=128+Math.sin(a)*r;
      for(let j=0;j<100;j++){
        const dx=random()*38-19,dy=random()*38-19;
        const v=Math.floor(60+75*random()+(101-r)*.48+(.5-dy/38)*86);
        ctx.fillStyle='rgb('+v+','+v+','+v+')';
        ctx.beginPath();ctx.arc(x+dx,y+dy,random()*4+1,0,Math.PI*2);ctx.fill();
      }
    }
  }
  const map=new T.CanvasTexture(leaves);map.colorSpace=T.SRGBColorSpace;
  const geo=mergeGeometries([
    new T.PlaneGeometry().translate(0,0,.13),
    new T.PlaneGeometry().rotateX(1.33),
    new T.PlaneGeometry().rotateY(1.3),
    new T.PlaneGeometry(.9,.9).rotateZ(.4).rotateY(.45).translate(0,0,-.09)
  ]);
  // Give the card normals a common upward component so their edges blend.
  const normals=geo.getAttribute('normal'),position=geo.getAttribute('position');
  for(let i=0;i<normals.count;i++)normals.setXYZ(i,position.getX(i),position.getY(i),.9);
  return {geo,material:new T.MeshLambertMaterial({map,alphaTest:.48,side:T.DoubleSide})};
}

// Distances follow the complete mapped way, including its short bends.
// Sampling the front and back keeps the car's orientation continuous at corners.
function roadPath(points:T.Vector2[]){
  const distance=[0];
  for(let i=1;i<points.length;i++){
    distance.push(distance[i-1]+points[i-1].distanceTo(points[i]));
  }
  const length=distance[distance.length-1];
  const loop=points[0].equals(points[points.length-1]);
  function sample(m:number,out:T.Vector2){
    if(loop)m=T.MathUtils.euclideanModulo(m,length);
    let lo=0,hi=distance.length-1;
    while(hi-lo>1){
      const mid=(lo+hi)>>1;
      if(distance[mid]<=m)lo=mid;
      else hi=mid;
    }
    const ratio=(m-distance[lo])/(distance[hi]-distance[lo]||1);
    return out.lerpVectors(points[lo],points[hi],ratio);
  }
  return {length,loop,sample};
}

// All components share a local origin so a turn also steers the light beams.
function vehicle(props:Batch,lamps:Batch,beams:Batch,seed:number){
  car(props,seed,0,0,0);
  for(const side of [-1,1]){
    lamps.add(0xe3f3ff,2.32,side*.64,.86,1,1,1);
    lamps.add(0xff2615,-2.32,side*.64,.86,1,1,1);
  }
  beams.add(0xffffff,9.3,0,.14,14,8,1);
}

export function streets(group:T.Group,city:City,places:Place[],focus:T.Vector3,range:number,state:Atmosphere,rideFocus:T.Vector3,rail:Railway,meters:number,stops:Stop[]){
  const drawRadius=range+patchStep;
  const origin=new T.Vector2(focus.x,focus.y);
  railStations(group,origin);
  stadium(group,origin,state);
  const far=city.features.filter(f=>f.center.distanceTo(origin)<drawRadius+f.radius);
  const features=far.filter(f=>f.center.distanceTo(origin)<455+f.radius);
  const floor=ground(features,city.textures,origin,city.details);
  const distantFloor=distantGround(far,origin,drawRadius);
  const ramps=Number.isFinite(rail.station)&&rail.at(rail.atEast(110)).distanceTo(focus)<690;
  if(ramps)underpass(group,rail);
  const access=stairs.every(({start})=>Math.hypot(start.x-origin.x,start.y-origin.y)<extent/2-30);
  const walk=access?streetAccess(group):undefined;
  if(ramps||access){
    openRamps(floor.mesh,extent,ramps?rail:undefined,access);
    openRamps(distantFloor,2*drawRadius,ramps?rail:undefined,access);
  }
  group.add(floor.mesh,distantFloor);
  floor.texture.addEventListener('dispose',()=>floor.blocks.dispose());
  const nearby=[],distant=[];
  for(const feature of far){
    if(feature.kind!==kind.building)continue;
    const detailed=feature.center.distanceTo(origin)<760+feature.radius;
    if(detailed)nearby.push(feature);
    else distant.push(feature);
  }
  skyline(group,distant);
  buildings(group,nearby,origin,floor.texture,floor.blocks,city.textures.pavement,city.facades);
  const props=new Batch(),trees=new Batch(),cars=new Batch();
  const lamps=new Batch(),beams=new Batch();
  const traffic:{first:number;end:number;path:ReturnType<typeof roadPath>;offset:number;
    speed:number;lane:number}[]=[];
  // Deck, parapets and supports for the mapped pedestrian bridges.
  for(const f of features){
    if(f.kind!==kind.bridge||f.size>=3)continue;
    if(stringsBridge(group,props,f))continue;
    for(let i=1;i<f.points.length;i++){
      const a=f.points[i-1],b=f.points[i],len=a.distanceTo(b);
      const angle=Math.atan2(b.y-a.y,b.x-a.x);
      const mid=a.clone().lerp(b,.5);
      props.add(0xcdc8c0,mid.x,mid.y,6.8,len+.3,4.2,1,angle);
      for(const side of [-2,2]){
        props.add(0xb0bfc5,mid.x-side*Math.sin(angle),mid.y+side*Math.cos(angle),7.9,len,.22,1.37,angle);
      }
      if(len>10){
        for(const p of [a,b])props.add(0xe0ded5,p.x,p.y,3.2,1.5,3,6.4,angle);
      }
    }
  }
  const near=(x:number,y:number)=>Math.hypot(x-focus.x,y-focus.y)<335;
  // Canopy points are approximate. Reserve space around the surface tracks
  // so trunks and low leaves never intersect the train or its platform.
  const platforms=stops.filter(s=>Math.abs(s.position.meters-meters)<450 &&
    !rail.underground(s.position.meters)).map(s=>{
      const {p,angle}=rail.pose(s.position.meters,60);
      return {p,dx:-Math.sin(angle),dy:Math.cos(angle)};
    });
  const corridor:T.Vector3[]=[];
  for(let m=meters-440;m<=meters+440;m+=4){
    if(!rail.underground(m))corridor.push(rail.at(m));
  }
  const free=openGround(features,origin);
  const planted:number[][]=[];
  function tree(x:number,y:number,r:number,height?:number){
    if(!near(x,y)||inStadium(x,y)||!free(x,y))return;
    if(entrances.some(e=>Math.hypot(x-e.centre.x,y-e.centre.y)<9+r))return;
    const clearance=Math.max(5.4,3.2+r);
    if(corridor.some(p=>(p.x-x)**2+(p.y-y)**2<clearance**2))return;
    const seed=Math.abs(Math.floor(x*31+y*79));
    planted.push([x,y,r]);
    const h=height??(r*1.6+1.4+seed%4);
    props.add(0x635244,x,y,h*.33,.32,.32,h*.66);
    trees.add([0x526633,0x597134,0x7d9043,0x64793c,0x394e38,0x7c8b4f][seed%6],
      x,y,h*.72,r*2.45,r*2.38,Math.min(h,2*r),seed%13);
    floor.shadow(x,y,r);
  }
  for(const [x,y,diameter,height] of city.crowns)tree(x,y,diameter/2,height);
  for(const [type,,x,y] of places){
    if(type!=='t'||!near(x,y))continue;
    if(!planted.some(([u,v,r])=>(x-u)**2+(y-v)**2<(r+1)**2))tree(x,y,3.6);
  }
  for(const [code,east,north,angle] of city.details){
    const x=east/10,y=north/10;
    if(code>detail.bench||!near(x,y)||!free(x,y))continue;
    if(corridor.some(p=>(p.x-x)**2+(p.y-y)**2<7**2))continue;
    const clearance=code===detail.shelter?2.25:code===detail.bench?1.15:.5;
    if(planted.some(([u,v])=>(x-u)**2+(y-v)**2<clearance**2))continue;
    furniture(props,code,x,y,angle/1000);
  }
  for(const f of features){
    const {points,seed,size}=f;
    if(f.kind!==kind.street||size<4)continue;
    if(f.box.distanceToPoint(origin)>360)continue;
    const path=roadPath(points);
    if(path.length<24)continue;
    // Repeatable spacing and one speed per lane avoid overtaking in the same
    // lane. Narrow streets carry a single stream to prevent head-on overlap.
    const count=Math.max(1,Math.floor(path.length/(19+seed%14)));
    const spacing=path.length/count;
    for(let i=0;i<count;i++){
      const direction=(seed+(size>5?i:0))%2===0?1:-1;
      const first=cars.items.length;
      vehicle(cars,lamps,beams,seed+3*i);
      traffic.push({first,end:cars.items.length,path,offset:i*spacing+seed%spacing,
        speed:direction*(6+seed%5),lane:size<=5?0:size/2-1.55});
    }
  }
  const lights=streetlights(group,far,props,origin,rideFocus,range,state);
  props.build(group);
  const {geo,material}=foliage();
  trees.build(group,geo,material);
  const vehicles=cars.build(group);
  vehicles.castShadow=false;
  vehicles.frustumCulled=false;
  vehicles.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const glow=lamps.build(lights,new T.PlaneGeometry(),lightMaterial(state,rideFocus,range,'LAMP'));
  const cones=beams.build(lights,new T.PlaneGeometry(),lightMaterial(state,rideFocus,range,'BEAM'));
  for(const mesh of [glow,cones]){
    mesh.castShadow=mesh.receiveShadow=mesh.frustumCulled=false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  }
  const pose=new T.Matrix4(),matrix=new T.Matrix4();
  const front=new T.Vector2(),rear=new T.Vector2();
  function move(batch:Batch,mesh:T.InstancedMesh,index:number){
    matrix.multiplyMatrices(pose,batch.items[index][1]);
    mesh.setMatrixAt(index,matrix);
  }
  function animate(seconds:number,showCars=true){
    lights.visible=state.windowLight.value>0;
    vehicles.visible=glow.visible=cones.visible=showCars;
    if(!showCars)return;
    for(const [index,{first,end,offset,path,speed,lane}] of traffic.entries()){
      const margin=path.loop?0:2.3;
      const position=margin+T.MathUtils.euclideanModulo(offset+seconds*speed,path.length-2*margin);
      const wheelbase=Math.sign(speed)*1.65;
      path.sample(position+wheelbase,front);
      path.sample(position-wheelbase,rear);
      const heading=Math.atan2(front.y-rear.y,front.x-rear.x);
      let x=(front.x+rear.x)*.5+Math.sin(heading)*lane;
      let y=(front.y+rear.y)*.5-Math.cos(heading)*lane;
      for(const {p,dx,dy} of platforms){
        const along=Math.abs((x-p.x)*dx+(y-p.y)*dy);
        if(along>61 || Math.abs(dx*Math.cos(heading)+dy*Math.sin(heading))<.82)continue;
        // In narrow streets a mapped traffic lane can overlap the synthetic
        // platform. Ease the lane out before the first platform slab.
        const across=(x-p.x)*dy-(y-p.y)*dx;
        if(across<=0 || across>=5.95)continue;
        const correction=(5.95-across)*(1-T.MathUtils.smoothstep(along,41,61));
        x+=dy*correction;
        y-=dx*correction;
      }
      pose.makeRotationZ(heading).setPosition(x,y,0);
      for(let i=first;i<end;i++)move(cars,vehicles,i);
      if(lights.visible){
        move(beams,cones,index);
        for(let i=0;i<4;i++)move(lamps,glow,index*4+i);
      }
    }
    if(lights.visible){
      glow.instanceMatrix.needsUpdate=true;
      cones.instanceMatrix.needsUpdate=true;
    }
    vehicles.instanceMatrix.needsUpdate=true;
  }
  return {animate,walk,blocks:floor.blocks,ground:floor.texture,origin};
}
