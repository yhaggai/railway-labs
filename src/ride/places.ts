import * as T from 'three';
import {database} from './geodata.ts';

export type Place=['t'|'R'|'r'|'p',string,number,number,...number[]];
export const loadPlaces=(signal:AbortSignal)=>database<Place[]>('places',signal);

export function nearby(places:Place[],p:T.Vector3){
  const byName=new Map<string,{name:string;kind:string;x:number;y:number;distance:number}>();
  for(const row of places){
    const [kind,name,x,y]=row;
    if(kind==='t')continue;
    const save=(a:number,b:number)=>{
      const distance=Math.hypot(a-p.x,b-p.y);
      if(distance<230&&distance<(byName.get(name)?.distance??Infinity))byName.set(name,{name,kind,x:a,y:b,distance});
    };
    if(kind==='p'){save(x,y);continue;}
    for(let i=4;i<row.length;i+=2){
      const a=Number(row[i-2]),b=Number(row[i-1]),dx=Number(row[i])-a,dy=Number(row[i+1])-b;
      const t=T.MathUtils.clamp(((p.x-a)*dx+(p.y-b)*dy)/(dx*dx+dy*dy||1),0,1);
      save(a+dx*t,b+dy*t);
    }
  }
  return [...byName.values()].sort((a,b)=>a.distance-b.distance);
}

export function labels(overlay:HTMLDivElement,onLocation:(name:string)=>void){
  const tags=Array.from({length:6},()=>overlay.appendChild(document.createElement('span')));
  let lastPoint=new T.Vector3(Infinity,0,0),points:ReturnType<typeof nearby>=[],street='';
  return (places:Place[],p:T.Vector3,camera:T.Camera)=>{
    if(!places.length)return;
    if(lastPoint.distanceTo(p)>3){
      lastPoint.copy(p);
      points=nearby(places,p);
      const roads=points.filter(r=>r.kind!=='p'&&r.distance<53);
      const prior=roads.find(r=>r.name===street);
      const closest=roads[0];
      street=prior&&closest&&prior.distance<closest.distance+8?prior.name:closest?.name??'';
      onLocation(street||points[0]?.name||'');
    }
    const w=overlay.clientWidth,h=overlay.clientHeight;
    const used:{x:number;y:number;width:number}[]=[{x:w/2,y:h/2,width:55}];
    let count=0;
    for(const point of [...points.filter(a=>a.kind==='p'),...points.filter(a=>a.kind!=='p')]){
      if(point.name===street||point.distance<10)continue;
      const v=new T.Vector3(point.x,point.y,2).project(camera);
      const x=(v.x+1)*w/2,y=(1-v.y)*h/2;
      const width=point.name.length*7+26;
      if(Math.abs(v.z)>1||x<width/2+8||x>w-width/2-8||y<(w<=700&&h>550?200:90)||y>h-205)continue;
      if(used.some(a=>Math.abs(x-a.x)<(width+a.width)/2+12&&Math.abs(y-a.y)<53))continue;
      const tag=tags[count++];
      if(tag.textContent!==point.name)tag.textContent=point.name;
      tag.className=point.kind==='p'?'landmark':'road';
      tag.hidden=false;tag.style.transform='translate('+x+'px,'+y+'px) translate(-50%,-100%)';
      used.push({x,y,width});
      if(count>=(w<660?3:6))break;
    }
    for(let i=count;i<tags.length;i++)tags[i].hidden=true;
  };
}

// A short projected route stays visible even where the tunnel crosses under buildings.
export function routeOverlay(overlay:HTMLDivElement){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  const paths=['outline','past','ahead','pointer'].map(name=>{
    const path=document.createElementNS(svg.namespaceURI,'path');
    path.setAttribute('class',name);svg.appendChild(path);return path;
  });
  overlay.prepend(svg);
  return (at:(m:number)=>T.Vector3,m:number,end:number,camera:T.PerspectiveCamera,range:number)=>{
    const w=overlay.clientWidth/2,h=overlay.clientHeight/2;
    const project=(s:number)=>{
      const v=at(s);v.z=3;v.project(camera);
      return new T.Vector2(w*(1+v.x),h*(1-v.y));
    };
    function segment(sign:number){
      let d='M'+w+' '+h;
      const limit=Math.min(range*(sign>0?.42:.25),sign>0?end-m:m);
      for(let i=1;i<=18;i++){
        const p=project(m+sign*limit*i/18);
        d+='L'+p.x.toFixed(1)+' '+p.y.toFixed(1);
      }
      return d;
    }
    const past=segment(-1),ahead=segment(1);
    paths[0].setAttribute('d',past+ahead);
    paths[1].setAttribute('d',past);
    paths[2].setAttribute('d',ahead);
    const v=project(m+2).sub(project(m-2));
    paths[3].setAttribute('d','M11 0L-5 -7L-2 0L-5 7Z');
    paths[3].setAttribute('transform','translate('+w+' '+h+') rotate('+(v.angle()*180/Math.PI)+') translate(17 0)');
  };
}
