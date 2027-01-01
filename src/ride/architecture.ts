import * as T from 'three';
import {type Feature,inside} from './geodata.ts';
import {Batch} from './models.ts';
import {extent} from './ground.ts';

// A deterministic set of window bays. Their scale is in storeys, even on
// cylindrical towers with short polygon edges.
function bays(style:number){
  const c=document.createElement('canvas');c.width=c.height=768;
  const ctx=c.getContext('2d')!;
  const rect=(paint:string,x:number,y:number,w:number,h:number)=>{
    ctx.fillStyle=paint;ctx.fillRect(x,y,w,h);
  };
  const tower=style<2;
  let s=3127;
  const rand=()=>((s=Math.imul(1664525,s)+1013904223>>>0)/4294967296);
  rect(tower?'#83929c':'#f4f0e8',0,0,c.width,c.height);
  for(let y=0;y<c.height;y+=64)for(let x=0;x<c.width;x+=64){
    if(tower){
      const panel=style===1;
      rect(panel?'#b2b8ba':'#455765',x,y,64,64);
      rect('#263744',x+1,y+2,62,panel?46:57);
      const light=rand();
      const shade=light<.04?'#d6c4a3':light<.33?'#74878e':light<.67?'#657886':'#516671';
      rect(shade,x+2,y+3,60,panel?43:54);
      rect('#233a4c68',x+2,y+4,60,6);
      if(light>.55)rect('#d7d9d242',x+2,y+3,60,rand()*28);
      rect('#203442',x+30,y+2,4,panel?46:56);
      rect('#e3e9e7',x+31,y,1,58);
      rect('#d4dadd',x,y,panel?4:1.8,64);
      rect('#353e48',x,y+58,64,5);
      rect('#f1ebd6',x,y+55,64,panel?4:1.5);
      if(panel)rect('#687379',x,y+48,64,2);
    }else{
      const shade=rand();
      rect('rgba(135,112,96,'+rand()*.15+')',x,y,64,64);
      rect('#968d83',x+9,y+12,46,35);rect('#474748',x+11,y+14,43,31);
      rect(shade<.45?'#40535e':'#768a90',x+12,y+16,41,28);
      rect('#27293088',x+12,y+16,41,6);
      if(shade>.66)rect('#c2c9c6',x+12,y+16,13,28);
      rect('#f2efe3',x+31,y+14,2,31);
      if(shade<.3){
        const h=shade<.15?28:15;
        rect('#eee9dd',x+11,y+14,43,h);
        for(let b=1;b<h;b+=3)rect('#b5aea0',x+11,y+14+b,43,1);
      }
      rect('#48443e66',x+6,y+45,52,5);
      rect('#fffef7',x+6,y+44,52,2);
      if(style===3){
        rect('#6f675c',x,y+58,64,5);rect('#fffef4',x,y+53,64,5);
        rect('#415661ac',x+1,y+38,62,15);rect('#4d5455',x,y+36,64,2);
        for(let b=1;b<64;b+=15)rect('#616764',x+b,y+36,1.7,17);
      }
    }
  }
  return c;
}
const patterns:HTMLCanvasElement[]=[];
function wallMaterial(style:number,streets:T.Texture,blocks:T.Texture,origin:T.Vector2){
  const map=new T.CanvasTexture(patterns[style]??=bays(style));
  map.colorSpace=T.SRGBColorSpace;
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.anisotropy=4;
  const material=new T.MeshLambertMaterial({side:T.DoubleSide,map,vertexColors:true});
  if(style>=2)return material;
  // Reflect the street texture at the ray's ground intersection, with small
  // deviations per glazing panel. Blend to the sky near grazing angles.
  material.customProgramCacheKey=()=>'ride-glass';
  material.onBeforeCompile=shader=>{
    shader.uniforms.blocks={value:blocks};
    shader.uniforms.streets={value:streets};
    shader.uniforms.patchCenter={value:origin};
    shader.vertexShader='varying vec3 vSite;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n vSite = position;');
    shader.fragmentShader='varying vec3 vSite; uniform vec2 patchCenter; uniform sampler2D streets; uniform sampler2D blocks;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',`
        vec3 N = inverseTransformDirection(normal,viewMatrix);
        vec3 V = normalize(cameraPosition-vSite);
        vec3 ray = reflect(-V,N);
        float fresnel = pow(1.0-clamp(dot(N,V),0.0,1.0),4.0);
        vec2 pane = floor(vMapUv*vec2(24.0,12.0));
        float jitter = fract(sin(dot(pane,vec2(1.57,17.65)))*777.3);
        ray.xy += (jitter-.5)*.038;
        float d = vSite.z/max(-ray.z,.075);
        vec2 uv = .5+(vSite.xy-patchCenter+ray.xy*d)/${extent.toFixed(1)};
        vec3 below = texture2D(streets,clamp(uv,.01,.99),.9).rgb;
        // March only over the glass pixels, across nearby roofs. A coarse
        // sample suffices because curtain wall panels have slightly different normals.
        float travel = 3.0;
        float hit = 0.;
        for (int i=0;i<12;i++){
          if(travel>=d)break;
          vec3 p = vSite + ray*travel;
          vec2 local = .5+(p.xy-patchCenter)/${extent.toFixed(1)};
          if(any(greaterThan(abs(local-.5),vec2(.5))))break;
          vec2 block = texture2D(blocks,local).rg;
          float height = block.r*255.;
          if(p.z < height && p.z>0.){
            vec2 st = vec2((p.x+.7*p.y)/3.7,p.z/3.35);
            float pane = smoothstep(.16,.21,fract(st.x))*smoothstep(.20,.25,fract(st.y));
            below = mix(vec3(.39,.42,.45),vec3(.085,.14,.20),pane)*(.55+block.g*.8);
            if(p.z > height-travel*.18)below=vec3(.56,.51,.44);
            hit=1.;
            break;
          }
          travel=travel*1.32+2.;
        }
        float haze = smoothstep(0.0,235.0,d)*(1.0-.7*hit);
        float altitude = smoothstep(4.0,130.0,vSite.z);
        float west = max(0.0,dot(normalize(ray.xy),normalize(vec2(-1.0,-.55))));
        vec3 horizon = mix(vec3(.37,.63,.88),vec3(1.0,.67,.32),pow(west,5.0));
        vec3 reflection = mix(below*vec3(.48,.74,.97),horizon,(.08+.63*haze)*(.32+.68*altitude));
        float glint = pow(max(dot(ray,normalize(vec3(-1.,-.55,.44))),0.),55.);
        outgoingLight = outgoingLight*(.60+.14*jitter) + reflection*(.49+.36*fresnel)*(.62+.38*altitude)
           + vec3(1.,.70,.30)*glint;
        #include <opaque_fragment>`);
  };
  return material;
}

function surfaces(){
  const verts:number[]=[],uv:number[]=[],colors:number[]=[];
  return {
    point(p:T.Vector2,z:number,u:number,v:number,col:T.Color,light=1){
      verts.push(p.x,p.y,z);uv.push(u,v);colors.push(col.r*light,col.g*light,col.b*light);
    },
    draw(group:T.Group,mat:T.Material){
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));
      geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
      geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      geo.computeVertexNormals();
      const mesh=new T.Mesh(geo,mat);
      mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);
    }
  };
}
export function buildings(group:T.Group,features:Feature[],origin:T.Vector2,ground:T.Texture,blocks:T.Texture,pavement:ImageBitmap|null){
  const walls=Array.from({length:4},surfaces),flat=surfaces();
  const equipment=new Batch();
  for(const f of features){
    const {points,center:p,size:h,seed}=f;
    const near=p.distanceTo(origin)<245;
    const tower=h>37;
    const style=tower?(h>=145||seed%3===0?1:0):seed%2+2;
    const tone=new T.Color(tower?[0xacc7e0,0xc0d5e4,0xe3ebf0,0x93c7d0,0xf4ede1][seed%5]:
      [0xfff5ea,0xe9e8df,0xe4cfb7,0xfffcf9,0xe2e9ec,0xd8ccbc][seed%6]);
    const roofTint=new T.Color([0xb3b0a9,0xe2dfda,0xbcb8ab,0xc3c1bb,0x92989a][seed%5]);
    if(pavement)roofTint.multiply(new T.Color().setRGB(3.9,5.3,8.2));
    for(const tri of T.ShapeUtils.triangulateShape(points.slice(),[])){
      for(const i of tri)flat.point(points[i],h,points[i].x/25,points[i].y/25,roofTint);
    }
    const wall=walls[style];
    const v=Math.max(1,Math.round(h/(tower?3.68:3.18)))/12;
    let offset=0;
    for(let i=0;i<points.length;i++){
      const a=points[i],b=points[(i+1)%points.length],len=a.distanceTo(b);
      const u=Math.max(1,Math.round(len/(tower?2.65:3.38)))/12;
      // Occlusion along the lower storeys fades with height.
      const shadeHeight=Math.min(10,h*.65);
      for(const [lo,hi,brightness] of [[0,shadeHeight,.43],[shadeHeight,h,.88]]){
        for(const j of [0,1,2,2,1,3]){
          const z=j>1?hi:lo;
          wall.point(j%2?b:a,z,offset+(j%2?u:0),v*z/h,tone,j>1?(hi===h?1:.88):brightness);
        }
      }
      offset+=u;
      if(!near||len<2)continue;
      const angle=Math.atan2(b.y-a.y,b.x-a.x);
      const x=(a.x+b.x)/2,y=(a.y+b.y)/2;
      equipment.add(tower?0xc6cbcd:0xede9db,x,y,h+.33,len+.1,.33,.76,angle);
      if(style===3&&len>9&&h>=8&&p.distanceTo(origin)<145){
        // Projecting balcony slabs, with the glazing set back from the edge.
        const outward=T.ShapeUtils.isClockWise(points)?1:-1;
        const dx=-Math.sin(angle)*outward,dy=Math.cos(angle)*outward;
        const width=Math.min(len*.7,12);
        const floors=Math.round(h/3.18);
        for(let floor=1;floor<floors;floor++){
          const z=h*floor/floors;
          equipment.add(0xdedcd4,x+.72*dx,y+.72*dy,z,width,1.56,.28,angle);
          equipment.add(0x768a91,x+1.47*dx,y+1.47*dy,z+.56,width,.09,.9,angle);
        }
      }
      if(tower){
        equipment.add(0xc1c5c5,x,y,h-1,len+.1,.4,1.3,angle);
        if(h>105)equipment.add(0x626f7a,x,y,h-2.1,len+.1,.3,.8,angle);
      }
    }
    if(!near||f.radius<5.5)continue;
    if(f.radius>9&&inside(points,p.x,p.y)&&inside(points,p.x+2,p.y+2)){
      // Typical rooftop stairwell and lift overrun.
      const angle=Math.atan2(points[1].y-points[0].y,points[1].x-points[0].x);
      const span=tower?10:4.6,top=tower?4.4:2.65;
      equipment.add(0xc3c0b7,p.x,p.y,h+top/2,span,span*.74,top,angle);
      equipment.add(0xe0ded8,p.x,p.y,h+top,span+.32,span*.74+.32,.25,angle);
    }
    // Scatter mechanical plant and solar heaters inside the footprint.
    const size=f.box.getSize(new T.Vector2());
    for(let j=0;j<Math.min(28,Math.ceil(size.x*size.y/145));j++){
      const x=p.x+size.x*.72*(Math.sin(seed*8+j*71.23)*.5);
      const y=p.y+size.y*.72*(Math.sin(seed*19+j*13.412)*.5);
      if(!inside(points,x,y)||!inside(points,x+1.8,y+1.4)||!inside(points,x-1.8,y-1.4))continue;
      if(tower||(seed+j)%5===0){
        equipment.add(0x73787a,x,y,h+.2,3.9,2.8,.44);
        equipment.add(0xd0d1ce,x,y,h+.8,3.4,2.35,1.36);
        for(const side of [-.78,.78])equipment.add(0x545961,x+side,y,h+1.51,1.1,1.1,.12);
      }else{
        equipment.add(0x415c71,x,y,h+.25,1.47,2.3,.4);
        equipment.add(0xefede6,x+1.1,y,h+.54,.65,1.4,1.03);
      }
    }
  }
  walls.forEach((w,i)=>w.draw(group,wallMaterial(i,ground,blocks,origin)));
  const map=pavement&&new T.Texture(pavement);
  if(map){
    map.colorSpace=T.SRGBColorSpace;map.wrapS=map.wrapT=T.RepeatWrapping;
    map.needsUpdate=true;
  }
  flat.draw(group,new T.MeshLambertMaterial({map,vertexColors:true,side:T.DoubleSide}));
  equipment.build(group);
}
