import {exitCard,appendFacilityIcons,arrangeExitIcons,type ExitPin} from '../exitIcons.ts';
import {beilinsonLandmarks,exits,exitHint,googleExit} from '../exits.ts';
import {local} from './geometry.ts';
import * as T from 'three';
import {database} from './geodata.ts';

export type Place=['t'|'R'|'r'|'p',string,number,number,...number[]];
export const loadPlaces=(signal:AbortSignal)=>database<Place[]>('places',signal);

export function nearby(places:Place[],p:T.Vector3){
  const byName=new Map<string,{name:string;kind:string;x:number;y:number;distance:number}>();
  for(const row of places){
    const [kind,name,x,y]=row;
    if(kind==='t'||name==='אצטדיון בלומפילד'||name==='אצטדיון המושבה')continue;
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
  for(const {name,lat,lon} of beilinsonLandmarks){
    const {x,y}=local([lon,lat]);
    const distance=Math.hypot(x-p.x,y-p.y);
    if(distance<440)byName.set(name,{name,kind:'p',x,y,distance});
  }
  return [...byName.values()].sort((a,b)=>a.distance-b.distance);
}

export function labels(overlay:HTMLDivElement,onLocation:(name:string)=>void){
  const pins=exits.map(([station,ref,lat,lon])=>{
    const pin=overlay.appendChild(document.createElement('a'));
    pin.className=station===36322?'exit-pin direction-pin':'exit-pin';
    pin.href=googleExit(lat,lon);
    pin.target='_blank';
    pin.rel='noopener';
    pin.textContent=ref||'↗';
    appendFacilityIcons(pin,station,ref);
    const hint=exitHint(station,ref);
    pin.append(exitCard(station,ref));
    pin.setAttribute('aria-label',hint+' · פתיחה בגוגל מפות');
    pin.hidden=true;
    const point=local([lon,lat]);
    point.z=2;
    return {pin,point};
  });
  const offsets=new Map<string,T.Vector2>();
  let top=0,right=0,bottom=0;
  let drag:{id:number;name:string;grab:T.Vector2;position:T.Vector2}|undefined;
  // Labels share a small pool of DOM nodes. Keep adjustments attached to the
  // place even when another street takes its slot as the train moves.
  const tags=Array.from({length:6},()=>{
    const tag=overlay.appendChild(document.createElement('span'));
    tag.title='גרירה להזזה · לחיצה כפולה לאיפוס';
    const anchor=new T.Vector2();
    let width=0;
    function position(){
      const name=tag.textContent!;
      if(drag?.name===name)offsets.set(name,drag.position.clone().sub(anchor));
      const offset=offsets.get(name);
      let dx=0,dy=0;
      if(offset){
        dx=T.MathUtils.clamp(anchor.x+offset.x,width/2+8,right-width/2)-anchor.x;
        dy=T.MathUtils.clamp(anchor.y+offset.y,top,bottom)-anchor.y;
        if(drag?.name===name)offset.set(dx,dy);
      }
      tag.style.transform='translate('+(anchor.x+dx)+'px,'+(anchor.y+dy)+'px) translate(-50%,-100%)';
      tag.style.setProperty('--leader',Math.hypot(dx,8-dy)+'px');
      tag.style.setProperty('--bearing',Math.atan2(dx,8-dy)+'rad');
    }
    tag.onpointerdown=e=>{
      if(e.button!==0 || drag)return;
      const rect=tag.getBoundingClientRect();
      const position=new T.Vector2(rect.left+rect.width/2,rect.bottom);
      drag={id:e.pointerId,name:tag.textContent!,grab:new T.Vector2(e.clientX,e.clientY).sub(position),position};
      tag.setPointerCapture(e.pointerId);
    };
    tag.onpointermove=e=>{
      if(!drag || drag.id!==e.pointerId)return;
      drag.position.set(e.clientX,e.clientY).sub(drag.grab);
      tags.find(t=>t.tag.textContent===drag?.name && !t.tag.hidden)?.position();
    };
    tag.onlostpointercapture=()=>{drag=undefined;};
    tag.ondblclick=()=>{
      offsets.delete(tag.textContent!);
      position();
    };
    return {tag,position,show(name:string,x:number,y:number,w:number){
      if(tag.textContent!==name)tag.textContent=name;
      anchor.set(x,y);
      width=w;
      tag.hidden=false;
      position();
    }};
  });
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
    // Leave room for the camera toolbar and playback controls.
    const compact=w<=650||h<=550;
    top=compact?146:90;
    right=w-(compact?8:80);
    bottom=h-(h>550?185:122);
    const used:{x:number;y:number;width:number}[]=[{x:w/2,y:h/2,width:55}];
    const visiblePins:ExitPin[]=[];
    for(const {pin,point} of pins){
      pin.hidden=true;
      if(point.distanceToSquared(p)>220**2)continue;
      const v=point.clone().project(camera);
      const x=(1+v.x)*w/2,y=(1-v.y)*h/2;
      if(Math.abs(v.z)>1||x<16||x>right-14||y<top||y>bottom)continue;
      pin.hidden=false;
      pin.style.setProperty('--hint-shift',String(T.MathUtils.clamp(x,132,w-132)-x)+'px');
      pin.classList.toggle('hint-below',y<200);
      pin.style.transform='translate('+x+'px,'+y+'px) translate(-50%,-50%)';
      visiblePins.push({pin,x,y});
      used.push({x,y,width:68});
    }
    arrangeExitIcons(visiblePins);
    let count=0;
    for(const point of [...points.filter(a=>a.kind==='p'),...points.filter(a=>a.kind!=='p')]){
      if(point.name===street||point.distance<10)continue;
      const v=new T.Vector3(point.x,point.y,2).project(camera);
      const x=(v.x+1)*w/2,y=(1-v.y)*h/2;
      const width=point.name.length*7+26;
      if(Math.abs(v.z)>1||x<width/2+8||x>right-width/2||y<top||y>bottom)continue;
      if(used.some(a=>Math.abs(x-a.x)<(width+a.width)/2+12&&Math.abs(y-a.y)<53))continue;
      const label=tags[count++];
      label.tag.className=point.kind==='p'?'landmark':'road';
      label.show(point.name,x,y,width);
      used.push({x,y,width});
      if(count>=(w<660?3:6))break;
    }
    for(let i=count;i<tags.length;i++)tags[i].tag.hidden=true;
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
  return (at:(m:number)=>T.Vector3,m:number,end:number,camera:T.PerspectiveCamera,range:number,surface:boolean)=>{
    const w=overlay.clientWidth/2,h=overlay.clientHeight/2;
    const project=(s:number)=>{
      const v=at(s);v.z=3;v.project(camera);
      return new T.Vector2(w*(1+v.x),h*(1-v.y));
    };
    function segment(sign:number){
      let d='';
      const limit=Math.min(range*(sign>0?.42:.25),sign>0?end-m:m);
      const gap=surface?37:0;
      if(limit<=gap)return '';
      for(let i=0;i<=18;i++){
        const p=project(m+sign*(gap+(limit-gap)*i/18));
        d+=(i===0?'M':'L')+p.x.toFixed(1)+' '+p.y.toFixed(1);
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
