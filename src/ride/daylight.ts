import * as T from 'three';

export const drawRadius=760;
export const patchStep=85;
export const fadeEnd=drawRadius-patchStep;
export const horizonColor=0xc2e6fc;

// Draw only the uncovered pixels at the far depth. Ray direction comes
// from the live camera so even a rotated or zoomed sky has a level horizon.
export function daylightSky(){
  const mat=new T.ShaderMaterial({
    depthWrite:false,
    uniforms:{horizon:{value:new T.Color(horizonColor)},blue:{value:new T.Color(0x358fe5)}},
    vertexShader:`
      varying vec3 vRay;
      void main(){
        vec3 ray=vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.);
        vRay=(vec4(ray,0.)*viewMatrix).xyz;
        gl_Position=vec4(position.xy,1.,1.);
      }`,
    fragmentShader:`
      uniform vec3 horizon;
      uniform vec3 blue;
      varying vec3 vRay;
      void main(){
        vec3 ray=normalize(vRay);
        float altitude=max(ray.z,0.);
        vec3 color=mix(horizon,blue,1.-exp(-8.*altitude));
        float sun=pow(max(0.,dot(ray,normalize(vec3(-.87,-.42,.74)))),9.);
        color+=vec3(.38,.29,.18)*sun*smoothstep(0.,.25,altitude);
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }`
  });
  const sky=new T.Mesh(new T.PlaneGeometry(2,2),mat);
  sky.frustumCulled=false;sky.renderOrder=10;
  return sky;
}

// Depth fog alone exposes the edge of the map at oblique angles and in
// overhead view. Fade radially around the passenger as well, even just
// before moving to a new patch. Preserve each material's own shader hook.
export function softenHorizon(group:T.Group,focus:T.Vector3){
  for(const mesh of group.children){
    if(!(mesh instanceof T.Mesh)||mesh instanceof T.InstancedMesh)continue;
    const material:T.Material=mesh.material;
    const compile=material.onBeforeCompile.bind(material);
    const key=material.customProgramCacheKey();
    material.customProgramCacheKey=()=>key+'-ride-horizon';
    material.onBeforeCompile=(shader,renderer)=>{
      compile(shader,renderer);
      shader.uniforms.rideFocus={value:focus};
      shader.vertexShader='uniform vec3 rideFocus; varying vec2 vGroundDelta;\n'+shader.vertexShader.replace(
        '#include <fog_vertex>',`
          #include <fog_vertex>
          vGroundDelta = position.xy + modelMatrix[3].xy - rideFocus.xy;`);
      shader.fragmentShader='varying vec2 vGroundDelta;\n'+shader.fragmentShader.replace(
        '#include <fog_fragment>',`
          #include <fog_fragment>
          float edge=smoothstep(405.,${fadeEnd.toFixed(1)},length(vGroundDelta));
          gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,edge);`);
    };
  }
}
