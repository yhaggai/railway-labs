import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Bake the small details into one vertex-coloured mesh per articulated section.
export function carriage(cab:boolean){
  const parts:T.BufferGeometry[]=[];
  function part(color:number,x:number,y:number,z:number,w:number,l:number,h:number,r=0,tilt=0){
    const g=r?new RoundedBoxGeometry(w,l,h,2,r):new T.BoxGeometry(w,l,h).toNonIndexed();
    g.rotateX(tilt).translate(x,y,z);
    const c=new T.Color(color),colors=[];
    for(let i=0;i<g.attributes.position.count;i++)colors.push(c.r,c.g,c.b);
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));parts.push(g);
  }
  const red=0xe32738,glass=0x153145,silver=0xdbe5e9;
  part(0x28333d,0,0,.45,2.26,5.85,.68,.15);
  part(silver,0,0,1.78,2.66,6.28,2.83,.26);
  part(red,0,0,2.98,2.68,6.25,.47,.15);
  part(0x52626d,0,-.2,3.28,2.08,4.5,.22,.06);
  for(let n=-8;n<=8;n++)part(0x253340,0,n*.17,3.4,1.74,.055,.03);
  if(!cab)part(0x374044,0,3.32,1.7,2.41,.55,2.55,.1);
  for(const s of [-1,1]){
    part(red,s*1.33,0,.78,.05,5.94,.32);
    part(glass,s*1.33,0,2.07,.045,5.99,1.36);
    for(const y of [-2.8,-1.4,.13,1.47,2.81]){
      part(0x071923,s*1.36,y,2.05,.035,.09,1.38);
    }
    for(const y of [-.68,.68]){
      part(red,s*1.36,y,1.63,.055,1.31,2.26);
      part(0x152631,s*1.4,y,1.62,.04,1.16,2.18);
      for(const a of [-.28,.28]){
        part(0x476375,s*1.43,y+a,1.97,.03,.49,1.35);
        part(0x91b4c2,s*1.45,y+a,2.48,.025,.49,.12);
      }
    }
    for(const y of [-2.12,2.12]){
      part(0x426379,s*1.36,y,2.11,.03,1.2,1.04);
      part(0x92bfce,s*1.38,y,2.51,.03,1.2,.14);
      part(0x151f26,s*1.04,y,.29,.39,.66,.52,.17);
    }
    part(0xf3efdf,s*1.19,0,3.23,.085,5.83,.06);
  }
  if(cab){
    part(red,0,3.08,1.78,2.68,1.64,2.85,.45);
    part(glass,0,3.56,2.12,2.54,.85,1.72,.26,.16);
    part(0x37596b,0,3.98,2.12,2.17,.05,.92,.02,.16);
    part(0x0d1d28,0,3.94,2.73,1.95,.12,.32,.04);
    for(let i=-5;i<=5;i++)part(0xffba48,i*.105,4.01,2.73,.072,.02,.106);
    part(0x273745,0,3.85,.67,2.19,.2,.3,.08);
    for(const x of [-.92,.92])part(0xfffadc,x,3.94,1.04,.4,.12,.18,.055);
  }
  const geo=mergeGeometries(parts);
  parts.forEach(p=>p.dispose());
  const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,metalness:.21,roughness:.46}));
  mesh.castShadow=true;mesh.receiveShadow=true;
  return mesh;
}

type Item=[number,T.Matrix4];
export class Batch{
  items:Item[]=[];
  add(c:number,x:number,y:number,z:number,w:number,l:number,h:number,a=0){
    const transform=new T.Matrix4().makeRotationZ(a).scale(new T.Vector3(w,l,h)).setPosition(x,y,z);
    this.items.push([c,transform]);
  }
  build(parent:T.Group,geo:T.BufferGeometry=new T.BoxGeometry()){
    const mesh=new T.InstancedMesh(geo,new T.MeshLambertMaterial(),this.items.length);
    this.items.forEach(([c,m],i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,new T.Color(c));});
    mesh.castShadow=mesh.receiveShadow=true;
    parent.add(mesh);
    return mesh;
  }
}

export function disposeGroup(group:T.Group){
  const materials=new Set<T.Material>();
  group.traverse(o=>{
    if(o instanceof T.Mesh){
      if(o instanceof T.InstancedMesh)o.dispose();
      o.geometry.dispose();
      for(const m of [o.material].flat())materials.add(m);
    }
  });
  for(const m of materials){
    if('map' in m&&m.map instanceof T.Texture)m.map.dispose();
    m.dispose();
  }
  group.clear();
}
