import * as T from 'three';
import {facadeAtlas} from './facades.ts';
export async function database<T>(name:string,signal:AbortSignal):Promise<T>{
  const res=await fetch('/ride/'+name+'.gz',{signal});
  if(!res.ok||!res.body)throw Error('City layer unavailable');
  const file=await res.blob();
  // Some hosts send Content-Encoding: gzip and the browser decodes first.
  const compressed=new Uint8Array(await file.slice(0,1).arrayBuffer())[0]===31;
  return new Response(compressed?
    file.stream().pipeThrough(new DecompressionStream('gzip')):file.stream()).json();
}

// Corridor feature codes are defined in scripts/corridor.py. The municipal
// layers have their own origin-independent precision and remain separate files.
export const kind = {building:1,street:2,green:3,water:4,rail:5,parking:6,pitch:7,bridge:8,works:9,field:10,canal:11};
function feature(row:number[],survey=false){
  const points:T.Vector2[]=[];
  const scale=survey?2:10;
  for(let i=survey?1:2;i<row.length;i+=2)points.push(new T.Vector2(row[i]/scale,row[i+1]/scale));
  const box=new T.Box2().setFromPoints(points);
  const center=box.getCenter(new T.Vector2()),size=box.getSize(new T.Vector2());
  const seed=Math.abs(Math.floor(center.x*137+center.y*73));
  return {kind:survey?kind.building:row[0],size:row[survey?0:1]/10,points,box,center,seed,radius:size.length()/2};
}
export type Feature=ReturnType<typeof feature>;
export function inside(ring:T.Vector2[],x:number,y:number){
  let inRing=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[i],b=ring[j];
    if((a.y>y)!==(b.y>y)&&x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)inRing=!inRing;
  }
  return inRing;
}

export function scenery(osm:number[][],heights:number[][]){
  const features=osm.map(row=>feature(row));
  // Index the OSM outlines. Keep their separate podiums and tower shapes.
  const cells=new Map<number,Feature[]>();
  const cell=(p:T.Vector2)=>Math.floor(p.x/64)+Math.floor(p.y/64)*1000;
  for(const f of features){
    if(f.kind!==kind.building)continue;
    for(let y=Math.floor(f.box.min.y/64);y<=Math.floor(f.box.max.y/64);y++)
      for(let x=Math.floor(f.box.min.x/64);x<=Math.floor(f.box.max.x/64);x++){
        const key=x+1000*y;
        if(!cells.has(key))cells.set(key,[]);
        cells.get(key)!.push(f);
      }
  }
  for(const row of heights){
    const b=feature(row,true);
    const neighbors=cells.get(cell(b.center))??[];
    const matches=neighbors.filter(f=>f.box.intersectsBox(b.box)&&
      (inside(f.points,b.center.x,b.center.y)||inside(b.points,f.center.x,f.center.y)));
    // Some surveyed outlines enclose an entire mall at its tallest point.
    // Avoid projecting that peak onto neighboring shops, or onto the whole block.
    if(b.radius>55&&b.size>50&&Math.abs(T.ShapeUtils.area(b.points))>5200)b.size=15;
    if(b.size>45&&b.size>5*b.radius)continue;
    if(!matches.length){
      features.push(b);
    }else{
      for(const f of matches){
        if(!f.size&&f.radius/b.radius>.65&&f.radius/b.radius<1.5&&f.center.distanceTo(b.center)<.5*b.radius)f.size=b.size;
      }
    }
  }
  for(const f of features){
    if(f.kind===kind.building&&!f.size)f.size=f.radius<5?3.4:3.2*(2+f.seed%5);
  }
  return features;
}

async function surface(name:string,signal:AbortSignal){
  try{
    const res=await fetch('/ride/'+name+'.webp',{signal});
    if(!res.ok)return null;
    return await createImageBitmap(await res.blob());
  }catch{return null;}
}
// Replace coarse station blocks and surveyed roof volumes with open platforms.
const stationShells=[[-3632,5738],[-3690.25,5753.5],[-3662.5,5826.25],[-3716.5,5765.75],[-3708.25,5778.5],[-3726.5,5763.5],
  [5957.8,11772.6],[6085.2,11535.85],[6206.15,11571.55],[-3514,6474],[-1560,7263],[-260,9286],[-142,9393],[-79.25,9295.5],[-162,9312],[-203,9328],[-646,8148],[-648,8014]].map(([x,y])=>new T.Vector2(x,y));
export async function loadCity(signal:AbortSignal){
  const optional=(name:string):Promise<number[][]>=>database<number[][]>(name,signal).catch(()=>[]);
  const [osm,heights,crowns,pavement,asphalt,grass,source,horizon,regional,details,segula]=await Promise.all([
    database<number[][]>('corridor',signal),optional('heights'),optional('canopy'),
    surface('concrete_floor_worn_02',signal),surface('aerial_asphalt_01',signal),surface('aerial_grass_rock',signal),
    surface('tel-aviv-facades',signal),optional('horizon'),
    optional('regional-canopy'),optional('street-details'),optional('segula')
  ]);
  const textures={pavement,asphalt,grass};
  const facades={...facadeAtlas(source),detailed:{value:true}};
  source?.close();
  return {features:scenery(osm.concat(horizon,segula),heights).filter(f=>f.kind!==kind.building||!stationShells.some(p=>f.center.distanceTo(p)<1.3)),crowns:crowns.concat(regional),details,textures,facades,
    dispose(){facades.map.dispose();for(const image of Object.values(textures))image?.close();}};
}
export type City=Awaited<ReturnType<typeof loadCity>>;
