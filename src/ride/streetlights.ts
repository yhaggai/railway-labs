import * as T from 'three';
import type {Atmosphere} from './atmosphere.ts';
import {patchStep} from './daylight.ts';
import {Batch} from './models.ts';
import {kind,type Feature} from './geodata.ts';

// Two instanced passes replace thousands of individual point lights.
// The road plane catches the beam and a camera-facing quad lights the bulb.
export function lightMaterial(state:Atmosphere,focus:T.Vector3,range:number,mode:'BULB'|'POOL'|'LAMP'|'BEAM'){
  return new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{brightness:state.windowLight,haze:state.haze,focus:{value:focus},range:{value:range}},
    defines:{[mode]:1},
    vertexShader:`
      uniform float brightness, haze, range;
      uniform vec3 focus;
      varying vec2 offset;
      varying float intensity;
      varying vec3 tint;
      #if defined(BULB) || defined(POOL)
        varying float rain;
      #endif
      #ifdef POOL
        varying vec2 reflection;
      #endif
      void main(){
        vec3 center=instanceMatrix[3].xyz;
        float distanceXY=length(center.xy-focus.xy);
        float mist=distanceXY*haze;
        intensity=brightness*(1.-smoothstep(.78,1.,distanceXY/range))*exp(-mist*mist);
        offset=uv*2.-1.;
        tint=instanceColor;
        #if defined(BULB) || defined(POOL)
          // Rain sits between overcast and dense fog in the haze presets.
          rain=smoothstep(.00048,.00105,haze)*(1.-smoothstep(.00105,.0035,haze));
        #endif
        #ifdef POOL
          // Project metres along and across the sightline, independent of road rotation.
          vec3 sight=cameraPosition-center;
          vec2 axis=sight.xy*inversesqrt(max(dot(sight.xy,sight.xy),.001));
          vec2 delta=(mat3(instanceMatrix)*position).xy;
          reflection=vec2(dot(delta,axis),dot(delta,vec2(-axis.y,axis.x)));
          rain*=smoothstep(.05,.75,dot(sight.xy,sight.xy)/max(dot(sight,sight),.001));
        #endif
        #if defined(BULB) || defined(LAMP)
          vec4 eye=viewMatrix*vec4(center,1.);
          #ifdef LAMP
            eye.xy+=position.xy*max(2.2,-eye.z*.011);
          #else
            eye.xy+=position.xy*max(6.,-eye.z*.018)*(1.+.22*rain);
          #endif
          gl_Position=projectionMatrix*eye;
        #else
          gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);
        #endif
      }`,
    fragmentShader:`
      varying vec2 offset;
      varying float intensity;
      varying vec3 tint;
      #if defined(BULB) || defined(POOL)
        varying float rain;
      #endif
      #ifdef POOL
        varying vec2 reflection;
      #endif
      void main(){
        float r2=dot(offset,offset);
        #ifdef BULB
          float core=exp(-(48.+24.*rain)*r2);
          float halo=exp(-4.*r2)*(1.-smoothstep(.64,1.,r2));
          vec3 color=vec3(1.,.86,.58)*1.6*core+vec3(1.,.52,.14)*(.48-.05*rain)*halo;
        #elif defined(LAMP)
          vec3 color=tint*(1.8*exp(-18.*r2)+.5*exp(-4.*r2));
        #elif defined(BEAM)
          float travel=offset.x*.5+.5;
          float spread=.15+.78*travel;
          float lateral=(abs(offset.y)-.16)/spread;
          float falloff=smoothstep(0.,.06,travel)*pow(1.-travel,1.7);
          vec3 color=vec3(.57,.63,.70)*falloff*exp(-3.*lateral*lateral);
        #else
          float pool=pow(max(0.,1.-r2),2.5);
          vec2 streak=(reflection-vec2(2.4,0.))*vec2(.16,.94);
          float sheen=max(0.,1.-dot(streak,streak));
          vec3 color=pool*(vec3(.56,.31,.105)*(1.-.17*rain)
                          +vec3(.34,.23,.12)*rain*sheen*sheen);
        #endif
        gl_FragColor=vec4(color,intensity);
      }`
  });
}

export function streetlights(group:T.Group,roads:Feature[],props:Batch,origin:T.Vector2,
  focus:T.Vector3,range:number,state:Atmosphere){
  const bulbs=new Batch(),pools=new Batch();
  for(const {kind:category,points,size} of roads){
    if(category!==kind.street || size<4)continue;
    // Carry spacing through bends and short segments, anchored to the road
    // rather than the moving patch so lamps stay put during the ride.
    const spacing=size>=7?28:36;
    let distance=8,side=1;
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],length=a.distanceTo(b);
      if(!length)continue;
      const dx=(b.x-a.x)/length,dy=(b.y-a.y)/length;
      const angle=Math.atan2(dy,dx);
      for(;distance<length;distance+=spacing,side=-side){
        const x=a.x+dx*distance,y=a.y+dy*distance;
        const radius=Math.hypot(x-origin.x,y-origin.y);
        if(radius>range+patchStep)continue;
        const curb=side*(size/2+.45);
        const px=x-dy*curb,py=y+dx*curb;
        if(radius<390){
          props.add(0x575b64,px,py,4.1,.16,.16,8.2);
          props.add(0xbec4bf,px+side*dy*.7,py-side*dx*.7,8.2,.38,1.6,.2,angle);
        }
        bulbs.add(0xffffff,px+side*dy*1.3,py-side*dx*1.3,8.36,1,1,1);
        const offset=side*size*.18;
        pools.add(0xffffff,x-dy*offset,y+dx*offset,.12,spacing*1.15,Math.min(23,size+10),1,angle);
      }
      distance-=length;
    }
  }
  const lights=new T.Group();
  group.add(lights);
  for(const batch of [pools,bulbs]){
    const material=lightMaterial(state,focus,range,batch===bulbs?'BULB':'POOL');
    const mesh=batch.build(lights,new T.PlaneGeometry(),material);
    mesh.castShadow=mesh.receiveShadow=false;
  }
  return lights;
}
