import * as T from 'three';
import {Batch} from './models.ts';
import type {Place} from './places.ts';

type Feature={kind:number;size:number;points:T.Vector2[];center:T.Vector2;radius:number};
export async function database<T>(name:string,signal:AbortSignal):Promise<T>{
  const res=await fetch('/ride/'+name+'.gz',{signal});
  if(!res.ok||!res.body)throw Error('City layer unavailable');
  const file=await res.blob();
  // Some hosts send Content-Encoding: gzip and the browser decodes first.
  const compressed=new Uint8Array(await file.slice(0,1).arrayBuffer())[0]===31;
  return new Response(compressed?
    file.stream().pipeThrough(new DecompressionStream('gzip')):file.stream()).json();
}
export async function loadCity(signal:AbortSignal){
  const data=await database<number[][]>('corridor',signal);
  return data.map(row=>{
    const points:T.Vector2[]=[];
    for(let i=2;i<row.length;i+=2)points.push(new T.Vector2(row[i]/10,row[i+1]/10));
    const bounds=new T.Box2().setFromPoints(points);
    return {kind:row[0],size:row[1]/10,points,center:bounds.getCenter(new T.Vector2()),radius:bounds.getSize(new T.Vector2()).length()/2};
  });
}

// Repeating façade bays with recessed windows, sun shades and balcony rails.
function facade(tower:boolean){
  const c=document.createElement('canvas');c.width=c.height=256;
  const ctx=c.getContext('2d')!;
  const fill=(color:string,x:number,y:number,w:number,h:number)=>{
    ctx.fillStyle=color;ctx.fillRect(x,y,w,h);
  };
  fill(tower?'#94b7c6':'#fff8e9',0,0,256,256);
  for(let i=0;i<16;i++){
    const x=i%4*64,y=Math.floor(i/4)*64;
    if(tower){
      fill(['#51809a','#82acbe','#638ca3'][i%3],x+2,y+2,60,56);
      fill('#c1d6da',x+32,y,2,58);
      fill('#3c657e',x,y+56,64,6);
    }else{
      fill('#d6cfbd',x,y+55,64,8);
      fill('#b3aa9a',x+10,y+15,46,31);
      fill(['#526876','#89a2a9','#374f62','#7b969e','#b0c3c3'][i%5],x+11,y+18,41,26);
      fill('#faf6e8',x+30,y+16,2,29);
      fill('#fffef6',x+6,y+44,52,4);
      if(i%3===0)fill('#fdf9ee',x+10,y+15,45,15);
      fill('#626f7666',x+6,y+38,52,2);
    }
  }
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
  map.wrapS=map.wrapT=T.RepeatWrapping;
  return new T.MeshLambertMaterial({map,vertexColors:true,side:T.DoubleSide});
}

function surfaces(){
  const verts:number[]=[],uv:number[]=[],colors:number[]=[];
  return {
    point(p:T.Vector2,z:number,u:number,v:number,col:T.Color){
      verts.push(p.x,p.y,z);uv.push(u,v);colors.push(col.r,col.g,col.b);
    },
    draw(group:T.Group,mat:T.Material){
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));
      geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
      geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      geo.computeVertexNormals();
      const mesh=new T.Mesh(geo,mat);
      mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);
    }
  };
}

export function streets(group:T.Group,features:Feature[],places:Place[],focus:T.Vector3){
  const center=new T.Vector2(focus.x,focus.y);
  const walls=[surfaces(),surfaces()],flat=surfaces();
  const props=new Batch(),trees=new Batch(),equipment=new Batch();
  props.add(0xded5c5,focus.x,focus.y,-.19,1300,1300,.34);
  for(const [kind,,x,y] of places){
    if(kind!=='t'||Math.hypot(x-focus.x,y-focus.y)>235)continue;
    const h=4+Math.abs((x*3+y)%5);
    props.add(0x685341,x,y,h*.29,.32,.32,h*.58);
    trees.add([0x4e8459,0x70a25d,0x527d42,0x90aa60][Math.abs(x+y)%4],x,y,h*.74,h*.4,h*.4,h*.46);
  }
  for(const f of features){
    const {points,kind,size,center:p}=f;
    if(p.distanceTo(center)>280+f.radius)continue;
    const seed=Math.abs(Math.floor(p.x*13+p.y*97));
    if(kind===2){
      for(let i=1;i<points.length;i++){
        const a=points[i-1],b=points[i],l=a.distanceTo(b);
        const mid=a.clone().lerp(b,.5);
        if(!l||mid.distanceTo(center)>280+l/2)continue;
        const ang=Math.atan2(b.y-a.y,b.x-a.x);
        props.add(size<3?0xe0dace:0x69737a,mid.x,mid.y,size<3?-.02:.01,l+1,size,.07,ang);
        if(size>=6){
          // Light paving on either side of the carriageway. Trees are decorative.
          props.add(0xede7db,mid.x,mid.y,-.012,l+.5,size+5,.05,ang);
          if(l>18&&mid.distanceTo(center)<235){
            for(let j=9;j<l-7;j+=16){
              const verge=a.clone().lerp(b,j/l);
              const side=(seed%2?1:-1)*(size/2+1.8);
              const x=verge.x-side*Math.sin(ang),y=verge.y+side*Math.cos(ang);
              const h=4+(seed+j)%4;
              props.add(0x624b35,x,y,h*.32,.35,.35,h*.64);
              trees.add([0x598349,0x689553,0x839e5a][(seed+j)%3],x,y,h*.82,h*.44,h*.44,h*.48);
            }
          }
          for(let j=3;j<l;j+=8){
            const pos=a.clone().lerp(b,j/l);
            props.add(0xe0dcba,pos.x,pos.y,.055,3,.1,.02,ang);
          }
          if(l>13){
            const x=mid.x-2*Math.sin(ang),y=mid.y+2*Math.cos(ang);
            props.add([0xe9eeec,0x355270,0xc95742,0x7e98a6][(seed+i)%4],x,y,.55,4,1.8,.86,ang);
            props.add(0x344b58,x,y,1.14,2.3,1.68,.48,ang);
          }
        }
      }
      continue;
    }
    const h=kind===3?.02:size||((seed%6)+2)*3.1;
    const tone=new T.Color([0xfff5e8,0xe6e1d6,0xf5ddbc,0xfffefa,0xe2ebeb][seed%5]);
    const roof=kind===3?new T.Color(0x8daf77):tone.clone().multiplyScalar(.82);
    for(const tri of T.ShapeUtils.triangulateShape(points.slice(),[])){
      for(const i of tri)flat.point(points[i],h,0,0,roof);
    }
    if(kind===3){
      for(let i=0;i<points.length;i+=2)trees.add(0x477d53,points[i].x,points[i].y,3,3.3,3.3,3.5);
      continue;
    }
    const tower=h>36,wall=walls[Number(tower)];
    for(let i=0;i<points.length;i++){
      const a=points[i],b=points[(i+1)%points.length];
      const u=Math.max(1,Math.round(a.distanceTo(b)/3.3))/4,v=Math.max(1,Math.round(h/3.2))/4;
      for(const j of [0,1,2,2,1,3])wall.point(j%2?b:a,j>1?h:0,j%2?u:0,j>1?v:0,tone);
    }
    if(f.radius>6){
      equipment.add(0xc5c4ba,p.x,p.y,h+.65,3,3,1.3);
      equipment.add(0xf8f5e9,p.x+2,p.y,h+.65,1.1,1.8,1.3);
      equipment.add(0x436774,p.x-3,p.y,h+.4,2,1.7,.4);
    }
  }
  walls.forEach((wall,i)=>wall.draw(group,facade(!!i)));
  flat.draw(group,new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}));
  equipment.build(group);
  props.build(group);trees.build(group,new T.IcosahedronGeometry(1,1));
}
