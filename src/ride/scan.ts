import * as T from 'three';
import {local} from './geometry.ts';

// Tel Aviv-Yafo Municipality, public ArcGIS I3S integrated mesh. Native
// viewing only, for noncommercial evaluation. Never mirror or prefetch the
// service. The URL contains a public node ID, never a passenger coordinate.
export const scanSource='https://www.arcgis.com/home/item.html?id=802250617f91428790041def04b96183';
export const scanTerms='https://www.esri.com/content/dam/esrisites/en-us/media/legal/terms-and-conditions/website-terms.pdf';
const layer='https://tiles.arcgis.com/tiles/PcGFyTym9yKZBRgz/arcgis/rest/services/model_Project_Center_Geo_slpk/SceneServer/layers/0/';
export type ScanState='off'|'loading'|'visible'|'outside'|'offline';
type Point=[number,number,number];
type Node={
  index:number;
  obb:{center:Point};
  mesh?:{geometry:{resource:number;vertexCount:number};material:{resource:number}};
  children?:number[];
};
type Tile=T.Mesh<T.BufferGeometry,T.MeshBasicMaterial>;

// Full extent is only an envelope. Confirm actual coverage against the
// loaded triangles before overlaying the local city.
const sw=local([34.763878,32.065579]),ne=local([34.802601,32.100919]);
export function inScanArea(p:T.Vector3){
  return p.x>sw.x&&p.y>sw.y&&p.x<ne.x&&p.y<ne.y;
}

// I3S 1.9 geometry buffer 0: LE header, relative lon/lat/alt, normals,
// UVs, feature IDs and ranges. Positions are unindexed triangle vertices.
export function decodeMesh(buffer:ArrayBuffer,center:Point,expected:number){
  if(buffer.byteLength<8)throw Error('Missing city mesh header');
  const count=new DataView(buffer).getUint32(0,true);
  if(!count||count!==expected||count%3!==0||8+32*count>buffer.byteLength)throw Error('Invalid city mesh');
  const src=new Float32Array(buffer,8,count*3);
  const xyz=new Float32Array(src.length);
  const base=local([center[0],center[1]]);
  for(let i=0;i<src.length;i+=3){
    xyz[i]=base.x+src[i]*94450;
    xyz[i+1]=base.y+src[i+1]*110890;
    xyz[i+2]=center[2]+src[i+2];
  }
  const uv=new Float32Array(buffer,8+24*count,count*2).slice();
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(xyz,3));
  geo.setAttribute('uv',new T.BufferAttribute(uv,2));
  geo.computeBoundingBox();
  return geo;
}
function dispose(tile:Tile){
  tile.removeFromParent();
  const map=tile.material.map;
  map?.image.close();
  map?.dispose();tile.geometry.dispose();tile.material.dispose();
}
async function read(path:string,signal:AbortSignal){
  const res=await fetch(layer+path,{signal:AbortSignal.any([signal,AbortSignal.timeout(9500)]),credentials:'omit',referrerPolicy:'no-referrer'});
  if(!res.ok)throw Error('ArcGIS returned '+res.status);
  return res;
}
async function readTile(n:Node,signal:AbortSignal):Promise<Tile>{
  const {geometry,material}=n.mesh!;
  const [binary,photo]=await Promise.all([
    read('nodes/'+geometry.resource+'/geometries/0',signal).then(r=>r.arrayBuffer()),
    read('nodes/'+material.resource+'/textures/0',signal).then(r=>r.blob())
  ]);
  signal.throwIfAborted();
  // In this service UV (0,0) is the top-left of the JPEG atlas.
  const geo=decodeMesh(binary,n.obb.center,geometry.vertexCount);
  const bitmap=await createImageBitmap(photo,{imageOrientation:'from-image'});
  const map=new T.Texture(bitmap);
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;map.needsUpdate=true;
  return new T.Mesh(geo,new T.MeshBasicMaterial({map,side:T.DoubleSide}));
}
function distance(n:Node,p:T.Vector3){
  const [x,y]=n.obb.center;
  return local([x,y]).distanceTo(p);
}

// Per-level radii in metres. Higher detail uses the original, finer meshes
// only around the passenger. Replace whole tiles, never parts of a façade.
export function scanRadii(range:number,hd:boolean){
  const radii=[0,0,0,455,246,128];
  if(hd)radii.push(108);
  if(range<145)radii.push(hd?49:64);
  return radii;
}

// A high ray may hit a bridge or a tower. Use the lower part of the
// neighborhood distribution for a stable reference height at street level.
export function surfaceLevel(tiles:T.Mesh[],p:T.Vector3){
  const heights:number[]=[];
  const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,0,-1));
  for(const dx of [-36,0,36])for(const dy of [-36,0,36]){
    ray.ray.origin.set(p.x+dx,p.y+dy,380);
    const hit=ray.intersectObjects(tiles,false)[0];
    if(hit)heights.push(hit.point.z);
    else if(dx===0&&dy===0)return null;
  }
  if(heights.length<6)return null;
  return T.MathUtils.clamp(heights.sort((a,b)=>a-b)[1],-8,52);
}

export function scanLayer(scene:T.Scene,change:(state:ScanState)=>void){
  const group=new T.Group();
  scene.add(group);
  let state:ScanState='off';
  let anchor=new T.Vector3(Infinity,0,0);
  const displayed=new T.Vector3(Infinity,0,0);
  const tiles=new Map<number,Tile>();
  const pages=new Map<number,Node[]>();
  let controller:AbortController|undefined;
  let retry=0,detail=0,visibleLevel=0,highDetail=false;
  function publish(next:ScanState){
    if(next!=='visible'){
      group.clear();visibleLevel=0;displayed.set(Infinity,0,0);
    }
    state=next;group.visible=next==='visible';change(next);
  }
  // Bound retained resources even if a seek cancels refinement midway.
  function trim(keep?:Set<number>){
    for(const [id,tile] of tiles){
      if(!tile.parent&&(tiles.size>76||(keep&&!keep.has(id)))){
        dispose(tile);tiles.delete(id);
      }
    }
    if(pages.size>70)pages.clear();
  }
  function clear(){
    controller?.abort();
    controller=undefined;
    for(const tile of tiles.values())dispose(tile);
    tiles.clear();pages.clear();anchor.set(Infinity,0,0);retry=0;
  }

  async function load(p:T.Vector3,radii:number[],signal:AbortSignal,used:Set<number>){
    const pending=new Map<number,Promise<Node[]>>();
    async function node(id:number){
      const page=Math.floor(id/64);
      if(!pages.has(page)){
        if(!pending.has(page))pending.set(page,read('nodepages/'+page+'?f=json',signal)
          .then(r=>r.json()).then(r=>r.nodes as Node[]));
        const rows=await pending.get(page)!;
        signal.throwIfAborted();pages.set(page,rows);
      }
      const item=pages.get(page)![id%64];
      if(item?.index!==id)throw Error('Unexpected I3S node');
      return item;
    }
    const children=async(n:Node)=>Promise.all((n.children??[]).map(node));
    // Access nearby branches of the public scene graph only. Load a coarse
    // view first, then replace whole parent tiles as their children arrive.
    let current=[await node(0)];
    for(let level=1;level<=3;level++){
      current=(await Promise.all(current.map(children))).flat()
        .filter(n=>distance(n,p)<[0,1720,980,615][level]);
    }
    for(let level=3;level<=radii.length;level++){
      signal.throwIfAborted();
      current.sort((a,b)=>distance(a,p)-distance(b,p));
      const radius=radii[level]??0;
      // Constrain the peak texture count on mobile, closest surfaces first.
      let budget=76-current.length;
      const refine=current.filter(n=>{
        if(!n.children?.length||distance(n,p)>=radius||n.children.length-1>budget)return false;
        budget-=n.children.length-1;
        return true;
      });
      const advance=async()=>{
        const next=(await Promise.all(refine.map(children))).flat();
        return [...current.filter(n=>!refine.includes(n)),...next];
      };
      // Nearby camera changes can keep the previous detailed mesh while
      // fetching the next patch. Avoid reverting to a coarse mesh every 74 m.
      if(level<visibleLevel&&refine.length){
        current=await advance();
        continue;
      }
      const missing=current.filter(n=>n.mesh&&!tiles.has(n.index));
      let cursor=0;
      const fetchNext=async()=>{
        while(cursor<missing.length){
          signal.throwIfAborted();
          const n=missing[cursor++];
          const tile=await readTile(n,signal);
          if(signal.aborted){dispose(tile);return;}
          tiles.set(n.index,tile);
        }
      };
      await Promise.all(Array.from({length:Math.min(4,missing.length)},fetchNext));
      signal.throwIfAborted();
      const meshes:Tile[]=[];
      for(const n of current){
        used.add(n.index);
        const tile=tiles.get(n.index);
        if(tile)meshes.push(tile);
      }
      // Raycast in the original altitude frame. Each tile's world matrix is
      // refreshed by the renderer after the group is translated.
      for(const tile of meshes)tile.matrixWorld.identity();
      const z=surfaceLevel(meshes,p);
      if(z===null){
        if(!displayed.equals(p))publish('outside');
        return;
      }
      group.clear();group.add(...meshes);group.position.z=-z;
      displayed.copy(p);visibleLevel=level;
      publish('visible');
      if(!refine.length)break;
      current=await advance();
    }
  }

  return {
    update(enabled:boolean,p:T.Vector3,range:number,hd=false){
      if(!enabled||!inScanArea(p)){
        const next=enabled?'outside':'off';
        if(controller)clear();
        if(state!==next)publish(next);
        return false;
      }
      const radii=scanRadii(range,hd);
      const moved=anchor.distanceTo(p);
      const distant=displayed.distanceTo(p)>175;
      if(retry>performance.now()){
        if(distant&&state==='visible')publish('offline');
        return state==='visible';
      }
      if(moved>(hd?55:74)||radii.length!==detail||hd!==highDetail||retry){
        controller?.abort();controller=new AbortController();
        const signal=controller.signal;
        if(distant||state!=='visible')publish('loading');
        trim();
        anchor=p.clone();detail=radii.length;highDetail=hd;retry=0;
        const used=new Set<number>();
        load(anchor,radii,signal,used).then(()=>{
          if(!signal.aborted)trim(used);
        }).catch(()=>{
          if(signal.aborted)return;
          controller?.abort();
          if(state!=='visible')publish('offline');
          trim(used);
          retry=performance.now()+30000;
        });
      }
      return group.visible&&state==='visible';
    },
    dispose(){clear();group.removeFromParent();}
  };
}
