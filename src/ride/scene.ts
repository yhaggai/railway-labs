import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Route } from '../routes.ts';
import { railway } from './geometry.ts';
import { carriage, Batch, disposeGroup } from './models.ts';
import { loadCity, streets } from './city.ts';

export type View='chase'|'side'|'aerial';
export type RideTarget={route:Route;meters:number;playing:boolean;demo:boolean};
const tau=Math.PI*2;
const angleDelta=(x:number)=>Math.atan2(Math.sin(x),Math.cos(x));

function scenery(route:Route,m:number,group:T.Group,tunnel:boolean){
  const rail=railway(route.track);
  const objects=new Batch(),left=new Batch(),right=new Batch();
  const ground=rail.at(m);
  objects.add(tunnel?0x16263a:0xd3cebf,ground.x,ground.y,-.25,760,760,.45);
  const origin=Math.floor(m/12)*12;
  for(let d=origin-192;d<origin+192;d+=1.5){
    const {p,angle}=rail.pose(d,1.5);
    function put(c:number,x:number,z:number,w:number,l:number,h:number,batch=objects){
      batch.add(c,p.x+Math.cos(angle)*x,p.y+Math.sin(angle)*x,z,w,l,h,angle);
    }
    put(tunnel?0x415367:0xb2b1a7,0,.075,8.4,1.62,.13);
    for(const side of [-1,1]){
      const x=side*1.84;
      for(const a of [-.37,.37])objects.add(0x756e65,p.x+Math.cos(angle)*x-Math.sin(angle)*a,
        p.y+Math.sin(angle)*x+Math.cos(angle)*a,.15,2.52,.22,.09,angle);
      for(const a of [-.72,.72]){
        put(0x39404a,x+a,.21,.19,1.55,.13);
        put(0xbac1c2,x+a,.29,.1,1.55,.035);
      }
      const platform=route.stops.some(s=>Math.abs(s.position.meters-d)<36);
      if(platform){
        put(0xdedccc,side*5.4,.38,3.85,1.56,.62);
        put(0xf6bd43,side*3.72,.704,.24,1.58,.035);
        put(0xee5651,side*7.24,.73,.12,1.6,.15);
        if(d%12===0){
          put(0x334e63,side*6.2,2.2,.14,.14,3.2);
          put(0x527284,side*6.2,3.87,2.4,10,.14);
          put(0xfff6c7,side*5.2,3.74,.1,9,.1);
          put(0xc84136,side*6,1.15,.52,2.7,.5);
        }
      }else if(tunnel){
        put(0x53657a,side*4.5,.61,.5,1.62,1.12);
        put(0x62dce7,side*4.5,1.2,.17,1.5,.06);
        put(0x24394a,side*7,1.45,2.5,1.65,3);
        if(d%6===0){
          put(0x748c9d,side*6.1,1.76,.84,.5,3.5);
          put(0xffebb9,side*5.58,2.44,.22,2.8,.14);
        }
      }else{
        put(0x829c72,side*4.72,.16,1,1.58,.2);
        put(0xe7dfcf,side*5.23,.18,.18,1.56,.26);
        if((d+side*6)%24===0){
          const trees=side>0?right:left;
          put(0x7e6046,side*4.8,2.1,.23,.23,4,trees);
          put(0x448156,side*4.8,4.65,1.85,2.04,2.14,trees);
          put(0x75a957,side*4.66,5.52,1.44,1.52,1.32,trees);
        }
      }
      if(!tunnel&&d%24===0){
        put(0x52616a,side*4,3.31,.12,.12,6.38);
        put(0x48555c,side*2.9,6.32,2.36,.09,.1);
      }
      if(!tunnel)put(0x50585d,x,6.15,.025,1.54,.025);
    }
  }
  objects.build(group);
  return [left,right].map(b=>b.build(group,new T.IcosahedronGeometry(1,1)));
}

// Adapted from TLV3D interactive-city-lab's Z-up perspective camera and lighting.
// MIT © Dmytro Krasun, see public/ride/TLV3D-LICENSE.txt.
export function startRide(canvas:HTMLCanvasElement,get:()=>RideTarget,onCityError:()=>void){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  let cityFocus=new T.Vector3();
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
  const scene=new T.Scene(),land=new T.Group(),city=new T.Group(),train=new T.Group();
  const camera=new T.PerspectiveCamera(49,1,.25,620);
  camera.up.set(0,0,1);
  const controls=new OrbitControls(camera,canvas);
  controls.enablePan=false;controls.enableDamping=true;controls.dampingFactor=.12;
  controls.minDistance=13;controls.maxDistance=125;
  controls.minPolarAngle=.03;controls.maxPolarAngle=Math.PI/2-.14;
  const sky=new T.HemisphereLight(0xecf6ff,0xc6b299,1.76);
  const sun=new T.DirectionalLight(0xffefd0,2.3);
  sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);
  Object.assign(sun.shadow.camera,{left:-57,right:57,top:57,bottom:-57,near:1,far:290});
  sun.shadow.normalBias=.08;sun.shadow.bias=-.0003;
  scene.add(land,city,train,sky,sun,sun.target);
  const cars=Array.from({length:5},(_,i)=>carriage(i===0||i===4));
  train.add(...cars);
  const abort=new AbortController();
  let vegetation:T.InstancedMesh[]=[];
  let features:Awaited<ReturnType<typeof loadCity>>=[];
  let built=Infinity,route=get().route,rail=railway(route.track),meters=get().meters;
  let oldAngle=rail.pose(meters,15).angle,view:View='chase',tunnel=false;
  loadCity(abort.signal).then(data=>{features=data;built=Infinity;}).catch(()=>{if(!abort.signal.aborted)onCityError();});
  let dirty=true;
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    camera.aspect=w/h;camera.updateProjectionMatrix();
    renderer.setSize(w,h,false);
  }
  const observer=new ResizeObserver(()=>{resize();dirty=true;});observer.observe(canvas);resize();
  function preset(v:View){
    view=v;
    const [pitch,az,range]=v==='aerial'?[69,32,98]:v==='side'?[14,76,46]:[24,29,43];
    const portrait=camera.aspect<.75;
    const a=pitch*tau/360,b=oldAngle+(portrait&&v==='chase'?21:az)*tau/360;
    const distance=range*(portrait?(v==='side'?2.28:1.36):1);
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
    const {p,angle}=rail.pose(meters,15);
    const below=rail.underground(meters);
    if(Math.abs(built-meters)>58||below!==tunnel){
      built=meters;tunnel=below;
      disposeGroup(land);disposeGroup(city);
      vegetation=scenery(route,meters,land,tunnel);dirty=true;
      if(!tunnel){
        cityFocus=streets(city,features,rail,meters,p);
      }
      const haze=tunnel?0x162437:0xc9e1ed;
      scene.background=new T.Color(haze);scene.fog=new T.Fog(haze,tunnel?48:85,tunnel?174:232);
      sky.intensity=tunnel?1.34:1.76;
      sun.intensity=tunnel?1.6:2.3;
    }
    cars.forEach((car,i)=>{
      const {p,angle}=rail.pose(meters+(2-i)*6.67,6.67);
      car.position.copy(p).add(new T.Vector3(1.84*Math.cos(angle),1.84*Math.sin(angle),.29));
      car.rotation.z=angle+(i===4?Math.PI:0);
    });
    const focus=cars[2].position.clone();focus.z=2.1;
    const diff=angleDelta(angle-oldAngle)*(first?1:1-Math.exp(-dt*4));
    first=false;oldAngle+=diff;
    const offset=camera.position.clone().sub(controls.target).applyAxisAngle(camera.up,diff);
    controls.target.copy(focus);
    camera.position.copy(focus).add(offset);
    controls.update();
    if(!dirty&&delta===0&&Math.abs(diff)<.0001)return;
    dirty=false;
    const eye=camera.position.clone().sub(focus);
    const flat=new T.Vector3(eye.x,eye.y,0);
    const slope=eye.z/Math.max(.01,flat.length());
    flat.normalize();
    const lateral=flat.dot(new T.Vector3(Math.cos(angle),Math.sin(angle),0));
    vegetation[0].visible=tunnel||slope>1.4||lateral>-.08;
    vegetation[1].visible=tunnel||slope>1.4||lateral<.08;
    cityFocus.copy(focus);
    sun.position.set(-65,-50,105).add(focus);sun.target.position.copy(focus);
    renderer.render(scene,camera);
  });
  return {preset,dispose(){
    abort.abort();renderer.setAnimationLoop(null);controls.dispose();observer.disconnect();
    [train,land,city].forEach(disposeGroup);sun.shadow.dispose();renderer.dispose();
  }};
}
