import {Vector2} from 'three';
import {inside,kind,type Feature} from './geodata.ts';
import type {Batch} from './models.ts';

// Only index this patch. A crown over a road is plausible, a trunk in a
// traffic lane is not. Test the trunk against the surfaces actually drawn.
export function openGround(features:Feature[],origin:Vector2){
  const cells=new Map<number,Feature[]>();
  const cell=(v:number)=>Math.floor(v/32);
  const areas=[kind.building,kind.water,kind.pitch,kind.works];
  for(const f of features){
    const linear=f.kind===kind.rail||f.kind===kind.canal||f.kind===kind.bridge||
      (f.kind===kind.street&&f.size>=3);
    if(!linear&&!areas.includes(f.kind))continue;
    const pad=linear?f.size/2:0;
    const {min,max}=f.box;
    const left=cell(Math.max(min.x-pad,origin.x-335)),right=cell(Math.min(max.x+pad,origin.x+335));
    const bottom=cell(Math.max(min.y-pad,origin.y-335)),top=cell(Math.min(max.y+pad,origin.y+335));
    for(let j=bottom;j<=top;j++)for(let i=left;i<=right;i++){
      const key=i+j*1000;
      if(!cells.has(key))cells.set(key,[]);
      cells.get(key)!.push(f);
    }
  }
  const p=new Vector2();
  return (x:number,y:number)=>{
    p.set(x,y);
    for(const f of cells.get(cell(x)+cell(y)*1000)??[]){
      if(areas.includes(f.kind)){
        if(f.box.containsPoint(p)&&inside(f.points,x,y))return false;
        continue;
      }
      if(f.box.distanceToPoint(p)>f.size/2)continue;
      for(let i=1;i<f.points.length;i++){
        const a=f.points[i-1],b=f.points[i],dx=b.x-a.x,dy=b.y-a.y;
        const t=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy||1)));
        if((x-a.x-t*dx)**2+(y-a.y-t*dy)**2<(f.size/2)**2)return false;
      }
    }
    return true;
  };
}

// Codes, decimetres and orientation come from scripts/street_details.py.
// The front of a bench or shelter faces the path along the local +Y axis.
export const detail={shelter:1,stop:2,bench:3,tennis:4,basketball:5,soccer:6};
export function furniture(props:Batch,code:number,x:number,y:number,angle:number){
  const c=Math.cos(angle),s=Math.sin(angle);
  function part(color:number,u:number,v:number,z:number,w:number,d:number,h:number){
    props.add(color,x+u*c-v*s,y+u*s+v*c,z,w,d,h,angle);
  }
  const steel=0x394958;
  if(code!==detail.stop){
    for(const end of [-.68,.68])part(steel,end,0,.22,.09,.44,.44);
    part(0x956442,0,0,.47,1.85,.48,.09);
    part(0x875537,0,-.21,.76,1.85,.075,.32);
  }
  if(code===detail.bench)return;
  const post=code===detail.shelter?2:0;
  part(steel,post,0,1.42,.09,.09,2.84);
  part(0xffc535,post,0,2.52,.65,.11,.57);
  part(0x224576,post,.061,2.55,.42,.025,.19);
  if(code===detail.stop)return;
  for(const end of [-1.48,1.48])part(steel,end,-.48,1.28,.12,.12,2.56);
  part(0x6b8792,0,-.49,1.34,3,.08,1.9);
  part(0xd9dfdf,0,.08,2.62,3.6,1.7,.15);
  part(0x246581,0,.91,2.53,3.6,.09,.16);
}

// Align markings with each mapped court's long edge. Draw them into the
// existing ground texture so they also appear in the glass reflections.
export function courtLines(ctx:CanvasRenderingContext2D,rows:number[][],origin:Vector2){
  for(const [code,x,y,angle,length,width] of rows){
    if(code<detail.tennis||Math.hypot(x/10-origin.x,y/10-origin.y)>410)continue;
    const tennis=code===detail.tennis,soccer=code===detail.soccer;
    const a=Math.min(length/20-.45,tennis?11.89:soccer?52.5:14);
    const b=Math.min(width/20-.45,tennis?5.49:soccer?34:7.5);
    ctx.save();
    ctx.translate(x/10,y/10);ctx.rotate(angle/1000);
    ctx.fillStyle=tennis?'#ad6551':soccer?'#43774b':'#446e8a';
    ctx.fillRect(-a,-b,2*a,2*b);
    ctx.strokeStyle='#fff9dfeb';ctx.lineWidth=.27;
    ctx.strokeRect(-a,-b,2*a,2*b);
    ctx.beginPath();ctx.moveTo(0,-b);ctx.lineTo(0,b);ctx.stroke();
    if(tennis){
      ctx.strokeRect(-a,-b*.75,a*2,b*1.5);
      ctx.strokeRect(-a*.54,-b*.75,a*1.08,b*1.5);
      ctx.beginPath();ctx.moveTo(-a*.54,0);ctx.lineTo(a*.54,0);ctx.stroke();
    }else{
      ctx.beginPath();ctx.arc(0,0,b*.25,0,Math.PI*2);ctx.stroke();
      for(const side of [-1,1]){
        const half=b*(soccer ? .58 : .33);
        ctx.strokeRect(side*a,-half,-side*a*(soccer ? .31 : .41),2*half);
        if(soccer)ctx.strokeRect(side*a,-b*.27,-side*a*.105,b*.54);
        else{
          const start=side>0?Math.PI/2:-Math.PI/2;
          ctx.beginPath();ctx.arc(side*a*.88,0,b*.89,start,start+Math.PI);ctx.stroke();
        }
      }
    }
    ctx.restore();
  }
}
