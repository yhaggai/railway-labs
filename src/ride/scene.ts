import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Route } from '../routes.ts';
import { railway } from './geometry.ts';
import { disposeGroup } from './models.ts';
import { loadPlaces, labels, routeOverlay } from './places.ts';
import { loadCity, streets } from './city.ts';

export type View='chase'|'side'|'aerial';
export type RideTarget={route:Route;meters:number;playing:boolean;demo:boolean};
const tau=Math.PI*2;
const angleDelta=(x:number)=>Math.atan2(Math.sin(x),Math.cos(x));

// Adapted from TLV3D interactive-city-lab's Z-up perspective camera and lighting.
// MIT © Dmytro Krasun, see public/ride/TLV3D-LICENSE.txt.
export function startRide(canvas:HTMLCanvasElement,overlay:HTMLDivElement,get:()=>RideTarget,onLocation:(name:string)=>void,onCityError:()=>void){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  const annotate=labels(overlay,onLocation),drawRoute=routeOverlay(overlay);
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
  const scene=new T.Scene(),city=new T.Group();
  const camera=new T.PerspectiveCamera(49,1,.5,900);
  camera.up.set(0,0,1);
  const controls=new OrbitControls(camera,canvas);
  controls.enablePan=false;controls.enableDamping=true;controls.dampingFactor=.12;
  controls.minDistance=55;controls.maxDistance=420;
  controls.minPolarAngle=.03;controls.maxPolarAngle=Math.PI/2-.47;
  const sky=new T.HemisphereLight(0xecf6ff,0xc6b299,1.76);
  const sun=new T.DirectionalLight(0xffefd0,2.3);
  sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);
  Object.assign(sun.shadow.camera,{left:-126,right:126,top:126,bottom:-126,near:1,far:500});
  sun.shadow.normalBias=.08;sun.shadow.bias=-.0003;
  scene.add(city,sky,sun,sun.target);
  const abort=new AbortController();
  let places:Awaited<ReturnType<typeof loadPlaces>>=[];
  scene.background=new T.Color(0xc4deeb);
  const fog=new T.Fog(0xc4deeb,175,365);scene.fog=fog;
  loadPlaces(abort.signal).then(data=>{places=data;built=Infinity;}).catch(()=>{if(!abort.signal.aborted)onCityError();});
  let features:Awaited<ReturnType<typeof loadCity>>=[];
  let built=Infinity,route=get().route,rail=railway(route.track),meters=get().meters;
  let oldAngle=rail.pose(meters,15).angle,view:View='chase';
  loadCity(abort.signal).then(data=>{features=data;built=Infinity;}).catch(()=>{if(!abort.signal.aborted)onCityError();});
  let dirty=true;
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    camera.aspect=w/h;camera.fov=camera.aspect<.75?65:50;camera.updateProjectionMatrix();
    renderer.setSize(w,h,false);
  }
  const observer=new ResizeObserver(()=>{resize();dirty=true;});observer.observe(canvas);resize();
  function preset(v:View){
    view=v;
    const [pitch,az,range]=v==='aerial'?[86,0,284]:v==='side'?[37,83,218]:[51,-36,227];
    const portrait=camera.aspect<.75;
    const a=pitch*tau/360,b=oldAngle+(portrait&&v==='chase'?-48:az)*tau/360;
    const distance=range*(portrait?1.41:1);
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
    if(Math.abs(built-meters)>55){
      built=meters;dirty=true;
      disposeGroup(city);
      streets(city,features,places,p);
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
    sun.position.set(-118,-95,193).add(focus);sun.target.position.copy(focus);
    fog.near=controls.getDistance()+8;fog.far=fog.near+208;
    camera.updateMatrixWorld();
    drawRoute(rail.at,meters,route.track.length,camera,controls.getDistance());
    annotate(places,p,camera);
    renderer.render(scene,camera);
  });
  return {preset,dispose(){
    overlay.replaceChildren();abort.abort();renderer.setAnimationLoop(null);controls.dispose();observer.disconnect();
    disposeGroup(city);sun.shadow.dispose();renderer.dispose();
  }};
}
