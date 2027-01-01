import type * as T from 'three';
import {inside,kind,type Feature} from './geodata.ts';

const limit=Math.PI/2-.035;
const shoulder=.8; // metres of gradual lift before grazing a corner

export function clearPitch(buildings:Feature[],target:T.Vector3,offset:T.Vector3){
  const reach=Math.hypot(offset.x,offset.y);
  const base=Math.min(limit,Math.atan2(offset.z,reach));
  if(reach<1e-7 || base===limit)return base;
  const orbit=Math.hypot(reach,offset.z);
  const dx=offset.x/reach,dy=offset.y/reach;
  let pitch=base;
  for(const {kind:type,points,size,center,radius} of buildings){
    if(type!==kind.building || points.length<3)continue;
    const x=center.x-target.x,y=center.y-target.y;
    const along=x*dx+y*dy;
    if(Math.abs(dx*y-dy*x)>radius+shoulder || along+radius<0 || along-radius>reach)continue;
    const height=size+2.5-target.z;
    if(height<=0)continue;
    // A tunnel can run directly under a building. No pitch can clear
    // the enclosing roof, so only test buildings outside the target.
    if(Math.abs(along)<=radius && inside(points,target.x,target.y))continue;

    // Raising the lens also pulls it towards the target. For a tall wall
    // the orbit can clear the facade before the ray clears the roof.
    function lift(distance:number,weight:number){
      if(distance<0 || distance>reach)return;
      const roof=Math.atan2(height,distance);
      const wall=Math.acos(Math.max(0,distance-.25)/orbit);
      pitch=Math.max(pitch,base+weight*(Math.min(roof,wall,limit)-base));
    }
    let a=points[points.length-1];
    let left=dx*(a.y-target.y)-dy*(a.x-target.x);
    let start=dx*(a.x-target.x)+dy*(a.y-target.y);
    for(const b of points){
      const right=dx*(b.y-target.y)-dy*(b.x-target.x);
      const end=dx*(b.x-target.x)+dy*(b.y-target.y);
      if(left*right<0)lift(start+(end-start)*left/(left-right),1);
      // Include tangent vertices and edges parallel to the sightline.
      const u=1-Math.abs(right)/shoulder;
      if(u>0)lift(end,u*u*(3-2*u));
      left=right;
      start=end;
    }
  }
  return pitch;
}
