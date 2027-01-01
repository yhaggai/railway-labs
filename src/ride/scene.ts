import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Route } from '../routes.ts';
import { railway } from './geometry.ts';
import { disposeGroup } from './models.ts';
import { loadPlaces, labels, routeOverlay } from './places.ts';
import { streets } from './city.ts';
import {rideSky,softenHorizon,patchStep,drawRadius} from './daylight.ts';
import {atmosphere,rainfall,setAtmosphere,type Time,type Weather} from './atmosphere.ts';
import {tram,lineFurniture} from './tram.ts';
import {clearPitch} from './sightline.ts';
import { loadCity,type City,type Feature,kind } from './geodata.ts';

export type View='train'|'chase'|'side'|'aerial';
export type RideTarget={route:Route;meters:number;playing:boolean;rate:number;demo:boolean;hd:boolean;turn:number;range:number;time:Time;weather:Weather};
const tau=Math.PI*2;
const angleDelta=(x:number)=>Math.atan2(Math.sin(x),Math.cos(x));

// Adapted from TLV3D interactive-city-lab's Z-up perspective camera and lighting.
// MIT © Dmytro Krasun, see public/ride/TLV3D-LICENSE.txt.
export function startRide(canvas:HTMLCanvasElement,overlay:HTMLDivElement,get:()=>RideTarget,onLocation:(name:string)=>void,onCityError:()=>void,onReady:()=>void,onBearing:(north:number)=>void){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  const annotate=labels(overlay,onLocation),drawRoute=routeOverlay(overlay);
  renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.type=T.PCFSoftShadowMap;
  const scene=new T.Scene(),city=new T.Group();
  const camera=new T.PerspectiveCamera(49,1,.5,drawRadius+600);
  camera.up.set(0,0,1);
  const lens=camera.clone();
  const state=atmosphere();
  const train=tram(state),infrastructure=new T.Group();
  scene.add(train.group,infrastructure);
  let buildings:Feature[]=[];
  let pitch=0;
  let resetPitch=true,manual=false;
  let lineOrigin=Infinity;
  const controls=new OrbitControls(camera,canvas);
  controls.enablePan=false;controls.enableDamping=true;controls.dampingFactor=.12;
  controls.minDistance=55;controls.maxDistance=510;
  controls.minPolarAngle=.03;controls.maxPolarAngle=Math.PI/2-.21;
  const sky=new T.HemisphereLight(0xd0eaff,0xe2d8c7,1.68);
  sky.position.set(0,0,1);
  const sun=new T.DirectionalLight(0xffebca,3.65);
  sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera,{left:-290,right:290,top:290,bottom:-290,near:1,far:1250});
  sun.shadow.normalBias=.26;sun.shadow.bias=-.00012;
  const dome=rideSky(state),rain=rainfall();
  let time:Time|undefined,weather:Weather|undefined;
  scene.add(city,sky,sun,sun.target,dome,rain);
  const abort=new AbortController();
  let places:Awaited<ReturnType<typeof loadPlaces>>=[];
  scene.background=state.horizon.value;
  let range=get().range;
  loadPlaces(abort.signal).then(data=>{places=data;built=Infinity;}).catch(()=>{if(!abort.signal.aborted)onCityError();});
  let data:City|undefined;
  let built=Infinity,route=get().route,rail=railway(route.track),meters=get().meters;
  let oldAngle=rail.pose(meters,15).angle,view:View='chase';
  loadCity(abort.signal).then(result=>{
    if(abort.signal.aborted){result.dispose();return;}
    data=result;built=Infinity;
  }).catch(()=>{if(!abort.signal.aborted)onCityError();});
  let dirty=true,ready=false,hd=get().hd;
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    camera.aspect=w/h;camera.fov=camera.aspect<.75?74:72;camera.updateProjectionMatrix();
    // Keep the backing buffer bounded on high-density phones.
    const cap=hd?Math.min(2,Math.sqrt(1650000/(w*h))):1;
    renderer.setPixelRatio(Math.min(devicePixelRatio,Math.max(1,cap)));
    renderer.setSize(w,h,false);
  }
  const observer=new ResizeObserver(()=>{resize();dirty=true;});observer.observe(canvas);resize();
  function preset(v:View){
    view=v;
    manual=false;
    resetPitch=true;
    controls.maxPolarAngle=Math.PI/2-(view==='train'?.055:.21);
    controls.minDistance=view==='train'?8:55;
    const portrait=camera.aspect<.75;
    const [pitch,az,distance]=v==='train'?[5,151,portrait?14:11.5]:v==='aerial'?[86,0,portrait?378:284]:
      v==='side'?[21,83,portrait?165:127]:[29,portrait?-46:-37,portrait?209:182];
    const a=pitch*tau/360,b=oldAngle+az*tau/360;
    camera.position.copy(controls.target).addScaledVector(new T.Vector3(
      Math.sin(b)*Math.cos(a),-Math.cos(b)*Math.cos(a),Math.sin(a)),distance);
    controls.update();
  }
  preset(view);
  let trafficTime=0;
  let patch:ReturnType<typeof streets>|undefined;
  let last=performance.now(),first=true;
  let turn=get().turn;
  let rotation:{start:number;arc:number;elapsed:number}|undefined;
  function beginManual(){
    if(manual)return;
    // Start the gesture from the rendered view, including any roof lift.
    manual=true;
    rotation=undefined;
    controls.minDistance=8;
    controls.maxPolarAngle=Math.PI/2-.055;
    if(ready)camera.position.copy(lens.position);
    dirty=true;
  }
  // Begin before OrbitControls applies the first delta. A simple click
  // should leave the automatic camera following the track.
  const input={capture:true,passive:true,signal:abort.signal};
  canvas.addEventListener('pointermove',e=>{
    if(e.buttons && canvas.hasPointerCapture(e.pointerId))beginManual();
  },input);
  canvas.addEventListener('wheel',beginManual,input);
  controls.addEventListener('change',()=>{dirty=true;});
  renderer.setAnimationLoop(now=>{
    if(document.hidden)return;
    const dt=Math.min(.12,Math.max(0,(now-last)/1000));last=now;
    const target=get();
    if(time!==target.time || weather!==target.weather){
      time=target.time;
      weather=target.weather;
      setAtmosphere(state,sky,sun,time,weather);
      sun.position.copy(sun.target.position).addScaledVector(state.solarDirection.value,680);
      renderer.shadowMap.needsUpdate=true;
      rain.visible=weather==='rain';
      dirty=true;
    }
    if(rain.visible){
      rain.material.uniforms.elapsed.value+=dt;
      dirty=true;
    }
    if(hd!==target.hd){hd=target.hd;resize();dirty=true;}
    if(data)data.facades.detailed.value=hd;
    if(target.turn!==turn){
      turn=target.turn;
      if(!manual)rotation={start:oldAngle,arc:Math.PI,elapsed:0};
    }else if(target.route!==route){
      rotation=undefined;
    }
    if(target.route!==route){
      first=true;
      lineOrigin=Infinity;
      route=target.route;rail=railway(route.track);
      // The new direction may put the platform on the opposite side.
      built=Infinity;
      meters=target.meters;
    }
    const delta=target.meters-meters;
    // Seek and localization corrections must not drive backwards through a city.
    if(Math.abs(delta)>150)first=true;
    if(!target.playing||first||Math.abs(delta)<.002)meters=target.meters;
    else meters+=delta*(1-Math.exp(-dt*(target.demo?18:4)));
    const {p,angle:routeAngle}=rail.pose(meters,48);
    const surface=!rail.underground(meters);
    const close=view==='train' && surface && !rail.underground(meters+31);
    const angle=close?rail.pose(meters+31,12).angle:routeAngle;
    if(range!==target.range || Math.abs(lineOrigin-meters)>patchStep){
      disposeGroup(infrastructure);
      lineFurniture(infrastructure,rail,route,meters,state,controls.target,target.range);
      softenHorizon(infrastructure,controls.target,target.range,state);
      lineOrigin=meters;
      renderer.shadowMap.needsUpdate=true;
      dirty=true;
    }
    if(data&&(range!==target.range||Math.abs(built-meters)>patchStep)){
      range=target.range;
      built=meters;dirty=true;
      buildings=data.features.filter(f=>f.kind===kind.building &&
        Math.hypot(f.center.x-p.x,f.center.y-p.y)<650+f.radius);
      disposeGroup(city);
      patch=streets(city,data,places,p,range,state,controls.target,rail,meters,route.stops);
      train.setSurroundings(patch);
      softenHorizon(city,controls.target,range,state);
      // Sun and scenery are static within a patch. Orbiting costs no shadow pass.
      sun.position.copy(p).addScaledVector(state.solarDirection.value,680);sun.target.position.copy(p);
      renderer.shadowMap.needsUpdate=true;
    }
    let cabOffset=31;
    let pullback=0;
    let diff=angleDelta(angle-oldAngle)*(first?1:1-Math.exp(-dt*4));
    if(rotation){
      // Ease the orbit around the train, even while playback is paused.
      // Unwrap the heading around the chosen half-turn to avoid flipping at ±π.
      rotation.arc+=angleDelta(angle-rotation.start-rotation.arc);
      rotation.elapsed+=dt;
      const progress=T.MathUtils.smoothstep(rotation.elapsed,0,1.2);
      if(close){
        cabOffset=31*(2*progress-1);
        pullback=Math.sin(progress*Math.PI);
      }
      const heading=rotation.start+rotation.arc*progress;
      diff=angleDelta(heading-oldAngle);
      dirty=true;
      if(progress===1)rotation=undefined;
    }
    const focus=close?rail.at(meters+cabOffset):p.clone();
    focus.z=close?1.97:3;
    resetPitch ||= first;
    first=false;oldAngle+=diff;
    const offset=camera.position.clone().sub(controls.target).applyAxisAngle(camera.up,manual?0:diff);
    controls.target.copy(focus);
    camera.position.copy(focus).add(offset);
    controls.update();
    // Keep the orbit chosen by the user separate from temporary roof clearance.
    offset.copy(camera.position).sub(focus);
    if(pullback>0){
      offset.setLength(offset.length()+pullback*64);
      offset.z+=pullback*35;
    }
    if(!manual&&view==='train'&&!close){
      offset.setLength(Math.max(145,offset.length()));
      offset.z=Math.max(offset.z,offset.length()*.48);
    }
    const desired=manual?Math.atan2(offset.z,Math.hypot(offset.x,offset.y)):clearPitch(buildings,focus,offset);
    if(manual || resetPitch || Math.abs(desired-pitch)<.0002)pitch=desired;
    else {
      pitch+=(desired-pitch)*(1-Math.exp(-dt*(desired>pitch?10:2.7)));
      dirty=true;
    }
    resetPitch=false;
    if(patch&&(target.playing||dirty)){
      if(target.playing)trafficTime+=dt*target.rate;
      patch.animate(trafficTime);
      dirty=true;
    }
    if(!dirty&&delta===0&&Math.abs(diff)<.0001)return;
    dirty=false;
    train.group.visible=!!patch;
    if(patch)train.update(rail,meters,state.windowLight.value);
    lens.copy(camera);
    const radius=offset.length();
    const heading=Math.atan2(offset.y,offset.x);
    lens.position.set(Math.cos(heading)*Math.cos(pitch),Math.sin(heading)*Math.cos(pitch),
      Math.sin(pitch)).multiplyScalar(radius).add(focus);
    lens.lookAt(focus);
    // Local +Y is north. The horizontal vector points from focus to lens.
    onBearing(Math.atan2(offset.x,-offset.y));
    lens.updateMatrixWorld();
    overlay.classList.toggle('surface-ride',surface);
    overlay.classList.toggle('close-ride',close);
    if(!close)drawRoute(rail.at,meters,route.track.length,lens,radius,surface);
    annotate(places,p,lens);
    renderer.render(scene,lens);
    if(data&&!ready){ready=true;onReady();}
  });
  function north(){
    beginManual();
    // Clear residual orbit momentum before setting the new azimuth.
    controls.enableDamping=false;
    controls.update();
    controls.enableDamping=true;
    const offset=lens.position.clone().sub(controls.target);
    offset.set(0,-Math.hypot(offset.x,offset.y),offset.z);
    camera.position.copy(controls.target).add(offset);
    controls.update();
    dirty=true;
  }
  return {preset,north,dispose(){
    overlay.replaceChildren();abort.abort();renderer.setAnimationLoop(null);controls.dispose();observer.disconnect();
    rain.geometry.dispose();rain.material.dispose();
    dome.geometry.dispose();dome.material.dispose();
    disposeGroup(train.group);disposeGroup(infrastructure);
    disposeGroup(city);data?.dispose();sun.shadow.dispose();renderer.dispose();
  }};
}
