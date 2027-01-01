import * as T from 'three';

type Item=[number,T.Matrix4];
export class Batch{
  items:Item[]=[];
  add(c:number,x:number,y:number,z:number,w:number,l:number,h:number,a=0){
    const transform=new T.Matrix4().makeRotationZ(a).scale(new T.Vector3(w,l,h)).setPosition(x,y,z);
    this.items.push([c,transform]);
  }
  build(parent:T.Group,geo:T.BufferGeometry=new T.BoxGeometry(),material:T.Material=new T.MeshLambertMaterial()){
    const mesh=new T.InstancedMesh(geo,material,this.items.length);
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
