import * as T from 'three';
import {exits,exitHint,exitFacilities} from '../exits.ts';
import {stairs} from './beilinson.ts';
import {local} from './geometry.ts';
import {Batch} from './models.ts';
import {ways} from './railStationWays.ts';

// Focus and viewing offsets in local east/north metres.
// Approximate bearing of each pavilion, in degrees from local north.
// The OSM node fixes the mouth of the stairs, not the centre of the roof.
const bearings:Record<number,number[]>={
  20701:[25],20703:[-41,-53,-40],20705:[61,-42,-65],20707:[-37,143,143,-90],
  20709:[-31,194,110],20711:[38,0],20713:[90,-90,90],20715:[-55,125,125],
  20717:[105,-75],20719:[85,-95],20724:[-12,168]
};
export const entrances=exits.map(([station,ref,lat,lon])=>{
  const passage=station===36322?stairs.find(s=>s.ref===ref):undefined;
  const angle=passage?passage.angle:bearings[station][ref?ref.charCodeAt(0)-65:0]*Math.PI/180;
  const key=station===20711&&ref==='B'?'arlo' as const:`exit-${station}${ref}` as const;
  const origin=local([lon,lat]);
  // Keep the model clear of the adjacent facade without moving the map pin.
  if(station===20709&&ref==='C')origin.y+=2;
  const centre=new T.Vector3(0,passage?0:3,2.6).applyAxisAngle(new T.Vector3(0,0,1),angle).add(origin);
  const eye=(passage?new T.Vector3(-14,-6,14):new T.Vector3(3,-15,5)).applyAxisAngle(new T.Vector3(0,0,1),angle);
  if(passage){
    centre.z=.25;
    if(ref==='צפון')eye.multiplyScalar(1.65);
  }
  const title=exitHint(station,ref).split('\n')[0];
  return {key,station,ref,angle,centre,view:{title,at:centre.toArray(),eye:eye.toArray()}};
});
type Site={venue?:string;title:string;at:number[];eye:number[]};
const mainStations={
  savidor:{title:'תל אביב סבידור מרכז',at:[-210,9296,5],eye:[-75,-132,83]},
  shalom:{title:'תל אביב השלום',at:[-648,8100,4],eye:[-57,-92,57]},
  arye:{title:'פתח תקווה קריית אריה',at:[5935,11781,4],eye:[-48,-75,42]},
  stadium:{venue:'פתח תקווה · המושבה',title:'אצטדיון שלמה ביטוח',at:[6147,11552,5],eye:[74,-112,111]},
  bloomfield:{venue:'תל אביב–יפו',title:'אצטדיון בלומפילד',at:[-3629,5741,8],eye:[-103,-110,104]},
  segula:{title:'פתח תקווה סגולה',at:[9550,12411,3],eye:[-46,-68,32]}
};
export type StationView=keyof typeof mainStations | typeof entrances[number]['key'];
export const stationViews:Record<StationView,Site>={
  ...mainStations,...Object.fromEntries(entrances.map(e=>[e.key,e.view]))
} as Record<StationView,Site>;
const ivory=0xf6f4e9,blue=0x15427c,glass=0x275067,steel=0x69747a;
const up=new T.Vector3(0,0,1);
function sign(group:T.Group,title:string,sub:string,x:number,y:number,z:number,w:number,a:number){
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=224;
  const c=canvas.getContext('2d')!;
  c.fillStyle='#083364';c.fillRect(0,0,1024,224);
  c.fillStyle='#e44642';c.fillRect(0,210,1024,14);
  c.fillStyle='white';c.textAlign='center';c.font='bold 92px Arial';
  c.fillText(title,512,102,964);c.font='bold 55px Arial';c.fillText(sub,512,181,960);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const mesh=new T.Mesh(new T.PlaneGeometry(w,w*224/1024),new T.MeshBasicMaterial({map}));
  mesh.rotation.set(Math.PI/2,0,a,'ZXY');mesh.position.set(x,y,z);group.add(mesh);
}

// Sample the two sides of each mapped island along the predominant axis.
function crossings(id:number,s:number,horizontal:boolean){
  const xs:number[]=[],path=ways[id],k=horizontal?0:1;
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i];
    if((a[k]>s)===(b[k]>s))continue;
    xs.push(a[1-k]+(b[1-k]-a[1-k])*(s-a[k])/(b[k]-a[k]));
  }
  return xs.sort((a,b)=>a-b);
}
function platform(b:Batch,id:number,east:boolean){
  const chain=ways[id].map(p=>p[east?0:1]);
  const start=Math.ceil(Math.min(...chain))+1,end=Math.floor(Math.max(...chain))-1;
  for(let s=start;s+4<end;s+=4){
    const a=crossings(id,s,east),c=crossings(id,s+4,east);
    if(a.length<2||c.length<2)continue;
    const width=(a[1]-a[0]+c[1]-c[0])/2;
    const u=(a[0]+a[1])/2,v=(c[0]+c[1])/2;
    const x=east?s+2:(u+v)/2,y=east?(u+v)/2:s+2;
    const angle=east?Math.atan2(v-u,4):Math.atan2(4,v-u);
    const len=Math.hypot(4,v-u)+.06;
    const box=(col:number,d:number,z:number,l:number,w:number,h:number)=>
      b.add(col,x-d*Math.sin(angle),y+d*Math.cos(angle),z,l,w,h,angle);
    box(0xb9b6ad,0,.6,len,width,1.2);
    for(const side of [-1,1])box(0xf3c344,side*(width/2-.37),1.22,len,.21,.035);
    if(s<start+22||s>end-24||east&&Math.abs(s-(start>9000?9550:5930))>62)continue;
    if((s-start)%12===0){
      box(steel,0,3.3,.26,.28,4.2);
      box(steel,0,5.16,.21,width,.23);
      box(blue,0,4.1,2.6,.24,.62);
      box(0x926544,.55,1.68,2.7,.6,.18);
    }
    box((s-start)%16===0?0x99abb1:0xd8dedd,0,5.47,len,width+.4,.23);
    for(const side of [-1,1])box(ivory,side*width/2,5.28,len,.16,.25);
  }
}
function train(b:Batch,x:number,y:number,a:number,n:number){
  for(let i=0;i<n;i++){
    function part(c:number,u:number,v:number,z:number,l:number,w:number,h:number){
      u+=i*23.8;
      b.add(c,x+u*Math.cos(a)-v*Math.sin(a),y+u*Math.sin(a)+v*Math.cos(a),z,l,w,h,a);
    }
    part(0x262e35,0,0,.69,22,2.6,.82);
    part(0xc82f36,0,0,2.7,23.35,2.87,3.4);
    part(0xc4c8c9,0,0,4.49,23,2.65,.21);
    part(steel,0,0,4.68,7,2,.21);
    for(const side of [-1,1]){
      part(ivory,0,side*1.44,2.72,22,.04,.15);
      for(const u of [-9,9])part(0xb8c0c2,u,side*1.45,2.2,1.6,.06,2.25);
      for(let j=-3;j<=3;j++)for(const z of [2,3.65])part(0x112536,2.1*j,side*1.45,z,1.82,.05,.82);
    }
    if(i===0){
      part(0x1a3046,-11.7,0,3.26,.12,2.58,1.45);
      for(const v of [-1,1])part(0xfff9bf,-11.76,v,1.9,.1,.33,.28);
    }
  }
}
function hall(group:T.Group,b:Batch,x:number,y:number,w:number,l:number,a:number,name:string,en:string,z=0){
  const add=(col:number,u:number,v:number,h:number,dx:number,dy:number,dz:number)=>
    b.add(col,x+u*Math.cos(a)-v*Math.sin(a),y+u*Math.sin(a)+v*Math.cos(a),z+h,dx,dy,dz,a);
  add(glass,0,0,4,w,l,8);
  for(let i=-w/2;i<=w/2;i+=3)add(ivory,i,0,4,.23,l+.4,8);
  for(const side of [-1,1])add(ivory,side*w/2,0,4,.3,l,8);
  add(ivory,0,0,8.3,w+2,l+3,.66);
  add(blue,0,0,7.57,w+.6,l+.65,.82);
  add(0xd7dce1,0,-l/2-2,4.4,w*.87,5,.32);
  for(let i=-1;i<=1;i+=2)add(steel,i*w*.36,-l/2-4,2.1,.35,.35,4.2);
  sign(group,name,en,x+(l/2+.5)*Math.sin(a),y-(l/2+.5)*Math.cos(a),z+6.55,Math.min(w*.8,17),a);
}
function entrance(parent:T.Group,entry:typeof entrances[number]){
  const {centre,angle,station,ref:letter,view}=entry;
  const group=new T.Group(),b=new Batch(),x=0,y=0;
  parent.add(group);
  group.position.set(centre.x,centre.y,0);
  group.rotation.z=angle;
  const equipment=exitFacilities(station,letter);
  const wing=station===20711||station===20705||station===20707;
  const narrow=station===20715&&letter==='B';
  group.scale.set(narrow?.5:wing?1:.78,narrow?.65:1,1);
  if(equipment.includes('lift')||station===20701){
    b.add(0x446574,5.6,4,2.1,3.1,3.5,4.2);
    b.add(ivory,5.6,4,4.3,3.4,3.8,.23);
    for(const d of [-1,1])b.add(0xabbabd,5.6+d*.44,2.22,1.35,.84,.1,2.5);
    sign(group,'מעלית','Lift',5.6,2.14,3.2,2.55,0);
  }
  if(!wing){
    for(const side of [-1,1]){
      for(let j=-3;j<=9;j+=3)b.add(ivory,side*4,j,2.4,.24,.24,4.8);
      b.add(blue,side*4,3,4.6,.25,13,.32);
    }
    for(let j=-4;j<=4;j++)b.add(ivory,j,3,5.25-.025*j*j,.99,13,.24);
    for(let j=-3;j<=9;j+=3)b.add(steel,0,j,4.7,8.45,.15,.21);
  }
  b.add(0xcec7ba,x,y,.09,17,24,.18);
  b.add(0x172730,x,y+1,.23,7,10,.12);
  for(let i=0;i<18;i++)b.add(0x899196,x,y-4+i*.35,.31,2.4,.27,.08);
  for(const d of [-3.6,-1.35,1.35,3.6]){
    b.add(0x74949c,x+d,y+1,.72,.14,10,1);
    b.add(steel,x+d,y+1,1.26,.19,10,.1);
  }
  if(wing)for(const side of [-1,1]){
    for(let j=0;j<20;j++){
      const u=j/19,yy=y-3+u*12;
      const outer=7.7-3.6*u,h=7.1-2.3*u;
      const beam=(x1:number,z1:number,x2:number,z2:number)=>{
        const dir=new T.Vector3(side*(x2-x1),0,z2-z1),len=dir.length();
        const q=new T.Quaternion().setFromUnitVectors(up,dir.normalize());
        b.items.push([ivory,new T.Matrix4().compose(new T.Vector3(x+side*(x1+x2)/2,yy,(z1+z2)/2),q,new T.Vector3(.22,.23,len))]);
      };
      beam(3.95,.15,outer,h);beam(outer,h,0,4.6);
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute([0,-3,4.68,side*7.7,-3,7.2,side*4.1,9,4.9,0,9,4.68],3));
    geo.setIndex([0,1,2,0,2,3]);geo.computeVertexNormals();
    const roof=new T.Mesh(geo,new T.MeshLambertMaterial({color:ivory,side:T.DoubleSide}));
    roof.position.set(x,y,0);roof.castShadow=true;group.add(roof);
  }
  b.add(glass,x,y+7,2.35,7.8,3.5,4.6);
  b.add(ivory,x-4,y-5,2.4,1.15,.54,4.8);
  b.add(blue,x-4,y-5.29,3.6,1.1,.08,1.4);
  sign(group,letter||'דנקל','DANKAL',x-4,y-5.35,3.7,1.08,0);
  if(equipment.includes('escalator')){
    for(const d of [-2.45,2.45]){
      for(let j=0;j<24;j++)b.add(0x48545d,d,-3.9+j*.26,.32,1.84,.22,.08);
      for(const offset of [-.94,.94])b.add(0x171e24,d+offset,-.85,1.19,.11,6.55,.14);
    }
  }
  for(let i=-7;i<=7;i++)b.add(0xb2aea7,x+i,y,.184,.02,23,.01);
  for(let i=-11;i<=11;i++)b.add(0xb2aea7,x,y+i,.184,16,.02,.01);
  sign(group,view.title,station===20711?'Arlozorov':'DANKAL  •  RED LINE',x,y-3.6,4.32,5.8,0);
  b.build(group);
}

export function railStations(group:T.Group,origin:T.Vector2){
  const b=new Batch();
  const near=(x:number,y:number)=>Math.hypot(x-origin.x,y-origin.y)<720;
  for(const entry of entrances){
    if(entry.station===36322)continue;
    if(Math.hypot(origin.x-entry.centre.x,origin.y-entry.centre.y)<455)entrance(group,entry);
  }
  for(const [key,path] of Object.entries(ways)){
    const id=Number(key);
    if(!path.some(([x,y])=>near(x,y)))continue;
    if(path[0][0]===path.at(-1)![0]&&path[0][1]===path.at(-1)![1]){
      platform(b,id,path[0][0]>5000);
      continue;
    }
    for(let i=1;i<path.length;i++){
      const [x,y]=path[i-1],[xx,yy]=path[i],dx=xx-x,dy=yy-y;
      const a=Math.atan2(dy,dx),len=Math.hypot(dx,dy);
      b.add(0x635f59,x+dx/2,y+dy/2,.09,len,3.45,.18,a);
      for(const side of [-.72,.72])b.add(0xadb4b6,x+dx/2-side*Math.sin(a),y+dy/2+side*Math.cos(a),.26,len,.12,.16,a);
      for(let j=1;j<len;j+=1.1)b.add(0x403c38,x+j*dx/len,y+j*dy/len,.19,.24,2.5,.06,a);
    }
  }
  if(near(-195,9300)){
    hall(group,b,-263,9277,48,36,-.23,'תל אביב סבידור מרכז','Tel Aviv Savidor Center');
    hall(group,b,-245,9304,27,29,-.23,'רכבת ישראל','Israel Railways');
    b.add(ivory,-121,9299,7,220,9,.9,-.079);
    for(const d of [-4,4])b.add(glass,-121,9299+d,8.9,220,.18,3,-.079);
    b.add(0xced8db,-121,9299,10.55,221,9.6,.45,-.079);
    for(let i=-108;i<=108;i+=6)b.add(ivory,-121+i,9299-i*.079,9,.28,8.6,3.15,-.079);
    for(let i=0;i<3;i++)b.add(0xb8c8cc,-164+i*15,9393,10,13.8,58,.6,-.23);
    train(b,-182,9259,1.334,4);
  }
  if(near(-645,8100)){
    for(const y of [8014,8148]){
      b.add(steel,-646,y,7,25,76,.85,-.04);
      for(const side of [-1,1]){
        b.add(glass,-646+side*11,y,10,1,74,6,-.04);
        for(let j=-32;j<=32;j+=8)b.add(ivory,-646+side*11+j*.04,y+j,6.7,.6,.6,13.4);
      }
      for(let j=-12;j<=12;j++){
        const h=17-j*j*.023;
        b.add(0xb4ced1,-646+j,y-j*.04,h,1.08,78,.34,-.04);
        for(const d of [-38,38])b.add(ivory,-646+j+d*.04,y+d,h+.15,1.1,.65,.64,-.04);
      }
      sign(group,'תל אביב השלום','Tel Aviv HaShalom',-647.6,y-39.2,11.8,17,-.04);
    }
    train(b,-633.7,8022,1.531,5);
  }
  if(near(5935,11781)){
    hall(group,b,5957,11768,42,11,.308,'פתח תקווה קריית אריה','Petah Tikva Kiryat Arye');
    train(b,5868,11764,.307,5);
  }
  if(near(9550,12411)){
    hall(group,b,9560,12422,34,11,Math.PI-.1,'פתח תקווה סגולה','Petah Tikva Segula');
    sign(group,'פתח תקווה סגולה','Petah Tikva Segula',9559,12414.5,6.4,15,-.10);
    train(b,9495,12408.9,-.103,5);
    for(const d of [-10,10]){
      b.add(0xc2c9cd,9550,12407+d,3.5,4,4,7);
      b.add(blue,9550,12407+d,7.3,4.6,4.6,.55);
    }
    b.add(ivory,9550,12407,6.45,3.2,21,.52);
    for(const side of [-1,1])b.add(steel,9550+side*1.5,12407,7.2,.12,20,1.25);
    for(let j=0;j<12;j++){
      b.add(j%2?0x967746:0x9e814f,9480,12370-j*12,.03,368,11.96,.05,-.10);
      b.add(0x60733e,9610+j*7,12453,.65,4.4,42,1.3,-.10);
    }
  }
  if(b.items.length)b.build(group);
}
