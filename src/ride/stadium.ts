import * as T from 'three';
import {lightMaterial} from './streetlights.ts';
import {Batch} from './models.ts';
import type {Atmosphere} from './atmosphere.ts';
import {lit,playingField} from './playingField.ts';

// East/north metres from the mapped pitch axes (OSM 294682301, 852310281).
// Heights and roof profiles are visual estimates.
const venues=[
  {x:6146.9,y:11552.3,angle:.278,bloom:false},
  {x:-3629.05,y:5740.8,angle:-.277,bloom:true}
];
export function inStadium(x:number,y:number){
  return venues.some(v=>{
    const dx=x-v.x,dy=y-v.y;
    if(Math.abs(dx)>140||Math.abs(dy)>140)return false;
    const u=Math.abs(dx*Math.cos(v.angle)+dy*Math.sin(v.angle));
    const w=Math.abs(dy*Math.cos(v.angle)-dx*Math.sin(v.angle));
    return v.bloom?(u/96)**3+(w/90)**3<1:u<79&&w<74;
  });
}

const V=T.Vector3,up=new V(0,0,1);
const ivory=0xfaf9f3,metal=0x87939d,glass=0x284051,stone=0xc2bfb6;
function beam(b:Batch,color:number,a:T.Vector3,c:T.Vector3,width:number,depth=width){
  const d=c.clone().sub(a),scale=new V(width,depth,d.length());
  const q=new T.Quaternion().setFromUnitVectors(up,d.normalize());
  b.items.push([color,new T.Matrix4().compose(a.clone().lerp(c,.5),q,scale)]);
}

// One mesh for all folded cladding, concrete treads and sloping soffits.
class Panels{
  positions:number[]=[];
  colors:number[]=[];
  quad(color:number,a:T.Vector3,b:T.Vector3,c:T.Vector3,d:T.Vector3){
    const tint=new T.Color(color);
    for(const p of [a,b,c,a,c,d]){
      this.positions.push(p.x,p.y,p.z);
      this.colors.push(tint.r,tint.g,tint.b);
    }
  }
  build(group:T.Group,state:Atmosphere){
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(this.positions,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(this.colors,3));
    geo.computeVertexNormals();
    const mesh=new T.Mesh(geo,lit(state,.145,{side:T.DoubleSide,vertexColors:true}));
    mesh.castShadow=mesh.receiveShadow=true;
    group.add(mesh);
  }
}

function level(p:T.Vector3,z:number){return new V(p.x,p.y,z);}

// Each bay interpolates between two sections. Leave continuous stairways
// and a cross aisle at the tunnel level. Only build individual chairs nearby.
function terrace(panels:Panels,b:Batch,seats:Batch,near:boolean,bloom:boolean,index:number,
  a:T.Vector3,c:T.Vector3,topA:T.Vector3,topC:T.Vector3){
  const rows=bloom?44:36;
  let left=a,right=c;
  panels.quad(stone,level(a,.28),level(c,.28),c,a);
  panels.quad(0x797b7a,level(a,.3),level(c,.3),level(topC,topC.z-1),level(topA,topA.z-1));
  const tunnel=index%2===0;
  const angle=Math.atan2(c.y-a.y,c.x-a.x)+(bloom||a.x>0?Math.PI:0);
  const at=(t:number)=>a.clone().lerp(topA,t);
  for(let row=1;row<=rows;row++){
    const l=at(row/rows),r=c.clone().lerp(topC,row/rows);
    const upper=row>19;
    const concrete=row===18||row===19;
    const tone=bloom?(upper?0xb8b7b4:0x555763):(upper?0x2979ac:0x1d6393);
    const treadL=level(l,left.z),treadR=level(r,right.z);
    const gap=(tunnel&&row>=13&&row<=17)?1.66:.68;
    const inset=Math.min(.4,gap/l.distanceTo(r));
    const p=left.clone().lerp(right,inset),q=right.clone().lerp(left,inset);
    const u=treadL.clone().lerp(treadR,inset),w=treadR.clone().lerp(treadL,inset);
    panels.quad(stone,left,p,u,treadL);
    panels.quad(stone,q,right,treadR,w);
    panels.quad(concrete?stone:tone,p,q,w,u);
    panels.quad(concrete?stone:0x797e80,treadL,treadR,r,l);
    if(near&&!concrete){
      const count=Math.floor(u.distanceTo(w)/.51);
      for(let i=0;i<count;i++){
        const center=u.clone().lerp(w,(i+.5)/count);
        const n=(Math.imul(i+row*211+index*1511,2654435761)>>>24);
        const color=bloom?(n<(upper?171:35)?0xd3d2ce:n<205?0x525363:0x888895):
          (n<40?0x639ec1:n<155?0x2473ad:0x1a5487);
        seats.add(color,center.x,center.y,center.z+.25,.455,.42,.52,angle);
      }
    }
    left=l;right=r;
  }
  if(tunnel){
    const p=at(15/rows);
    b.add(0x19222b,p.x,p.y,p.z+.5,3,3.3,2.2,angle);
    b.add(stone,p.x,p.y,p.z+1.65,3.6,3.65,.24,angle);
  }
  const railA=at(18/rows),railC=c.clone().lerp(topC,18/rows);
  beam(b,ivory,railA.addScaledVector(up,.66),railC.addScaledVector(up,.66),.095);
  for(let i=1;i<8;i++){
    const p=railA.clone().lerp(railC,i/8);
    b.add(metal,p.x,p.y,p.z-.43,.06,.06,.86);
  }
}

function scoreboard(b:Batch,lights:Batch,x:number,y:number,z:number){
  b.add(0x131e2c,x,y,z,12,.95,5.8);
  for(const s of [-1,1]){
    b.add(glass,x+s*4,y,z-4,.4,.4,4);
    lights.add(s<0?0x128fd8:0xb41f48,x+s*4.6,y,z,2,1,4.8);
    for(const d of [-1,1]){
      lights.add(ivory,x+s*1.85+d*.77,y,z,.29,1,2.8);
      lights.add(ivory,x+s*1.85,y,z+d*1.33,1.6,1,.26);
    }
    lights.add(ivory,x,y,z+s*.5,.32,1,.32);
  }
}

// Superellipses transition from tight pitch corners to the oval plaza.
// The upper rim climbs above the touchlines and dips behind the goals.
function bloomfield(panels:Panels,b:Batch,seats:Batch,lights:Batch,arches:Batch,near:boolean){
  const bays=40;
  function ring(i:number,w:number,h:number,n:number,z:number){
    const t=i*Math.PI*2/bays,x=Math.cos(t),y=Math.sin(t);
    const r=(Math.abs(x)**n+Math.abs(y)**n)**(-1/n);
    return new V(w*x*r,h*y*r,z);
  }
  function section(i:number){
    const a=ring(i,43,60.7,7,1.35);
    const top=ring(i,87,83,2.9,1.35);
    top.z+=a.distanceTo(top)*.57;
    const rim=ring(i,89,84.5,2.9,top.z+2.4);
    const fold=ring(i,i%2?96:93,i%2?90:88,2.9,i%2?top.z-1:top.z-4);
    const base=ring(i,93,87,2.9,10);
    return {a,top,rim,fold,base};
  }
  for(let i=0;i<bays;i++){
    const s=section(i),t=section(i+1);
    terrace(panels,b,seats,near,true,i,s.a,t.a,s.top,t.top);
    panels.quad(stone,s.top,t.top,t.rim,s.rim);
    panels.quad(i%2?0xfaf8ec:0xe9e8e3,s.rim,t.rim,t.fold,s.fold);
    panels.quad(i%2?0xe9e7e2:0xf6f4ee,s.fold,t.fold,t.base,s.base);
    beam(b,ivory,s.rim,t.rim,.26);
    beam(b,ivory,s.fold,t.fold,.12);
    const inset=(v:T.Vector3,z:number)=>level(v.clone().multiplyScalar(.935),z);
    const u=inset(s.base,7),v=inset(t.base,7);
    panels.quad(glass,u,v,level(v,10),level(u,10));
    panels.quad(0x555958,inset(s.base,.23),inset(t.base,.23),u,v);
    const gate=u.clone().lerp(v,.5);
    const yaw=Math.atan2(v.y-u.y,v.x-u.x);
    b.add(0x343d46,gate.x,gate.y,2.6,6,.6,4.8,yaw);
    b.add(ivory,gate.x,gate.y,5.2,7.5,5,.25,yaw);
    for(let k=-2;k<=2;k++){
      const col=u.clone().lerp(v,.5+k*1.1/u.distanceTo(v));
      b.add(metal,col.x,col.y,2.6,.15,.9,5,yaw);
    }
    panels.quad(0xb6b5ad,level(s.a,.27),level(s.base,.27),level(t.base,.27),level(t.a,.27));
    for(const h of [6,10]){
      const p=level(s.base,h),q=level(t.base,h);
      panels.quad(stone,inset(p,h),inset(q,h),q,p);
      panels.quad(ivory,p,q,level(q,h+1),level(p,h+1));
    }
    for(let j=0;j<3;j++){
      const p=s.base.clone().lerp(t.base,j/3);
      b.add(ivory,p.x,p.y,5,.52,.52,10);
      lights.add(0xffdfae,p.x*.94,p.y*.94,8.7,1.4,1.4,.32);
      b.add(0x27323b,p.x*.94,p.y*.94,2.45,2,2,4.5);
    }
  }

  // West press gallery and suspended canopy, open sky above the other stands.
  b.add(glass,-81,0,23,7,61,4.5);
  for(let j=-15;j<=15;j++)b.add(ivory,-77.4,j*2,23,.18,.1,4.45);
  b.add(ivory,-60,0,30.4,44,64,.52);
  for(let j=-8;j<=8;j++){
    b.add(0xd4d5d4,-60,j*4,30.72,44,.1,.14);
    if(j%2===0){
      beam(b,ivory,new V(-82,j*4,25),new V(-41,j*4,30),.34);
      for(let k=0;k<10;k++)beam(b,ivory,new V(-82+k*4,j*4,25+k*.5),new V(-78+k*4,j*4,30),.14);
    }
  }
  for(const s of [-1,1]){
    scoreboard(b,lights,0,s*81,16.7);
    // Triangular truss with a high chord and two splayed lower chords.
    const apex=(y:number)=>new V(s*49,y,18+28*(1-(y/76)**2));
    const foot=(y:number,d:number)=>new V(s*49+d*3.1,y,16+20*(1-(y/76)**2));
    for(let y=-76;y<76;y+=4){
      beam(arches,ivory,apex(y),apex(y+4),.46);
      for(const d of [-1,1]){
        beam(arches,ivory,foot(y,d),foot(y+4,d),.34);
        beam(arches,ivory,foot(y,d),apex(y+2),.23);
        beam(arches,ivory,apex(y+2),foot(y+4,d),.23);
      }
      beam(arches,ivory,foot(y,-1),foot(y,1),.22);
      beam(arches,ivory,foot(y,-1),foot(y+4,1),.18);
      if(Math.abs(y+2)<59){
        const p=foot(y+2,-s);
        b.add(glass,p.x,p.y,p.z-.45,.66,3.7,1.1);
        for(let j=-2;j<=2;j++)lights.add(0xe1faff,p.x-s*.37,p.y+j*.7,p.z-.42,.34,.56,.78);
      }
    }
  }
}

function moshava(panels:Panels,b:Batch,seats:Batch,lights:Batch,near:boolean){
  b.add(0x938f88,0,0,.15,160,147,.3);
  for(const s of [-1,1]){
    // Narrow windows in the low service wings behind each goal.
    b.add(0xb99d85,0,s*69,4.1,94,9,8);
    b.add(0xd0cebf,0,s*69,8.2,95,9.6,.4);
    for(let j=-14;j<=14;j++){
      b.add(glass,j*3,s*69,5.8,.8,9.25,2.4);
      lights.add(0xfbeccc,j*3,s*69,5.8,.47,9.29,1.96);
      b.add(0x8f7e70,j*3+1.4,s*73.55,4,.13,.21,8);
    }
    b.add(0x8e7b68,s*42,s*66,6,15,12,11.5);
    scoreboard(b,lights,s*42,s*66,13);
    for(let i=0;i<10;i++){
      const y=-65+13*i;
      terrace(panels,b,seats,near,false,i,new V(s*44,y,1.4),new V(s*44,y+13,1.4),
        new V(s*75,y,18.4),new V(s*75,y+13,18.4));
    }
    b.add(0x9b9081,s*76,0,9.2,2,132,18);
    b.add(glass,s*77,0,12,1,131,5);
    for(const d of [-1,1]){
      const p=new V(s*44,d*65,1.4),q=new V(s*75,d*65,18.4);
      panels.quad(0xb1a393,level(p,.3),level(q,.3),q,p);
      beam(b,ivory,p.clone().add(up),q.clone().add(up),.24);
      for(let j=0;j<=15;j++){
        const x=p.clone().lerp(q,j/15);
        b.add(metal,x.x,x.y,x.z+.45,.11,.11,1.1);
      }
    }
    // Barrel-vaulted metal roof, standing seams and cantilever truss ribs.
    const roof=(t:number,y:number)=>new V(s*(38+40*t),y,25.4+4.3*Math.sin(Math.PI*t)-6.5*t);
    for(let i=0;i<24;i++){
      const a=i/24,c=(i+1)/24;
      panels.quad(i%4?0x667c8c:0x607787,roof(a,-69),roof(a,69),roof(c,69),roof(c,-69));
      beam(b,0x95a4ac,roof(a,-69),roof(a,69),.12);
    }
    for(let j=-8;j<=8;j++){
      const y=j*8.5;
      b.add(metal,s*77.6,y,9.55,.58,.58,19.1);
      b.add(0x475560,s*38,y,24.9,.45,8.5,.97);
      b.add(glass,s*38,y,24.25,.78,5.3,1.3);
      for(let i=-3;i<=3;i++)lights.add(0xcaf4ff,s*37.5,y+i*.72,24.2,.42,.61,.98);
      const lower=(t:number)=>roof(t,y).sub(new V(0,0,1+2*Math.sin(t*Math.PI)));
      for(let i=0;i<10;i++){
        const a=i/10,c=(i+1)/10;
        beam(b,metal,roof(a,y),roof(c,y),.22);
        beam(b,metal,lower(a),lower(c),.23);
        beam(b,metal,lower(a),roof(a+.05,y),.15);
        beam(b,metal,roof(a+.05,y),lower(c),.15);
      }
      beam(b,metal,new V(s*77,y,10),lower(.68),.42);
    }
  }
}

// The three practice pitches use the local bearings and bounds of the
// adjacent mapped courts. Share the playing surface rather than copying it.
function practiceGrounds(group:T.Group,b:Batch,lights:Batch,glow:Batch,state:Atmosphere,map:T.Texture){
  const grass=lit(state,.59,{map});
  for(const [x,y,w,h,angle] of [[160.7,-25.5,69.7,115,.788],[115.6,64,33.6,60,-.01],[145.2,159,63.8,99,.516]]){
    const pitch=new T.Mesh(new T.PlaneGeometry(w,h),grass);
    pitch.receiveShadow=true;
    pitch.position.set(x,y,.22);pitch.rotation.z=angle;group.add(pitch);
    const point=(u:number,v:number,z:number)=>new V(u,v,z).applyAxisAngle(up,angle).add(pitch.position);
    for(const s of [-1,1]){
      const size=Math.min(1,h/100);
      for(const d of [-1,1]){
        const p=point(d*w*.51,s*h*.4,0);
        b.add(metal,p.x,p.y,8,.27,.27,16);
        lights.add(0xdaeeff,p.x,p.y,16,1,3,.9,angle);
        glow.add(0xc2f0ff,p.x,p.y,16,1,1,1);
        const post=point(d*3.66*size,s*h*.4375,0);
        b.add(ivory,post.x,post.y,1.43,.14,.14,2.44);
      }
      const crossbar=point(0,s*h*.4375,2.44);
      b.add(ivory,crossbar.x,crossbar.y,crossbar.z,7.4*size,.15,.15,angle);
      for(let i=0;i<=14;i++){
        const p=point(s*w*.5,h*(i/14-.5),0);
        b.add(metal,p.x,p.y,1.85,.11,.11,3.7);
      }
      beam(b,metal,point(s*w*.5,-h*.5,3.4),point(s*w*.5,h*.5,3.4),.09);
    }
  }
}

function floodlights(group:T.Group,parent:T.Group,b:Batch,lights:Batch,state:Atmosphere,bloom:boolean,map:T.Texture){
  const glow=new Batch(),pools=new Batch();
  for(const s of [-1,1]){
    for(let i=-8;i<=8;i++){
      const y=bloom?Math.round((i*6.6-2)/4)*4+2:i*8.5;
      glow.add(0x89dafa,s*(bloom?45.25:37.1),y,bloom?15.6+20*(1-(y/76)**2):24.2,1,1,1);
    }
    if(!bloom){
      for(let j=-3;j<=3;j++){
        pools.add(ivory,j*14,s*76,.36,21,14,1);
        b.add(0x383f49,j*14,s*73.6,1.95,5,.28,3.4);
        b.add(metal,j*14,s*74.5,3.9,6.2,2.6,.29);
        lights.add(0xffeace,j*14,s*74.9,3.71,4.8,.25,.15);
        for(let k=-2;k<=2;k++)b.add(metal,j*14+k,s*73.8,1.95,.09,.1,3.5);
      }
      for(let j=-4;j<=4;j++)pools.add(ivory,s*80,j*14,.34,15,23,1);
    }
  }
  if(bloom){
    for(let i=0;i<40;i++){
      const a=i*Math.PI/20,x=Math.cos(a),y=Math.sin(a);
      const r=(Math.abs(x)**2.9+Math.abs(y)**2.9)**(-1/2.9);
      pools.add(ivory,94*x*r,88*y*r,.34,21,17,1,a);
    }
  }else practiceGrounds(group,b,lights,glow,state,map);
  // The street-light shader takes world-space instance matrices.
  group.updateMatrix();
  for(const batch of [glow,pools]){
    for(const [,matrix] of batch.items)matrix.premultiply(group.matrix);
    const mat=lightMaterial(state,group.position,900,batch===glow?'LAMP':'POOL');
    const mesh=batch.build(parent,new T.PlaneGeometry(batch===glow?5:1,batch===glow?5:1),mat);
    mesh.castShadow=mesh.receiveShadow=false;
  }
}

export function stadium(parent:T.Group,origin:T.Vector2,state:Atmosphere){
  for(const v of venues){
    const distance=Math.hypot(origin.x-v.x,origin.y-v.y);
    if(distance>820)continue;
    const group=new T.Group();
    group.position.set(v.x,v.y,0);group.rotation.z=v.angle;parent.add(group);
    const panels=new Panels(),b=new Batch(),lights=new Batch(),seats=new Batch(),arches=new Batch();
    const map=playingField(group,b,lights,state);
    if(v.bloom)bloomfield(panels,b,seats,lights,arches,distance<350);
    else moshava(panels,b,seats,lights,distance<350);
    floodlights(group,parent,b,lights,state,v.bloom,map);
    panels.build(group,state);
    b.build(group,new T.BoxGeometry(),lit(state,.135));
    lights.build(group,new T.BoxGeometry(),lit(state,1.8)).castShadow=false;
    if(arches.items.length){
      const steel=new T.MeshLambertMaterial({emissive:0xff379d});
      const mesh=arches.build(group,new T.BoxGeometry(),steel);
      mesh.onBeforeRender=()=>{steel.emissiveIntensity=state.windowLight.value*1.6;};
    }
    if(seats.items.length){
      // Folded seat pan and backrest, looking down the rake.
      const chair=new T.BufferGeometry();
      chair.setAttribute('position',new T.Float32BufferAttribute([
        -.5,-.5,0,.5,-.5,0,-.5,.4,0,.5,.4,0,-.5,.5,.85,.5,.5,.85
      ],3));
      chair.setIndex([0,1,2,2,1,3,2,3,4,4,3,5]);
      chair.computeVertexNormals();
      seats.build(group,chair,lit(state,.46,{side:T.DoubleSide})).castShadow=false;
    }
  }
}
