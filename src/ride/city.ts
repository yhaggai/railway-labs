import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {Batch} from './models.ts';
import type {Place} from './places.ts';
import {kind,type City,inside} from './geodata.ts';
import {ground,distantGround} from './ground.ts';
import {drawRadius} from './daylight.ts';
import {buildings} from './architecture.ts';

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

const paint=[0xe3e5e7,0x35455e,0xcdd0cf,0xb64236,0xf6f4eb,0x8fa4af,0x292932,0xf5f6f3];
function car(props:Batch,seed:number,x:number,y:number,ang:number){
  const color=paint[seed%paint.length];
  props.add(0x232128,x,y,.3,4.1,1.76,.42,ang);
  props.add(color,x,y,.7,4.48,1.87,.76,ang);
  props.add(0x253340,x,y,1.15,2.78,1.7,.52,ang);
  props.add(color,x,y,1.44,1.8,1.6,.12,ang);
  for(const side of [-1,1]){
    props.add(0x9f2922,x-2.25*Math.cos(ang)+side*.61*Math.sin(ang),
      y-2.25*Math.sin(ang)-side*.61*Math.cos(ang),.75,.1,.56,.22,ang);
  }
}

export function streets(group:T.Group,city:City,places:Place[],focus:T.Vector3){
  const origin=new T.Vector2(focus.x,focus.y);
  const far=city.features.filter(f=>f.center.distanceTo(origin)<drawRadius+f.radius);
  const features=far.filter(f=>f.center.distanceTo(origin)<455+f.radius);
  const floor=ground(features,city.textures,origin);
  group.add(floor.mesh,distantGround(far,origin));
  floor.texture.addEventListener('dispose',()=>floor.blocks.dispose());
  buildings(group,far.filter(f=>f.kind===kind.building),origin,floor.texture,floor.blocks,city.textures.pavement,city.facades);
  const props=new Batch(),trees=new Batch();
  // Deck, parapets and supports for the mapped pedestrian bridges.
  for(const f of features){
    if(f.kind!==kind.bridge||f.size>=3)continue;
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
  function tree(x:number,y:number,r:number){
    if(!near(x,y))return;
    const seed=Math.abs(Math.floor(x*31+y*79));
    const h=r*1.6+1.4+seed%4;
    props.add(0x635244,x,y,h*.33,.32,.32,h*.66);
    trees.add([0x526633,0x597134,0x7d9043,0x64793c,0x394e38,0x7c8b4f][seed%6],
      x,y,h*.72,r*2.78,r*2.73,Math.min(h,2*r),seed%13);
    floor.shadow(x,y,r);
  }
  let surveyed=0;
  for(const [x,y,diameter] of city.crowns){
    if(!near(x,y))continue;
    surveyed++;tree(x,y,diameter/2);
  }
  for(const [type,,x,y] of places)if(type==='t')tree(x,y,3.6);
  for(const f of features){
    const {points,seed,size}=f;
    if(f.kind===kind.green&&surveyed<80){
      const min=f.box.min,max=f.box.max;
      for(let x=Math.max(min.x,focus.x-330);x<Math.min(max.x,focus.x+330);x+=10){
        for(let y=Math.max(min.y,focus.y-330);y<Math.min(max.y,focus.y+330);y+=9){
          const u=x+3*Math.sin(y),v=y+4*Math.sin(x);
          if(Math.cos(x+y)>.1&&inside(points,u,v))tree(u,v,3+Math.abs(x%2));
        }
      }
    }
    if(f.kind!==kind.street||size<4)continue;
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],len=a.distanceTo(b);
      if(len<8)continue;
      const ang=Math.atan2(b.y-a.y,b.x-a.x),sin=Math.sin(ang),cos=Math.cos(ang);
      const point=(d:number,w:number)=>[a.x+d*cos-w*sin,a.y+d*sin+w*cos] as const;
      if(size>=5.5){
        for(let j=7;j<len-4;j+=15){
          const [x,y]=point(j,((i+j)%2?1:-1)*(size/2+1.6));
          if(!near(x,y))continue;
          if(surveyed<80){
            tree(x,y,2.8+seed%2);
            if(size>5.5){
              const [u,v]=point(j+1,((i+j)%2?-1:1)*(size/2+2.1));
              tree(u,v,3.4+seed%2);
            }
          }
          if(j%2&&size>=7){
            props.add(0x575b64,x,y,4.1,.16,.16,8.2);
            props.add(0xbec4bf,x,y,8.18,.35,1.4,.2,ang);
          }
        }
      }
      for(let j=5+seed%11;j<len-3;j+=11+(seed*7+i)%18){
        const left=(seed*37+j*13+i)%7<3;
        const [x,y]=point(j,size<=5?0:(left?1:-1)*(size/2-1.95));
        if(!near(x,y))continue;
        car(props,Math.floor(Math.abs(Math.sin(seed*j+i))*53),x,y,ang+(left?Math.PI:0));
        floor.shadow(x,y,1.6);
      }
    }
  }
  props.build(group);
  const {geo,material}=foliage();
  trees.build(group,geo,material);
}
