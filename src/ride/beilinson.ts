import * as T from 'three';
import {mallLift,hospitalWalk,stairways} from '../exits.ts';
import {local} from './geometry.ts';
import {Batch} from './models.ts';

const halfWidth=2.1;
const depth=4;
export const stairs=stairways.map(({ref,top,foot})=>{
  const start=local([top[1],top[0]]);
  const delta=local([foot[1],foot[0]]).sub(start);
  const length=delta.length();
  const angle=Math.atan2(delta.y,delta.x);
  const outline=new T.Path([[0,-1],[length,-1],[length,1],[0,1]].map(([x,side])=>
    new T.Vector2(x,side*halfWidth).rotateAround(new T.Vector2(),angle).add(new T.Vector2(start.x,start.y))));
  return {ref,start,length,angle,outline};
});

export function streetAccess(group:T.Group){
  for(const {start,length,angle} of stairs){
    const flight=new T.Group();
    flight.position.copy(start);
    flight.rotation.z=angle;
    group.add(flight);
    const concrete=new Batch(),lights=new Batch();
    const count=24,run=Math.min(.41,length/count);
    for(let i=0;i<count;i++){
      const z=-depth*i/count;
      concrete.add(0x939da3,(i+.5)*run,0,z-.12,run+.01,halfWidth*2,.24);
      lights.add(i%6===0?0xffcd52:0xd6e2e0,(i+1)*run-.04,0,z+.012,.075,halfWidth*2,.02);
    }
    concrete.add(0x394951,length/2,0,-depth-.1,length,halfWidth*2,.2);
    for(const side of [-1,1]){
      const y=side*halfWidth;
      concrete.add(0xb9c3c5,length/2,y,-1.8,length,.28,4.4);
      concrete.add(0x195865,length/2,y,1.05,length,.095,.1);
      for(let x=.1;x<length;x+=1.5)concrete.add(0x195865,x,y,.7,.08,.08,.7);
      lights.add(0xffedbf,length/2,y-side*.16,-.42,length,.045,.09);
    }
    concrete.add(0x142c36,length,0,-1.88,.25,4.4,4.6);
    lights.add(0x07101a,length-.14,0,-2.65,.03,3.7,2.7);
    lights.add(0x32dac2,length-.16,0,-1.22,.06,3.7,.12);
    concrete.build(flight);
    lights.build(flight,new T.BoxGeometry(),new T.MeshBasicMaterial());
  }
  const lift=local([mallLift.lon,mallLift.lat]);
  const cabin=new Batch();
  cabin.add(0x23536a,lift.x,lift.y,1.8,2.65,2.65,3.6);
  cabin.add(0xe0e9eb,lift.x,lift.y,3.65,3,3,.22);
  for(const side of [-1,1])cabin.add(0xb2c5ce,lift.x+side*.47,lift.y-1.34,1.22,.91,.08,2.44);
  cabin.build(group);
  const path=new Batch();
  const points=hospitalWalk.map(([lat,lon])=>local([lon,lat]));
  // The rendered carriageway extends beyond the mapped curb. Keep the stripe
  // on the visible sidewalk while preserving both surveyed endpoints.
  for(const p of points.slice(2,-1))p.y-=5.5;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],middle=a.clone().lerp(b,.5);
    const angle=Math.atan2(b.y-a.y,b.x-a.x);
    path.add(0x063e49,middle.x,middle.y,.16,a.distanceTo(b)+.45,1.55,.06,angle);
    path.add(0x29f0c4,middle.x,middle.y,.21,a.distanceTo(b)+.3,1.06,.06,angle);
    for(let d=3;d<a.distanceTo(b);d+=7){
      const p=a.clone().lerp(b,d/a.distanceTo(b));
      for(const side of [-1,1]){
        path.add(0xffffff,p.x-side*.2*Math.sin(angle),p.y+side*.2*Math.cos(angle),.26,.76,.17,.04,angle-side*.63);
      }
    }
  }
  const stripe=path.build(group,new T.BoxGeometry(),new T.MeshBasicMaterial());
  stripe.castShadow=false;
  stripe.visible=false;
  return stripe;
}
