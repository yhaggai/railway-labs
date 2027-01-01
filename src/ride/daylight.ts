import * as T from 'three';
import type {Atmosphere} from './atmosphere.ts';

export const patchStep=85;
export const fadeEnd=2000;
export const drawRadius=fadeEnd+patchStep;


// Draw only the uncovered pixels at the far depth. Ray direction comes
// from the live camera so even a rotated or zoomed sky has a level horizon.
export function rideSky(state:Atmosphere){
  const mat=new T.ShaderMaterial({
    depthWrite:false,
    uniforms:state,
    vertexShader:`
      varying vec3 vRay;
      void main(){
        vec3 ray=vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.);
        vRay=(vec4(ray,0.)*viewMatrix).xyz;
        gl_Position=vec4(position.xy,1.,1.);
      }`,
    fragmentShader:`
      uniform vec3 horizon;
      uniform vec3 zenith, solarDirection, glow;
      uniform float cloudCover, twilight, visibility;
      uniform bool night;
      float hash(vec2 p){
        vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
      float noiseAt(vec2 p){
        vec2 i=floor(p), f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                   mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      // Stereographic projection keeps the star field fixed during an orbit
      // and avoids a seam where a longitude texture would wrap.
      float stars(vec3 ray){
        vec2 grid=ray.xy*(92./(1.+ray.z));
        vec2 tile=floor(grid);
        float magnitude=smoothstep(.967,1.,hash(tile));
        vec2 center=.22+.56*vec2(hash(tile+11.3),hash(tile+73.9));
        float radius=clamp(length(fwidth(grid))*.43,.048,.21);
        float spot=1.-smoothstep(0.,radius,length(fract(grid)-center));
        return magnitude*spot*smoothstep(.025,.23,ray.z);
      }
      varying vec3 vRay;
      void main(){
        vec3 ray=normalize(vRay);
        float altitude=max(ray.z,0.);
        float above=smoothstep(0.,.07,altitude);
        vec3 color=mix(horizon,zenith,1.-exp(-6.5*altitude));
        float sun=clamp(dot(ray,solarDirection),0.,1.);
        // A cool upper sky and a warm low layer separate distant roofs in
        // twilight. Both taper to the same colour as the city at the horizon.
        float band=above*exp(-6.*altitude);
        color+=twilight*band*vec3(.32,.045,.054)*(.3+.7*sun);
        color+=glow*(pow(sun,9.)*.64+pow(sun,190.)*.72)*above;
        if(night && visibility>0.){
          color+=vec3(.64,.78,1.)*stars(ray)*visibility;
        }
        float angle=length(ray-solarDirection);
        float pixel=max(.0003,fwidth(angle));
        float disc=1.-smoothstep(.009-pixel,.009+pixel,angle);
        color=mix(color,night?vec3(.81,.89,1.):vec3(1.,.98,.78),disc*visibility);
        if(cloudCover>0.){
          vec2 p=ray.xy*1.8/(altitude+.08);
          float clouds=.55*noiseAt(p)+.27*noiseAt(p*2.3)+.13*noiseAt(p*5.)+.05*noiseAt(p*11.);
          float density=smoothstep(.62-.48*cloudCover,.87-.28*cloudCover,clouds);
          vec3 cloud=horizon*(.33+clouds)+glow*.18*sun;
          color=mix(color,cloud,density*smoothstep(.0,.11,altitude));
        }else if(!night){
          vec2 p=ray.xy/(altitude+.085);
          float cirrus=.72*noiseAt(p*vec2(.93,3.5))+.28*noiseAt(p*vec2(2.7,8.2));
          color=mix(color,horizon+glow*.18,smoothstep(.55,.88,cirrus)*above*.24);
        }
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }`
  });
  const sky=new T.Mesh(new T.PlaneGeometry(2,2),mat);
  sky.frustumCulled=false;sky.renderOrder=10;
  return sky;
}

// Blend scenery into haze and the sky. Ground distance keeps the clear
// area fixed around the rider, independent of camera angle and zoom.
export function softenHorizon(group:T.Group,focus:T.Vector3,range:number,state:Atmosphere){
  for(const mesh of group.children){
    if(!(mesh instanceof T.Mesh))continue;
    const material:T.Material=mesh.material;
    const compile=material.onBeforeCompile.bind(material);
    const key=material.customProgramCacheKey();
    material.customProgramCacheKey=()=>key+'-ride-horizon';
    material.onBeforeCompile=(shader,renderer)=>{
      compile(shader,renderer);
      shader.uniforms.rideFocus={value:focus};
      shader.uniforms.rideRange={value:range};
      shader.uniforms.rideHorizon=state.horizon;
      shader.uniforms.rideHaze=state.haze;
      shader.uniforms.reflectionTint=state.reflectionTint;
      shader.uniforms.windowLight=state.windowLight;
      shader.vertexShader='uniform vec3 rideFocus; varying vec3 vGroundDelta;\n'+shader.vertexShader.replace(
        '#include <project_vertex>',`
          #include <project_vertex>
          vec4 ridePosition = vec4(transformed,1.);
          #ifdef USE_INSTANCING
            ridePosition = instanceMatrix * ridePosition;
          #endif
          vGroundDelta = (modelMatrix * ridePosition).xyz - rideFocus;`);
      shader.fragmentShader=`
        varying vec3 vGroundDelta;
        uniform float rideRange;
        uniform vec3 rideHorizon;
        uniform float rideHaze;
        uniform float windowLight;
        uniform vec3 reflectionTint;
      `+shader.fragmentShader.replace('#include <opaque_fragment>',`
          #include <opaque_fragment>
          ${material instanceof T.MeshBasicMaterial?'gl_FragColor.rgb*=reflectionTint;':''}
          float groundDistance=length(vGroundDelta.xy);
          float edge=smoothstep(.86,1.,groundDistance/rideRange);
          float mist=groundDistance*rideHaze;
          // Separate successive city blocks even in clear weather. Keep the
          // first 180 m crisp and let tall towers rise above the low haze.
          float lowAir=1.-.62*smoothstep(10.,135.,vGroundDelta.z);
          float depth=smoothstep(180.,1750.,groundDistance)*lowAir;
          float scatter=mix(.29,.48,windowLight)*depth;
          edge=1.-(1.-edge)*(1.-scatter)*exp(-mist*mist);
          gl_FragColor.rgb=mix(gl_FragColor.rgb,rideHorizon,edge);`);
    };
  }
}
