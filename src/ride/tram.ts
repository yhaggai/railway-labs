import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {passage,type Railway} from './geometry.ts';
import type {Route} from '../routes.ts';
import type {Atmosphere} from './atmosphere.ts';
import {paintedTrack} from './railPaint.ts';
import {extent} from './ground.ts';
import {lightMaterial} from './streetlights.ts';
import {Batch} from './models.ts';

const white=0xf4f3ed,glass=0x13283a,metal=0xabb2b6,black=0x252830,red=0xb32934;
const lengths=[8,5.9,5.78,5.9,8];
const joint=.30;
const halfUnit=17.39;

// One vertex-coloured mesh per rigid section. Local +X points towards the cab.
function section(length:number,cab:boolean,pantograph:boolean){
  const parts:T.BufferGeometry[]=[];
  const surfaceType=(colour:number)=>colour===glass?1:colour===0xfffadc?2:0;
  function paint(geometry:T.BufferGeometry,colour:number){
    const count=geometry.getAttribute('position').count;
    const colors=new T.BufferAttribute(new Float32Array(count*3),3);
    const c=new T.Color(colour);
    for(let i=0;i<count;i++)colors.setXYZ(i,c.r,c.g,c.b);
    geometry.setAttribute('color',colors);
    const finish=surfaceType(colour);
    geometry.setAttribute('finish',new T.BufferAttribute(new Float32Array(count).fill(finish),1));
    parts.push(geometry);
  }
  function box(colour:number,x:number,y:number,z:number,l:number,w:number,h:number,r=0){
    const shape=r?new RoundedBoxGeometry(l,w,h,2,r):new T.BoxGeometry(l,w,h).toNonIndexed();
    paint(shape.translate(x,y,z),colour);
  }
  const end=length/2;
  const bodyLength=length-(cab?1.75:0);
  const middle=(bodyLength-length)/2;
  box(black,middle,0,.33,bodyLength-.08,2.39,.42);
  box(white,middle,0,1.81,bodyLength,2.65,3.04,.16);
  box(white,middle,0,3.16,bodyLength-.05,2.57,.51,.22);
  box(metal,middle,0,3.43,bodyLength-.9,1.82,.09);
  for(const side of [-1,1]){
    const door=middle-(cab?1.94:0);
    // Leave a painted pillar between each door and the adjacent glazing.
    for(const half of [-1,1]){
      const leaf=door+half*.365;
      box(black,leaf,side*1.334,1.51,.72,.04,2.29);
      box(glass,leaf,side*1.36,1.55,.635,.02,2.06);
      box(metal,leaf,side*1.36,.41,.68,.02,.055);
      box(0x585c61,leaf,side*1.375,2.32,.62,.012,.021);
    }
    function windowBay(left:number,right:number){
      const width=right-left;
      if(width<.4)return;
      const panes=Math.ceil(width/2.15);
      box(black,(left+right)/2,side*1.329,1.96,width,.025,1.39);
      for(let i=0;i<panes;i++){
        const x=left+(i+.5)*width/panes;
        box(glass,x,side*1.348,1.96,width/panes-.045,.018,1.32);
        box(black,x,side*1.36,2.39,width/panes-.03,.01,.023);
      }
      box(metal,(left+right)/2,side*1.33,.91,width,.016,.018);
    }
    windowBay(-end+.19,door-.84);
    windowBay(door+.84,middle+bodyLength/2-(cab?.42:.19));
    if(cab){
      box(0x929598,end-1.95,side*1.326,1.74,.018,.01,2.72);
      box(black,end-2.12,side*1.344,2.83,.10,.065,.13,.03);
    }
    for(let i=0;i<19;i++){
      box(0x51585e,middle+(i-9)*.13,side*1.31,3.115,.046,.048,.29);
    }
    box(0x9da0a0,middle,side*1.326,.93,bodyLength-.45,.01,.018);
  }
  if(!cab){
    box(metal,0,0,3.56,2.46,1.54,.23,.07);
    for(let i=-5;i<=5;i++)box(0x565b61,i*.17,0,3.68,.075,1.28,.02);
  }
  if(pantograph){
    for(const side of [-1,1]){
      for(const [x,z,angle] of [[-.48,4.02,.69],[-.35,4.86,-.56]]){
        const bar=new T.BoxGeometry(1.58,.056,.065).toNonIndexed();
        paint(bar.rotateY(angle).translate(x,side*.43,z),red);
      }
    }
    box(black,.32,0,5.29,.17,1.9,.08);
  }
  if(cab){
    // Loft the wraparound windscreen and the sloping white fairing on a
    // half ellipse. The nose recedes towards the roof in the supplied photo.
    // Each row describes height, setback, half width and the drop at the
    // sides of the arched windscreen. The lamps share the shell surface.
    const rings=[
      [.23,.16,1.18,0],[.28,.07,1.26,0],[.41,.01,1.31,0],
      [.74,0,1.325,0],[.755,0,1.325,0],[1.04,.028,1.325,0],
      [1.073,.032,1.325,0],[1.13,.04,1.325,0],[1.18,.05,1.325,0],
      [1.235,.061,1.325,0],[1.32,.08,1.325,0],[1.35,.087,1.325,0],
      [1.38,.094,1.325,0],[1.425,.105,1.325,0],[1.46,.114,1.325,0],
      [2.14,.29,1.324,.045],[2.62,.49,1.32,.12],[2.89,.67,1.31,.19],
      [3.04,.82,1.29,.25],[3.075,.86,1.285,.25],[3.21,1.01,1.26,.14],
      [3.32,1.22,1.18,.07],[3.39,1.46,1.03,.02],[3.41,1.75,.96,0]
    ];
    const seam=end-1.75;
    const steps=64;
    function cabPoint(row:number,i:number){
      const [z,recess,width,drop]=rings[row];
      // Curve the glass border into the roof without stepping the paint.
      const d=i-steps/2;
      const inset=row===17?.6:row===18?2.2:row===19?2.7:0;
      const weight=Math.max(0,1-Math.abs(Math.abs(d)-28)/4);
      const a=(d-Math.sign(d)*inset*weight)*Math.PI/steps;
      const c=Math.cos(a),s=Math.sin(a);
      return new T.Vector3(seam+(1.75-recess)*c*(1+.38*s*s),
        width*s*(1+.23*c*c),z-drop*s**4);
    }
    function finish(row:number,d:number){
      if(d>29)return white;
      if(row===3)return 0xc3c2bd;
      if(row===5)return red;
      if(row>=6 && row<13){
        if(d>=13 && d<26 && row>=7 && row<12){
          if(row===10 && d<24)return red;
          if(row===8 && d>=15 && d<21)return 0xfffadc;
          return 0x10151b;
        }
        return metal;
      }
      if(row>=13 && row<=18){
        if(d>28)return white;
        if(row===13 || row===18 || (d>12 && d<13))return 0x11191e;
        return glass;
      }
      return white;
    }
    const skin=new T.PlaneGeometry(1,1,steps,rings.length-1);
    const positions=skin.getAttribute('position');
    // PlaneGeometry runs from top to bottom, preserving outward winding.
    for(let j=0;j<rings.length;j++)for(let i=0;i<=steps;i++){
      const v=cabPoint(rings.length-1-j,i);
      positions.setXYZ(j*(steps+1)+i,v.x,v.y,v.z);
    }
    skin.computeVertexNormals();
    const shell=skin.toNonIndexed();
    skin.dispose();
    paint(shell,white);
    const tint=new T.Color();
    for(let j=0;j<rings.length-1;j++)for(let i=0;i<steps;i++){
      const colour=finish(rings.length-2-j,Math.abs(i+.5-steps/2));
      tint.setHex(colour);
      for(let k=0;k<6;k++){
        const index=(j*steps+i)*6+k;
        shell.getAttribute('color').setXYZ(index,tint.r,tint.g,tint.b);
        shell.getAttribute('finish').setX(index,surfaceType(colour));
      }
    }
  }
  const geometry=mergeGeometries(parts);
  for(const part of parts)part.dispose();
  return geometry;
}

export function tram(state:Atmosphere){
  const group=new T.Group();
  const shell=new T.MeshPhongMaterial({vertexColors:true,shininess:46,specular:0x555b61});
  const ground=new T.Uniform<T.Texture|null>(null);
  const blocks=new T.Uniform<T.Texture|null>(null);
  const origin=new T.Uniform(new T.Vector2());
  shell.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{ground,blocks,origin,skyTint:state.horizon,
      reflectionTint:state.reflectionTint,windowLight:state.windowLight});
    shader.vertexShader=`
      attribute float finish;
      varying float surfaceType;
      varying vec3 site;
      varying vec3 localPoint;
    `+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      surfaceType=finish;
      site=(modelMatrix*vec4(position,1.)).xyz;
      localPoint=position;
    `);
    shader.fragmentShader=`
      varying float surfaceType;
      varying vec3 site;
      varying vec3 localPoint;
      uniform sampler2D blocks,ground;
      uniform vec2 origin;
      uniform vec3 skyTint,reflectionTint;
      uniform float windowLight;
      // Trace the same block-height map used by the glass towers. Only
      // fragments on the windows need to look up the reflected street.
      vec3 streetReflection(vec3 ray){
        float travel=1.;
        for(int i=0;i<12;i++){
          vec3 p=site+travel*ray;
          vec2 coords=(p.xy-origin)/${extent.toFixed(1)}+.5;
          if(p.z<=0.)return textureLod(ground,coords,1.).rgb*reflectionTint;
          vec2 block=textureLod(blocks,coords,0.).rg;
          if(p.z<block.r*255.){
            vec2 bay=fract(vec2((p.x+p.y)/3.7,p.z/3.15));
            float glazing=step(.15,bay.x)*step(.32,bay.y);
            return mix(vec3(.75,.70,.63),vec3(.06,.14,.21),glazing)
              *(.4+.5*block.g)*reflectionTint;
          }
          travel=travel*1.4+1.2;
        }
        return mix(skyTint,vec3(.03,.13,.23)*reflectionTint,smoothstep(0.,.8,ray.z));
      }
    `+shader.fragmentShader.replace('#include <opaque_fragment>',`
      float below=1.-smoothstep(-3.,.1,site.z);
      outgoingLight=mix(outgoingLight,diffuseColor.rgb*vec3(.52,.53,.55),below);
      if(surfaceType>1.5){
        outgoingLight=vec3(1.,.95,.78);
      }else if(surfaceType>.5){
        vec3 N=inverseTransformDirection(normal,viewMatrix);
        vec3 V=normalize(cameraPosition-site);
        vec3 reflected=streetReflection(reflect(-V,N));
        float grazing=pow(1.-max(dot(V,N),0.),3.);
        float cabin=step(1.319,abs(localPoint.y));
        float ceiling=smoothstep(1.45,2.62,localPoint.z);
        vec3 interior=vec3(.90,.72,.47)*max(windowLight,below)*cabin*(.08+.5*ceiling);
        outgoingLight=outgoingLight*.26+reflected*(.125+.39*grazing)+interior;
      }
      #include <opaque_fragment>
    `);
  };
  const rib=new T.MeshLambertMaterial({color:0x34373c});
  const bellows=new RoundedBoxGeometry(.47,2.52,3.02,1,.11);
  const folds=[bellows];
  for(let i=-2;i<=2;i++)folds.push(new RoundedBoxGeometry(.033,2.60,3.07,1,.015).translate(i*.059,0,0));
  const jointShell=mergeGeometries(folds);
  folds.forEach(f=>f.dispose());
  const bodies=lengths.slice(0,3).map((l,i)=>section(l,i===0,i===2));
  // The city shadow map is cached while moving. A soft contact patch
  // follows each body so the train never leaves a baked shadow behind.
  const shadow=new T.InstancedMesh(new T.PlaneGeometry(),new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`
      varying vec2 coord;
      void main(){
        coord=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 coord;
      void main(){
        float edge=smoothstep(.57,1.,abs(coord.y));
        gl_FragColor=vec4(.022,.032,.046,.66*(1.-edge));
      }`
  }),10);
  shadow.frustumCulled=false;
  shadow.instanceMatrix.setUsage(T.DynamicDrawUsage);
  group.add(shadow);
  const transform=new T.Matrix4();
  const parts:{mesh:T.Mesh;offset:number;flip:boolean;span:number}[]=[];
  function add(mesh:T.Mesh,offset:number,flip:boolean,span:number){
    mesh.receiveShadow=true;
    group.add(mesh);
    parts.push({mesh,offset,flip,span});
  }
  for(const center of [-halfUnit-.22,halfUnit+.22]){
    let start=center-halfUnit;
    for(const [i,length] of lengths.entries()){
      const geometry=bodies[Math.min(i,4-i)];
      add(new T.Mesh(geometry,shell),start+length/2,i<2,length);
      start+=length;
      if(i<4)add(new T.Mesh(jointShell,rib),start+joint/2,false,1);
      start+=joint;
    }
  }
  add(new T.Mesh(new T.BoxGeometry(1.2,.52,.36),rib),0,false,1);
  function setSurroundings(patch:{ground:T.Texture;blocks:T.Texture;origin:T.Vector2}){
    ground.value=patch.ground;
    blocks.value=patch.blocks;
    origin.value.copy(patch.origin);
  }
  return {group,setSurroundings,update(rail:Railway,m:number,night:number){
    shell.emissive.setRGB(.018*night,.022*night,.025*night);
    shadow.count=0;
    for(const {mesh,offset,flip,span} of parts){
      const position=m+offset;
      mesh.visible=rail.depth(position)>0||!rail.underground(position);
      if(!mesh.visible)continue;
      const {p,angle}=rail.runningPose(position,span);
      mesh.position.copy(p);
      mesh.position.z=(offset===0?.81:.16)-rail.depth(position);
      const pitch=rail.slope(position,span)*(flip?1:-1);
      mesh.rotation.set(0,pitch,angle+Math.PI/2+(flip?Math.PI:0),'ZYX');
      if(span>1){
        transform.makeRotationFromEuler(mesh.rotation).scale(new T.Vector3(span+.32,4.15,1));
        shadow.setMatrixAt(shadow.count++,transform.setPosition(p.x,p.y,.18-rail.depth(position)));
      }
    }
    shadow.instanceMatrix.needsUpdate=true;
  }};
}

export function lineFurniture(group:T.Group,rail:Railway,route:Route,m:number,
  state:Atmosphere,focus:T.Vector3,range:number){
  const track=new Batch(),pools=new Batch(),lamps=new Batch();
  const first=Math.max(-40,Math.floor((m-500)/4)*4);
  const last=Math.min(route.track.length+40,m+500);
  for(let d=first;d<last;d+=4){
    const east=rail.eastOfStation(d);
    if((east>=passage.west+2&&east<=passage.east-2)||rail.underground(d))continue;
    const {p,angle}=rail.runningPose(d,4);
    const a=angle+Math.PI/2;
    track.add(paintedTrack(p.x,p.y)?0xc45e50:0x928f86,p.x,p.y,.048,4.08,3.24,.09,a);
    for(const side of [-1,1]){
      const x=p.x+side*.72*Math.cos(angle),y=p.y+side*.72*Math.sin(angle);
      track.add(0x393934,x,y,.10,4.06,.26,.05,a);
      track.add(0xb8bbc0,x,y,.14,4.04,.103,.05,a);
    }
    if(d%32===0&&rail.lane(d+32)===0){
      const x=Math.cos(angle),y=Math.sin(angle);
      track.add(0x50585d,p.x-2.5*x,p.y-2.5*y,3.12,.12,.12,6.24,a);
      track.add(0x50585d,p.x-1.08*x,p.y-1.08*y,5.57,.09,3.0,.09,a);
      const next=rail.at(d+32);
      const bearing=Math.atan2(next.y-p.y,next.x-p.x);
      track.add(0x403833,(p.x+next.x)/2,(p.y+next.y)/2,5.49,p.distanceTo(next),.035,.035,bearing);
    }
  }
  for(const stop of route.stops){
    const s=stop.position.meters;
    if(s===rail.station||Math.abs(s-m)>460||rail.underground(s))continue;
    for(let i=-36;i<=36;i+=4){
      const {p,angle}=rail.pose(s+i,4);
      const a=angle+Math.PI/2;
      function slab(color:number,offset:number,z:number,width:number,height:number,length=4.04){
        track.add(color,p.x+offset*Math.cos(angle),p.y+offset*Math.sin(angle),z,length,width,height,a);
      }
      slab(0xd3cbbf,3.05,.245,2.94,.49);
      slab(0xffcf56,1.88,.51,.21,.035);
      slab(0xaaa69e,3.05,.496,2.92,.012,.035);
      if(Math.abs(i)<17){
        slab(0x435563,4.16,1.96,.13,3.05,.14);
        slab(0x435563,3.27,3.47,2.65,.14);
        slab(0xc3d0d4,3.27,3.57,2.53,.07);
        slab(0xb22a37,1.96,3.46,.07,.18);
        slab(0x24323b,3.28,3.35,2.58,.14,.12);
        slab(0xffedcf,2.74,3.27,.10,.045,2.35);
        if(i%8===0){
          const x=Math.cos(angle),y=Math.sin(angle);
          pools.add(0xffffff,p.x+2.9*x,p.y+2.9*y,.54,12,4.65,1,a);
          lamps.add(0xffe8c4,p.x+2.74*x,p.y+2.74*y,3.23,1,1,1);
          slab(0x565c60,3.81,.75,.42,.52,.18);
          slab(0x805640,3.81,1.03,.52,.09,2.42);
          slab(0x805640,4.06,1.29,.08,.41,2.42);
        }
      }
    }
  }
  if(track.items.length)track.build(group);
  if(lamps.items.length){
    const lighting=new T.Group();
    group.add(lighting);
    for(const batch of [pools,lamps]){
      const material=lightMaterial(state,focus,range,batch===pools?'POOL':'LAMP');
      const mesh=batch.build(lighting,new T.PlaneGeometry(),material);
      mesh.castShadow=mesh.receiveShadow=false;
    }
  }
}
