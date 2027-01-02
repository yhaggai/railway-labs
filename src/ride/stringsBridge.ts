import * as T from 'three';
import {Batch} from './models.ts';
import type {Feature} from './geodata.ts';

// Shared OSM junction at Jabotinsky and Basel, in corridor metres.
const fork=new T.Vector2(6272.5,10174.2);
const white=0xfffdf5;

export function stringsBridge(group:T.Group,props:Batch,feature:Feature){
  const index=feature.points.findIndex(p=>p.distanceTo(fork)<1);
  if(index<0)return false;
  const tubes=new Batch();
  const vertical=new T.Vector3(0,1,0);
  function tube(a:T.Vector3,b:T.Vector3,diameter:number,color=white){
    const delta=b.clone().sub(a);
    const length=delta.length();
    const rotation=new T.Quaternion().setFromUnitVectors(vertical,delta.normalize());
    tubes.items.push([color,new T.Matrix4().compose(a.clone().lerp(b,.5),rotation,
      new T.Vector3(diameter,length,diameter))]);
  }
  const mast=(z:number)=>new T.Vector3(fork.x-.035*z,fork.y+2+.33*z,z);
  // Only the through way owns the common pier and tapered steel needle.
  if(index>0){
    for(const [bottom,top,r1,r2] of [[0,7,.95,.65],[7,21,.65,.89],[21,26,.89,.25],[26,29,.25,.025]]){
      const a=mast(bottom),b=mast(top);
      const section=new T.Mesh(new T.CylinderGeometry(r2,r1,a.distanceTo(b),8),
        new T.MeshLambertMaterial({color:white}));
      section.position.lerpVectors(a,b,.5);
      section.quaternion.setFromUnitVectors(vertical,b.sub(a).normalize());
      section.castShadow=true;
      group.add(section);
    }
    props.add(white,fork.x,fork.y+2,6.7,5,6,.9);
  }
  function span(path:T.Vector2[],main:boolean){
    const curve=new T.SplineCurve(path);
    const length=curve.getLength();
    const count=Math.ceil(length/2);
    function point(t:number,side:number,z:number){
      const p=curve.getPointAt(t),d=curve.getTangentAt(t);
      return new T.Vector3(p.x-side*d.y,p.y+side*d.x,z);
    }
    for(let i=0;i<count;i++){
      const t=i/count,next=(i+1)/count;
      const a=point(t,0,7),b=point(next,0,7);
      const angle=Math.atan2(b.y-a.y,b.x-a.x);
      props.add(0x87b4bd,(a.x+b.x)/2,(a.y+b.y)/2,7.17,a.distanceTo(b)+.12,4,.22,angle);
      props.add(white,a.x,a.y,6.96,.14,4.45,.24,angle);
      tube(point(t,0,6.65),point(next,0,6.65),.65);
      for(const side of [-1,1]){
        tube(point(t,side*2,7),point(next,side*2,7),.35);
        if(i<2)continue;
        tube(point(t,side*2,7),point(t,side*1.8,8.55),.115);
        for(const z of [7.65,8.05,8.55]){
          const offset=side*(2-.13*(z-7));
          tube(point(t,offset,z),point(next,offset,z),z===8.55?.115:.055);
        }
      }
    }
    const end=point(1,0,3.3);
    props.add(white,end.x,end.y,3.3,2,2,6.6);
    const stays=main?12:9;
    for(let i=0;i<stays;i++){
      const fraction=i/(stays-1);
      const t=.18+.77*fraction;
      for(const side of main?[-1,1]:[path[1].x<fork.x?-1:1]){
        const anchor=point(t,side*2.55,7);
        tube(point(t,side*1.9,7),anchor,.27);
        tube(anchor,mast(21.4+fraction*4.3),.115);
      }
    }
  }
  if(index>0)span(feature.points.slice(0,index+1).reverse(),false);
  span(feature.points.slice(index),index>0);
  tubes.build(group,new T.CylinderGeometry(.5,.5,1,6));
  return true;
}
