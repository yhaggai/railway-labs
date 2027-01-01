import * as T from 'three';
import {scanLayer,type ScanState} from './scan.ts';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Route } from '../routes.ts';
import { railway } from './geometry.ts';
import { disposeGroup } from './models.ts';
import { loadPlaces, labels, routeOverlay } from './places.ts';
import { streets } from './city.ts';
import { loadCity,type City } from './geodata.ts';

export type View='chase'|'side'|'aerial';
export type RideTarget={route:Route;meters:number;playing:boolean;demo:boolean;scan:boolean;hd:boolean};
const tau=Math.PI*2;
const angleDelta=(x:number)=>Math.atan2(Math.sin(x),Math.cos(x));

// Adapted from TLV3D interactive-city-lab's Z-up perspective camera and lighting.
// MIT © Dmytro Krasun, see public/ride/TLV3D-LICENSE.txt.
export function startRide(canvas:HTMLCanvasElement,overlay:HTMLDivElement,get:()=>RideTarget,onLocation:(name:string)=>void,onCityError:()=>void,onReady:()=>void,onScan:(status:ScanState)=>void){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  const annotate=labels(overlay,onLocation),drawRoute=routeOverlay(overlay);
  renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.type=T.PCFSoftShadowMap;
  const scene=new T.Scene(),city=new T.Group();
  const camera=new T.PerspectiveCamera(49,1,.5,900);
  camera.up.set(0,0,1);
  const controls=new OrbitControls(camera,canvas);
  controls.enablePan=false;controls.enableDamping=true;controls.dampingFactor=.12;
  controls.minDistance=55;controls.maxDistance=420;
  controls.minPolarAngle=.03;controls.maxPolarAngle=Math.PI/2-.47;
  const sky=new T.HemisphereLight(0xbdd9ff,0xa6a9bc,1.47);
  const sun=new T.DirectionalLight(0xffdab1,4.2);
  sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera,{left:-290,right:290,top:290,bottom:-290,near:1,far:1250});
  sun.shadow.normalBias=.26;sun.shadow.bias=-.00012;
  scene.add(city,sky,sun,sun.target);
  const abort=new AbortController();
  let places:Awaited<ReturnType<typeof loadPlaces>>=[];
  scene.background=new T.Color(0xd6dee5);
  const fog=new T.Fog(0xd6dee5,175,365);scene.fog=fog;
  loadPlaces(abort.signal).then(data=>{places=data;built=Infinity;}).catch(()=>{if(!abort.signal.aborted)onCityError();});
  let data:City|undefined;
  let built=Infinity,route=get().route,rail=railway(route.track),meters=get().meters;
  let oldAngle=rail.pose(meters,15).angle,view:View='chase';
  loadCity(abort.signal).then(result=>{
    if(abort.signal.aborted){result.dispose();return;}
    data=result;built=Infinity;
  }).catch(()=>{if(!abort.signal.aborted)onCityError();});
  let dirty=true,ready=false,highResolution=false;
  const surveyed=new T.Scene();
  surveyed.fog=fog;
  const scans=scanLayer(surveyed,status=>{dirty=true;onScan(status);});
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    camera.aspect=w/h;camera.fov=camera.aspect<.75?65:50;camera.updateProjectionMatrix();
    const limit=highResolution?Math.min(2.5,Math.sqrt(2400000/(w*h))):1.5;
    renderer.setPixelRatio(Math.min(devicePixelRatio,Math.max(1,limit)));
    renderer.setSize(w,h,false);
  }
  const observer=new ResizeObserver(()=>{resize();dirty=true;});observer.observe(canvas);resize();
  function preset(v:View){
    view=v;
    const portrait=camera.aspect<.75;
    const [pitch,az,range]=v==='aerial'?[86,0,284]:v==='side'?[32,83,218]:
      get().scan?[51,portrait?-62:-44,276]:[43,portrait?-49:-33,218];
    const a=pitch*tau/360,b=oldAngle+az*tau/360;
    const distance=range*(portrait?1.33:1);
    camera.position.copy(controls.target).addScaledVector(new T.Vector3(
      Math.sin(b)*Math.cos(a),-Math.cos(b)*Math.cos(a),Math.sin(a)),distance);
    controls.update();
  }
  preset(view);
  let last=performance.now(),first=true;
  controls.addEventListener('change',()=>{dirty=true;});
  renderer.setAnimationLoop(now=>{
    if(document.hidden)return;
    const dt=Math.min(.12,Math.max(0,(now-last)/1000));last=now;
    const target=get();
    if(target.route!==route){
      first=true;
      route=target.route;rail=railway(route.track);built=Infinity;
      meters=target.meters;
    }
    const delta=target.meters-meters;
    // Seek and localization corrections must not drive backwards through a city.
    if(Math.abs(delta)>150)first=true;
    if(!target.playing||first||Math.abs(delta)<.002)meters=target.meters;
    else meters+=delta*(1-Math.exp(-dt*(target.demo?18:4)));
    const {p,angle}=rail.pose(meters,48);
    const showScan=scans.update(target.scan,p,controls.getDistance(),target.hd);
    if(highResolution!==(showScan&&target.hd)){
      highResolution=showScan&&target.hd;resize();dirty=true;
    }
    if(data&&Math.abs(built-meters)>85){
      built=meters;dirty=true;
      disposeGroup(city);
      streets(city,data,places,p);
      // Sun and scenery are static within a patch. Orbiting costs no shadow pass.
      sun.position.set(-489,-235,326).add(p);sun.target.position.copy(p);
      renderer.shadowMap.needsUpdate=true;
    }
    const focus=p.clone();focus.z=3;
    const diff=angleDelta(angle-oldAngle)*(first?1:1-Math.exp(-dt*4));
    first=false;oldAngle+=diff;
    const offset=camera.position.clone().sub(controls.target).applyAxisAngle(camera.up,diff);
    controls.target.copy(focus);
    camera.position.copy(focus).add(offset);
    controls.update();
    if(!dirty&&delta===0&&Math.abs(diff)<.0001)return;
    dirty=false;
    fog.near=controls.getDistance()*.76;fog.far=controls.getDistance()+340;
    camera.updateMatrixWorld();
    drawRoute(rail.at,meters,route.track.length,camera,controls.getDistance());
    annotate(places,p,camera);
    renderer.render(scene,camera);
    // The municipal surface has gaps even inside its extent. Keep the
    // local city underneath, without duplicate façades or road z-fighting.
    if(showScan){
      renderer.autoClear=false;
      renderer.clearDepth();
      renderer.render(surveyed,camera);
      renderer.autoClear=true;
    }
    if((data||showScan)&&!ready){ready=true;onReady();}
  });
  return {preset,dispose(){
    overlay.replaceChildren();abort.abort();renderer.setAnimationLoop(null);controls.dispose();observer.disconnect();
    scans.dispose();disposeGroup(city);data?.dispose();sun.shadow.dispose();renderer.dispose();
  }};
}
