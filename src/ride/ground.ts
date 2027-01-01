import * as T from 'three';
import {crossingMask} from './railPaint.ts';
import {courtLines} from './streetDetails.ts';
import {kind,type City,type Feature} from './geodata.ts';

// Bake the overhead streetscape once per patch, in world metres. The same
// canvas is sampled by the tower glass. All texture origins are map-aligned.
export const extent=840;
type Paint=string|CanvasPattern;
export function ground(features:Feature[],textures:City['textures'],origin:T.Vector2,details:number[][]){
  const c=document.createElement('canvas');
  c.width=c.height=2048;
  const ctx=c.getContext('2d',{alpha:false})!;
  ctx.scale(c.width/extent,-c.height/extent);
  ctx.translate(extent/2-origin.x,-extent/2-origin.y);
  const surface=(image:ImageBitmap|null,span:number,fallback:string):Paint=>{
    const pat=image&&ctx.createPattern(image,'repeat');
    if(!pat)return fallback;
    pat.setTransform(new DOMMatrix().scale(span/image!.width));
    return pat;
  };
  const cement=surface(textures.pavement,48,'#908477');
  const grass=surface(textures.grass,38,'#88794b');
  const asphalt=surface(textures.asphalt,44,'#636066');
  // A compact height field lets glass reflect neighboring buildings without
  // a cube map render per tower. Each texel holds height and a façade tint.
  const field=document.createElement('canvas');
  field.width=field.height=768;
  const heights=field.getContext('2d',{alpha:false})!;
  heights.scale(field.width/extent,-field.height/extent);
  heights.translate(extent/2-origin.x,-extent/2-origin.y);
  ctx.fillStyle=cement;
  ctx.fillRect(origin.x-extent/2,origin.y-extent/2,extent,extent);
  ctx.fillStyle='rgba(206,209,208,.58)';
  ctx.fillRect(origin.x-extent/2,origin.y-extent/2,extent,extent);
  ctx.lineJoin='round';
  ctx.lineCap='round';

  const groups=new Map<number,Feature[]>();
  const paths=new Map<Feature,Path2D>();
  for(const f of features){
    const path=new Path2D();
    for(const p of f.points)path.lineTo(p.x,p.y);
    if(![kind.street,kind.bridge,kind.rail,kind.canal].includes(f.kind))path.closePath();
    paths.set(f,path);
    if(!groups.has(f.kind))groups.set(f.kind,[]);
    groups.get(f.kind)!.push(f);
  }
  function line(f:Feature,paint:Paint,w:number,dash?:number[]){
    ctx.strokeStyle=paint;ctx.lineWidth=w;
    if(dash)ctx.setLineDash(dash);
    ctx.stroke(paths.get(f)!);
    if(dash)ctx.setLineDash([]);
  }
  function fill(f:Feature,paint:Paint){
    ctx.fillStyle=paint;
    ctx.fill(paths.get(f)!);
  }
  for(const f of groups.get(kind.field)??[]){
    fill(f,grass);fill(f,'#9998524d');
  }
  for(const f of groups.get(kind.canal)??[]){
    line(f,'#777650',f.size+5);line(f,'#476b72',f.size);
  }
  for(const f of groups.get(kind.building)??[]){
    line(f,['#d1d3c974','#e3dac683','#c3beac9f','#a3a69c75'][f.seed%4],9+f.seed%11);
  }
  for(const f of groups.get(kind.works)??[]){
    fill(f,asphalt);fill(f,'#d7b682af');line(f,'#847364',.6);
  }
  for(const f of groups.get(kind.green)??[]){
    fill(f,grass);fill(f,'#5380548a');
  }
  for(const f of groups.get(kind.pitch)??[]){
    fill(f,'#537a60');line(f,'#dcdcc1',.32);
  }
  courtLines(ctx,details,origin);
  for(const f of groups.get(kind.water)??[]){
    line(f,'#565e58',5);fill(f,'#4f777b');
  }
  for(const f of groups.get(kind.parking)??[]){
    fill(f,asphalt);line(f,'#a49c8c',.6);
    ctx.save();ctx.clip(paths.get(f)!);
    ctx.fillStyle='#dedcd389';
    for(let x=f.box.min.x;x<f.box.max.x;x+=2.65)
      for(let y=f.box.min.y;y<f.box.max.y;y+=12)ctx.fillRect(x,y,.2,5);
    ctx.restore();
  }
  const roads=groups.get(kind.street)??[];
  for(const f of roads){
    if(f.size>=5){line(f,'#c3bfb4',f.size+5.7);line(f,'#d7d5c9',f.size+3.6);}
    else if(f.size<3)line(f,'#dbd6caaf',f.size);
  }
  function roadways(ways:Feature[]){
    for(const f of ways){
      line(f,'#46434a',f.size+.55);
      line(f,asphalt,f.size);
      line(f,'#4d566259',f.size);
    }
    for(const f of ways){
      if(f.size<5.5)continue;
      line(f,'#2829393d',f.size-.4);
      const lanes=Math.max(2,Math.round(f.size/3.3));
      for(let i=1;i<f.points.length;i++){
        const a=f.points[i-1],b=f.points[i],len=a.distanceTo(b);
        if(len<4)continue;
        ctx.save();ctx.translate(a.x,a.y);ctx.rotate(Math.atan2(b.y-a.y,b.x-a.x));
        ctx.fillStyle='#e7e4d9cb';
        for(let j=1;j<lanes;j++){
          for(let x=1;x<len;x+=7)ctx.fillRect(x,(j/lanes-.5)*f.size,.1+Math.min(2.8,len-x),.27);
        }
        if(f.size>7){
          ctx.fillStyle='#ebcb7aaf';
          ctx.fillRect(0,-f.size/2+.32,len,.17);
          ctx.fillRect(0,f.size/2-.49,len,.17);
        }
        ctx.restore();
      }
    }
  }
  roadways(roads.filter(f=>f.size>=3));
  const tracks=groups.get(kind.rail)??[];
  for(const f of tracks){
    line(f,'#786f63',f.size);line(f,'#484340',2.2,[.28,.48]);
    line(f,'#c3b9aa',1.6);line(f,'#5a5047',1.15);
  }
  if(tracks.length){
    ctx.save();
    ctx.clip(crossingMask(origin));
    for(const f of tracks){
      line(f,'#c45e50',f.size+.65);
      line(f,'#655049',1.7);line(f,'#c45e50',1.31);
    }
    ctx.restore();
  }
  // Round caps would extend each stripe by half the crossing width,
  // filling the gaps. Keep the stripes visible over the painted pavement.
  ctx.save();
  ctx.lineCap='butt';
  for(const f of roads)if(f.size===2.5)line(f,'#fffdf2df',2.7,[.55,.65]);
  ctx.restore();
  const bridges=(groups.get(kind.bridge)??[]).filter(f=>f.size>=3);
  for(const f of bridges){
    ctx.save();ctx.translate(3,3);line(f,'#27223364',f.size+3);ctx.restore();
    line(f,'#e0dbcd',f.size+1.3);
  }
  roadways(bridges);
  // Soft contact occlusion under eaves, even on the shaded sides of streets.
  for(const f of groups.get(kind.building)??[]){
    line(f,'#191f3020',12);line(f,'#342c4020',7);line(f,'#261d3031',3);line(f,'#100a1b48',1);
  }
  const ordered=(groups.get(kind.building)??[]).slice().sort((a,b)=>a.size-b.size);
  for(const f of ordered){
    heights.fillStyle='rgb('+Math.round(f.size)+','+(f.seed%255)+',0)';
    heights.fill(paths.get(f)!);
  }
  const blocks=new T.CanvasTexture(field);
  blocks.generateMipmaps=false;
  blocks.minFilter=blocks.magFilter=T.NearestFilter;
  function shadow(x:number,y:number,r:number){
    ctx.fillStyle='#19212e32';ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);ctx.fill();
    ctx.fillStyle='#10172339';ctx.beginPath();ctx.arc(x,y,r*.58,0,2*Math.PI);ctx.fill();
  }
  const texture=new T.CanvasTexture(c);
  texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=4;
  const mesh=new T.Mesh(new T.PlaneGeometry(extent,extent),new T.MeshLambertMaterial({map:texture}));
  mesh.position.set(origin.x,origin.y,0);
  mesh.receiveShadow=true;
  return {mesh,texture,shadow,blocks};
}

// Keep nearby roads at their full texel density. The distant ground has
// one small map and no street furniture, lane markings or extra shadow pass.
export function distantGround(features:Feature[],origin:T.Vector2,drawRadius:number){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=drawRadius>1400?2048:1024;
  const ctx=canvas.getContext('2d',{alpha:false})!;
  const span=2*drawRadius;
  ctx.scale(canvas.width/span,-canvas.height/span);
  ctx.translate(drawRadius-origin.x,-drawRadius-origin.y);
  ctx.fillStyle='#c8bfb4';
  ctx.fillRect(origin.x-drawRadius,origin.y-drawRadius,span,span);
  const roads=new Path2D();
  for(const f of features){
    const linear=f.kind===kind.street||f.kind===kind.bridge||f.kind===kind.rail;
    if(linear&&f.size<4)continue;
    const paint=f.kind===kind.green?'#829660':f.kind===kind.water?'#67a1bc':
      f.kind===kind.parking?'#a8a29d':f.kind===kind.building?'#aaa6a4':null;
    if(!linear&&!paint)continue;
    const path=new Path2D();
    for(const point of f.points)path.lineTo(point.x,point.y);
    if(linear){
      if(f.size<7){roads.addPath(path);continue;}
      ctx.strokeStyle='#76797d';ctx.lineWidth=f.size;ctx.stroke(path);
    }else{
      ctx.fillStyle=paint!;ctx.fill(path);
      if(f.kind===kind.building){ctx.strokeStyle='#a7a29f';ctx.lineWidth=4;ctx.stroke(path);}
    }
  }
  ctx.strokeStyle='#83868b';ctx.lineWidth=5;ctx.stroke(roads);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  const mesh=new T.Mesh(new T.PlaneGeometry(span,span),new T.MeshBasicMaterial({map}));
  mesh.position.set(origin.x,origin.y,-.28);
  mesh.renderOrder=2;
  return mesh;
}
