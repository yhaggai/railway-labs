import * as T from 'three';

export const times = {sunrise:'זריחה', day:'יום', sunset:'שקיעה', night:'לילה'};
export const conditions = {clear:'בהיר', cloudy:'מעונן', rain:'גשם', fog:'ערפל'};
export type Time = keyof typeof times;
export type Weather = keyof typeof conditions;

const lighting = {
  sunrise:{horizon:0xffcba5, zenith:0x748ec5, ambient:0xbed7ff, ground:0xffb599, fill:1.32, sun:0xffb16e, power:3.1, windows:.20},
  day:    {horizon:0xc2e6fc, zenith:0x358fe5, ambient:0xd0eaff, ground:0xe2d8c7, fill:1.68, sun:0xffebca, power:3.65, windows:0},
  sunset: {horizon:0xffb685, zenith:0x695e99, ambient:0xccbcf5, ground:0xe7a083, fill:1.25, sun:0xff9855, power:3.4, windows:.28},
  night:  {horizon:0x374769, zenith:0x080f24, ambient:0x829fdc, ground:0x72648f, fill:.52, sun:0x8abaff, power:.42, windows:1}
};
const weather = {
  clear:  {cloud:0, direct:1, haze:0},
  cloudy: {cloud:.72, direct:.22, haze:.00048},
  rain:   {cloud:1, direct:.08, haze:.00105},
  fog:    {cloud:.86, direct:.09, haze:.0035}
};

export function atmosphere(){
  return {
    horizon:{value:new T.Color()}, zenith:{value:new T.Color()},
    solarDirection:{value:new T.Vector3()}, glow:{value:new T.Color()},
    cloudCover:{value:0}, haze:{value:0}, windowLight:{value:0},
    night:{value:false}, twilight:{value:0}, visibility:{value:1},
    reflectionTint:{value:new T.Color()}
  };
}
export type Atmosphere = ReturnType<typeof atmosphere>;

export function setAtmosphere(state:Atmosphere, sky:T.HemisphereLight, sun:T.DirectionalLight,
  time:Time, condition:Weather){
  const light=lighting[time], {cloud,direct,haze}=weather[condition];
  const twilight=time==='sunrise' || time==='sunset';
  const overcast=new T.Color(time==='night'?0x26334b:twilight?0x947d88:0xa8b7c4);
  if(condition==='rain')overcast.multiplyScalar(.57);
  if(condition==='fog')overcast.multiplyScalar(1.36);
  state.horizon.value.set(light.horizon).lerp(overcast,cloud);
  state.zenith.value.set(light.zenith).lerp(overcast.multiplyScalar(.56),cloud);
  // Keep the bright disc aligned with the direction of cast shadows.
  const elevation=twilight?58:time==='night'?168:416;
  state.solarDirection.value.set(time==='sunrise'?489:-489,-235,elevation).normalize();
  state.night.value=time==='night';
  state.twilight.value=twilight?direct:0;
  state.visibility.value=condition==='clear'?1:condition==='cloudy'?.13:0;
  state.glow.value.set(time==='night'?0x344977:twilight?0xff852e:0xa68e76).multiplyScalar(direct);
  state.cloudCover.value=condition==='fog'?.12:cloud;
  state.haze.value=haze;
  state.windowLight.value=light.windows;
  sky.color.set(light.ambient).lerp(new T.Color(0xd2dfec),cloud*.32);
  sky.groundColor.set(light.ground);
  sky.intensity=light.fill*(condition==='rain'?.76:1+cloud*.25);
  sun.color.set(light.sun);
  sun.intensity=light.power*direct;
  // Approximate the light on unlit distant ground and baked window reflections.
  state.reflectionTint.value.copy(sky.color).multiplyScalar(sky.intensity)
    .add(sun.color.clone().multiplyScalar(sun.intensity*state.solarDirection.value.z)).multiplyScalar(1/Math.PI);
  if(time==='day' && condition==='clear')state.reflectionTint.value.set(0xffffff);
}

// Wrap a volume of streaks around the camera. Both ends share the same
// offset so a drop crossing a boundary never stretches across the scene.
export function rainfall(){
  const geometry=new T.BufferGeometry();
  const points=new Float32Array(6000*6);
  for(let i=0;i<points.length;i+=6){
    for(let j=0;j<3;j++)points[i+j]=points[i+j+3]=Math.random()*100;
  }
  geometry.setAttribute('position',new T.BufferAttribute(points,3));
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{elapsed:{value:0}},
    vertexShader:`
      uniform float elapsed;
      varying float alpha;
      void main(){
        vec3 velocity=vec3(3.,1.,-23.)*(.8+.4*fract(position.x));
        vec3 delta=mod(position+velocity*elapsed-cameraPosition+50.,100.)-50.;
        float tail=float(gl_VertexID%2);
        alpha=(.42-.34*tail)*smoothstep(2.,9.,length(delta))*(1.-smoothstep(32.,50.,length(delta)));
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*(delta-velocity*.055*tail),1.);
      }`,
    fragmentShader:`
      varying float alpha;
      void main(){gl_FragColor=vec4(.78,.87,1.,alpha);}`
  });
  const drops=new T.LineSegments(geometry,material);
  drops.frustumCulled=false;
  drops.visible=false;
  return drops;
}
