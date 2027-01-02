import * as T from 'three';
import {beilinsonLandmarks,stationBuildings} from '../exits.ts';
import {local,railway} from './geometry.ts';
import {kind,type City} from './geodata.ts';
import type {CandidateRoute} from '../tracking.ts';

export const maxZoomOut=30000;
export const mapStart=600,mapFull=850;

export function networkGeometry(services:CandidateRoute[]){
  const bounds=new T.Box3();
  const lines=['1','3'].map(id=>{
    const {route}=services.find(s=>s.line===id)!;
    const rail=railway(route.track,route.stops);
    const points=[];
    const end=route.stops.at(-1)!.position.meters;
    for(let m=route.stops[0].position.meters;m<end+25;m+=25){
      const distance=Math.min(m,end);
      const p=rail.at(distance);
      bounds.expandByPoint(p);
      points.push({p,tunnel:rail.underground(distance)});
    }
    const stops=route.stops.map(({station,position},i)=>({
      line:id,name:station.nameHe,id:station.id,p:rail.at(position.meters),terminal:i===0||i===route.stops.length-1
    }));
    return {id,points,stops};
  });
  return {lines,center:bounds.getCenter(new T.Vector3()),size:bounds.getSize(new T.Vector3())};
}

export function networkFrame(w:number,h:number,radius:number,focus:T.Vector3,center:T.Vector3,size:T.Vector3){
  const compact=w<=760,short=h<=550;
  const top=short?112:compact?180:100,bottom=short?125:compact?245:205;
  const fit=Math.min(Math.max(100,w-(compact?86:250))/size.x,Math.max(70,h-top-bottom)/size.y);
  const focal=h/(2*Math.tan((w/h<.75?37:36)*Math.PI/180));
  const t=T.MathUtils.clamp(Math.log(radius/mapFull)/Math.log(maxZoomOut/mapFull),0,1);
  const scale=focal/radius*Math.pow(fit*maxZoomOut/focal,t);
  // Blend in screen space so the train stays visible even at the terminals.
  const blend=T.MathUtils.smoothstep(t,.35,1);
  const x=w/2-center.x*fit*blend-focus.x*(scale-fit*blend);
  const y=h/2+((top-bottom)/2+center.y*fit)*blend+focus.y*(scale-fit*blend);
  return {x,y,scale};
}

export function stationDestination(routes:CandidateRoute[],active:CandidateRoute|undefined,id:number){
  const serves=(r:CandidateRoute)=>r.route.stops.some(s=>s.station.id===id);
  const service=active&&serves(active)?active:
    routes.find(r=>r.directionId===active?.directionId&&serves(r))??routes.find(serves);
  const stop=service?.route.stops.find(s=>s.station.id===id);
  return service&&stop?{service,meters:stop.position.meters}:undefined;
}

type Hit={x:number;y:number;id:number;name:string;label?:{x:number;y:number;width:number}};
export function stationAt(hits:Hit[],x:number,y:number,tolerance=12){
  let best:Hit|undefined,distance=tolerance;
  for(const hit of hits){
    const d=Math.hypot(hit.x-x,hit.y-y);
    if(d<distance){best=hit;distance=d;}
  }
  return best??hits.find(({label})=>label&&Math.abs(label.x-x)<label.width/2&&Math.abs(label.y-y)<10);
}

export function networkMap(canvas:HTMLCanvasElement,services:CandidateRoute[],input:HTMLCanvasElement,
  select:(id:number)=>void,signal:AbortSignal){
  const hits:Hit[]=[];
  const tooltip=document.createElement('div');
  tooltip.className='network-tooltip';
  tooltip.setAttribute('role','tooltip');
  tooltip.hidden=true;
  canvas.after(tooltip);
  let pointer:{x:number;y:number}|undefined;
  let press:{x:number;y:number;id:number}|undefined;
  function hover(){
    const hit=pointer&&stationAt(hits,pointer.x,pointer.y);
    input.style.cursor=hit?'pointer':'';
    tooltip.hidden=!hit;
    if(!hit)return;
    if(tooltip.textContent!==hit.name)tooltip.textContent=hit.name;
    tooltip.style.left=T.MathUtils.clamp(hit.x,95,input.clientWidth-95)+'px';
    const below=hit.y<58 || (hit.label && hit.label.y<hit.y && hit.y+54<input.clientHeight);
    tooltip.style.top=(below?hit.y+54:hit.y-16)+'px';
    tooltip.style.setProperty('--dx',(hit.x-parseFloat(tooltip.style.left))+'px');
    tooltip.classList.toggle('below',!!below);
  }
  function clear(){
    pointer=press=undefined;
    hover();
  }
  input.addEventListener('pointerleave',clear,{signal});
  input.addEventListener('pointercancel',clear,{signal});
  input.addEventListener('pointermove',e=>{
    if(!hits.length)return;
    pointer={x:e.offsetX,y:e.offsetY};
    if(press&&Math.hypot(press.x-pointer.x,press.y-pointer.y)>7)press=undefined;
    hover();
  },{signal});
  input.addEventListener('pointerdown',e=>{
    const hit=e.isPrimary&&e.button===0&&stationAt(hits,e.offsetX,e.offsetY,e.pointerType==='touch'?19:12);
    press=hit?{x:e.offsetX,y:e.offsetY,id:hit.id}:undefined;
  },{signal});
  input.addEventListener('pointerup',e=>{
    const start=press;
    press=undefined;
    if(!start||!e.isPrimary||Math.hypot(e.offsetX-start.x,e.offsetY-start.y)>7)return;
    clear();
    select(start.id);
  },{signal});
  signal.addEventListener('abort',()=>{clear();tooltip.remove();},{once:true});
  const {lines,center,size}=networkGeometry(services);
  const base=document.createElement('canvas');
  const ctx=base.getContext('2d')!,out=canvas.getContext('2d')!;
  let layers:Map<number,Path2D>|undefined;
  let cache='';
  function geography(data:City){
    const paths=new Map<number,Path2D>();
    for(const k of [kind.green,kind.water,kind.canal,kind.street,kind.rail])paths.set(k,new Path2D());
    for(const f of data.features){
      const path=paths.get(f.kind);
      if(!path||!f.points.length)continue;
      const pts=f.points;
      // corridor.py closes the sea with two artificial vertices offshore.
      // Replace that closure so its edge stays beyond even a wide screen.
      const coast=f.kind===kind.water && f.radius>8000;
      const edge=coast?pts.slice(0,-2):pts;
      path.moveTo(edge[0].x,-edge[0].y);
      for(const v of edge)path.lineTo(v.x,-v.y);
      if(coast){
        const last=edge.at(-1)!;
        const north=-Math.sign(edge[0].y)*100000;
        path.lineTo(last.x,-north);
        path.lineTo(-100000,-north);
        path.lineTo(-100000,north);
        path.lineTo(edge[0].x,north);
        path.closePath();
      }
    }
    return paths;
  }
  function draw(data:City,radius:number,focus:T.Vector3,train:T.Vector3,angle:number,night:boolean){
    const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(devicePixelRatio,2);
    const {x,y,scale}=networkFrame(w,h,radius,focus,center,size);
    const key=[w,h,dpr,scale.toFixed(7),x.toFixed(1),y.toFixed(1),night].join('/');
    if(cache!==key){
      cache=key;
      hits.length=0;
      if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
        base.width=canvas.width=Math.round(w*dpr);
        base.height=canvas.height=Math.round(h*dpr);
      }
      layers??=geography(data);
      ctx.setTransform(dpr,0,0,dpr,0,0);
      ctx.fillStyle=night?'#101e30':'#23374a';
      ctx.fillRect(0,0,w,h);
      ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
      for(const [k,path] of layers){
        if(k===kind.green||k===kind.water){
          ctx.fillStyle=k===kind.green?'#254e48':'#0d546f';ctx.fill(path);
        }else{
          ctx.strokeStyle=k===kind.canal?'#147396':k===kind.street?'#ffffff24':'#94a5af66';
          ctx.lineWidth=Math.max(.7/scale,9);ctx.stroke(path);
        }
      }
      ctx.restore();
      if(scale<.075){
        ctx.save();
        ctx.font='bold 14px Arial';ctx.textAlign='center';ctx.fillStyle='#c1d6e6';
        for(const [name,east,north] of [
          ['בת ים',-3400,1700],['תל אביב–יפו',-1350,5820],['רמת גן',1450,8150],
          ['בני ברק',3600,8900],['פתח תקווה',7300,8550],['הים התיכון',-8600,6700]
        ] as const){
          if(w<650 && name==='בני ברק')continue;
          ctx.fillText(name,x+east*scale,y-north*scale);
        }
        ctx.restore();
      }
      ctx.lineJoin='round';ctx.lineCap='round';
      for(const {id,points} of lines){
        const path=new Path2D(),tunnels=new Path2D();
        let under=false;
        for(const {p,tunnel} of points){
          const a=x+p.x*scale,b=y-p.y*scale;
          path.lineTo(a,b);
          if(tunnel&&under)tunnels.lineTo(a,b);else tunnels.moveTo(a,b);
          under=tunnel;
        }
        ctx.strokeStyle=id==='1'?'#ff405f':'#ffbb47';
        ctx.lineWidth=id==='1'?9:4;
        ctx.shadowColor=ctx.strokeStyle;ctx.shadowBlur=7;ctx.stroke(path);ctx.shadowBlur=0;
        ctx.setLineDash([4,6]);ctx.strokeStyle='#192d41';ctx.lineWidth=2;ctx.stroke(tunnels);ctx.setLineDash([]);
      }
      const stops=lines.flatMap(l=>l.stops).sort((a,b)=>Number(b.terminal)-Number(a.terminal));
      const used=new Set<number>(),labels:{x:number;y:number;width:number}[]=[];
      ctx.font='bold 13px Arial';ctx.textBaseline='middle';ctx.textAlign='center';
      for(const stop of stops){
        if(used.has(stop.id))continue;
        used.add(stop.id);
        const a=x+stop.p.x*scale,b=y-stop.p.y*scale;
        if(a<0||b<0||a>w||b>h)continue;
        const hit:Hit={x:a,y:b,id:stop.id,name:stop.name};
        hits.push(hit);
        ctx.beginPath();ctx.arc(a,b,stop.terminal?5:3,0,Math.PI*2);
        ctx.fillStyle='white';ctx.fill();ctx.strokeStyle='#112235';ctx.lineWidth=1.5;ctx.stroke();
        if(!stop.terminal&&scale<.045)continue;
        const badge=stop.terminal?34:0;
        const width=ctx.measureText(stop.name).width+badge;
        // Keep Elifelet's badge clear of the shared track heading northeast.
        const anchor=stop.terminal&&stop.line==='3'&&stop.p.y<center.y?a-width/2+8:a;
        const tx=T.MathUtils.clamp(anchor,width/2+6,w-width/2-6);
        let ty=b+(stop.p.y>center.y?-20:20);
        const overlaps=()=>labels.some(l=>Math.abs(l.x-tx)<(l.width+width)/2+10&&Math.abs(l.y-ty)<22);
        if(overlaps()){
          if(!stop.terminal)continue;
          ty=b-(ty-b);
        }
        hit.label={x:tx,y:ty,width};
        labels.push(hit.label);
        if(badge){
          const left=tx-width/2;
          ctx.fillStyle=stop.line==='1'?'#ff405f':'#ffbb47';
          ctx.beginPath();ctx.roundRect(left,ty-9,28,18,5);ctx.fill();
          ctx.fillStyle=stop.line==='1'?'white':'#172635';
          ctx.fillText('R'+stop.line,left+14,ty);
        }
        ctx.fillStyle='white';ctx.strokeStyle='#122538';ctx.lineWidth=5;
        ctx.strokeText(stop.name,tx+badge/2,ty);ctx.fillText(stop.name,tx+badge/2,ty);
      }
      if(scale>.26){
        for(const {outline,color} of stationBuildings){
          ctx.beginPath();
          for(const [lat,lon] of outline){
            const point=local([lon,lat]);
            ctx.lineTo(x+point.x*scale,y-point.y*scale);
          }
          ctx.closePath();
          ctx.fillStyle=color;
          ctx.fill();
          ctx.strokeStyle='#c9ebff';
          ctx.lineWidth=1.5;
          ctx.stroke();
        }
        for(const {name,lat,lon} of beilinsonLandmarks.slice(1)){
          const point=local([lon,lat]);
          const tx=x+point.x*scale,ty=y-point.y*scale;
          if(labels.some(l=>Math.abs(l.y-ty)<22&&Math.abs(l.x-tx)<l.width/2+65))continue;
          ctx.strokeStyle='#122538';
          ctx.lineWidth=4;
          ctx.strokeText(name,tx,ty);
          ctx.fillStyle='white';
          ctx.fillText(name,tx,ty);
        }
      }
      if(pointer)hover();
    }
    out.setTransform(1,0,0,1,0,0);out.drawImage(base,0,0);
    out.setTransform(dpr,0,0,dpr,0,0);
    out.translate(x+train.x*scale,y-train.y*scale);out.rotate(-angle);
    out.fillStyle='#0b2538';out.strokeStyle='white';out.lineWidth=2;
    out.beginPath();out.arc(0,0,12,0,Math.PI*2);out.fill();out.stroke();
    out.beginPath();out.moveTo(0,-9);out.lineTo(7,7);out.lineTo(0,4);out.lineTo(-7,7);out.closePath();
    out.fillStyle='#65f6dc';out.fill();
  };
  return {draw,hide(){hits.length=0;cache='';clear();}};
}
