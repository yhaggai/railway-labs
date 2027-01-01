import * as T from 'three';
import {type City,type Feature,inside} from './geodata.ts';
import {facade,facadeLayout,panels} from './facades.ts';
import {Batch} from './models.ts';
import {extent} from './ground.ts';

function wallMaterial(atlas:City['facades'],streets:T.Texture,blocks:T.Texture,origin:T.Vector2){
  const material=new T.MeshLambertMaterial({vertexColors:true,shadowSide:T.DoubleSide});
  material.onBeforeCompile=shader=>{
    shader.uniforms.facades={value:atlas.map};
    shader.uniforms.panes={value:atlas.generated?panels.map(p=>p.count):[16,16,16,16]};
    shader.uniforms.detailed=atlas.detailed;
    shader.uniforms.blocks={value:blocks};
    shader.uniforms.streets={value:streets};
    shader.uniforms.patchCenter={value:origin};
    shader.vertexShader=`
      attribute float facadeIndex;
      varying vec3 vSite;
      varying vec3 vBay;
    `+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vSite = position;
      vBay = vec3(uv, facadeIndex);
    `);
    shader.fragmentShader=`
      varying vec3 vSite;
      varying vec3 vBay;
      uniform vec4 panes;
      uniform vec2 patchCenter;
      uniform sampler2D streets;
      uniform sampler2D blocks;
      uniform highp sampler2DArray facades;
      uniform bool detailed;
      const float span = ${extent.toFixed(1)};

      // Follow a reflected ray through the local height field. Ground and
      // neighbours move with the camera without a second scene render.
      vec3 surroundings(vec3 ray, float distanceToGround, out float hit) {
        hit = 0.;
        vec2 start = (vSite.xy - patchCenter)/span + .5;
        vec2 duv = ray.xy/span;
        float travel = 4.;
        for (int i=0;i<8;i++){
          if(travel >= distanceToGround) break;
          vec2 local = start + duv*travel;
          if(any(greaterThan(abs(local-.5),vec2(.5)))) break;
          vec2 block = textureLod(blocks,local,0.).rg;
          float z = vSite.z+ray.z*travel;
          float height = block.r*255.;
          if(z < height && z>0.){
            hit = 1.;
            if(z > height-travel*.18) return vec3(.50,.46,.41);
            vec2 point = vSite.xy + ray.xy*travel;
            vec2 window = fract(vec2((point.x+.7*point.y)/3.7,z/3.35));
            float pane = smoothstep(.10,.22,window.x)*smoothstep(.12,.25,window.y);
            return mix(vec3(.41,.45,.5),vec3(.06,.13,.18),pane)*(.56+block.g*.74);
          }
          travel = travel*(detailed?1.64:2.25)+2.;
        }
        vec2 uv = clamp(start + duv*distanceToGround,.01,.99);
        return textureLod(streets,uv,1.).rgb;
      }
    `+shader.fragmentShader.replace('#include <map_fragment>',`
        vec4 bay = texture(facades, vBay, -.36);
        diffuseColor.rgb *= bay.rgb;
      `).replace('#include <opaque_fragment>',`
        // Reflectivity lives in the spare alpha channel. A filtered coverage
        // value keeps thin window frames from flickering as the train moves.
        vec2 cell = vBay.xy*vec2(panes[int(vBay.z+.5)],4.);
        float detail = 1.-smoothstep(.25,1.,length(fwidth(cell)));
        if (bay.a>.025) {
          vec3 N = inverseTransformDirection(normal,viewMatrix);
          vec3 V = normalize(cameraPosition-vSite);
          vec3 ray = reflect(-V,N);
          float f = 1.-clamp(dot(N,V),0.,1.);
          float fresnel = f*f*f*f;
          float jitter = (fract(sin(dot(floor(cell),vec2(1.57,17.65)))*777.3)-.5)*detail;
          ray.xy += jitter*.028;
          float d = vSite.z/max(-ray.z,.075);
          float altitude = smoothstep(4.,135.,vSite.z);
          float west = max(0.,dot(normalize(ray.xy),normalize(vec2(-1.,-.55))));
          vec3 sky = mix(vec3(.38,.67,.94),vec3(1.,.69,.38),pow(west,5.));
          float glint = pow(max(dot(ray,normalize(vec3(-1.,-.55,.44))),0.),56.);
          // Recessed residential panes mainly catch the sky. Gradually
          // soften office reflections at the edge of the height field.
          vec3 reflection = sky*(.16 + .25*fresnel + .12*altitude);
          float nearField = 1.-smoothstep(.30*span,.49*span,length(vSite.xy-patchCenter));
          if(vBay.z<1.5 && nearField>0.){
            float hit = 0.;
            vec3 below = surroundings(ray,d,hit);
            float haze = smoothstep(0.,235.,d)*(1.-.76*hit);
            vec3 street = mix(below*vec3(.44,.75,1.),sky,(.085+.65*haze)*(.32+.68*altitude));
            reflection = mix(reflection,street,nearField);
          }
          float strength = (.80+.42*fresnel)*(.66+.34*altitude);
          vec3 litGlass = outgoingLight*(.51+.16*jitter) + reflection*strength*reflectionTint
            + vec3(1.,.74,.38)*glint*reflectionTint;
          if(windowLight>0.){
            // Seed by bay and floor so lit rooms stay fixed during camera motion.
            float room=fract(sin(dot(floor(cell),vec2(23.17,73.63)))*4375.3);
            float lamps=mix(.09,smoothstep(.68,.72,room),detail);
            litGlass+=vec3(1.,.59,.24)*lamps*windowLight*(.45+bay.r);
          }
          outgoingLight = mix(outgoingLight,litGlass,sqrt(bay.a));
        }
        #include <opaque_fragment>`);
  };
  return material;
}

function surfaces(){
  const layers:number[]=[];
  const verts:number[]=[],uv:number[]=[],colors:number[]=[];
  return {
    point(p:T.Vector2,z:number,u:number,v:number,col:T.Color,light=1,style?:number){
      if(style!==undefined)layers.push(style);
      verts.push(p.x,p.y,z);uv.push(u,v);colors.push(col.r*light,col.g*light,col.b*light);
    },
    draw(group:T.Group,mat:T.Material){
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));
      geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
      geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      if(layers.length)geo.setAttribute('facadeIndex',new T.Uint8BufferAttribute(layers,1));
      geo.computeVertexNormals();
      const mesh=new T.Mesh(geo,mat);
      // Draw the reflective surfaces last so roofs hide costly glass fragments.
      if(layers.length)mesh.renderOrder=1;
      mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);
    }
  };
}
export function buildings(group:T.Group,features:Feature[],origin:T.Vector2,ground:T.Texture,blocks:T.Texture,pavement:ImageBitmap|null,atlas:City['facades']){
  const wall=surfaces(),flat=surfaces();
  const equipment=new Batch();
  for(const f of features){
    const {points,center:p,size:h,seed}=f;
    const distance=p.distanceTo(origin),near=distance<245;
    const tower=h>37;
    const layout=facadeLayout(f,atlas.generated);
    const {style,floors}=layout;
    const tone=new T.Color(layout.commercial?[0xacc7e0,0xc0d5e4,0xe3ebf0,0x93c7d0,0xf4ede1][seed%5]:
      [0xfff5ea,0xe9e8df,0xe4cfb7,0xfffcf9,0xe2e9ec,0xd8ccbc][seed%6]);
    const roofTint=new T.Color([0xb3b0a9,0xe2dfda,0xbcb8ab,0xc3c1bb,0x92989a][seed%5]);
    if(pavement)roofTint.multiply(new T.Color().setRGB(3.9,5.3,8.2));
    for(const tri of T.ShapeUtils.triangulateShape(points.slice(),[])){
      for(const i of tri)flat.point(points[i],h,points[i].x/25,points[i].y/25,roofTint);
    }
    const clockwise=T.ShapeUtils.isClockWise(points);
    const order=clockwise?[0,2,1,2,3,1]:[0,1,2,2,1,3];
    const shadeHeight=Math.min(10,h*.65);
    const bands=distance>395?[[0,h,.68]]:[[0,shadeHeight,.43],[shadeHeight,h,.88]];
    let offset=layout.u;
    for(let i=0;i<points.length;i++){
      const a=points[i],b=points[(i+1)%points.length],len=a.distanceTo(b);
      const u=layout.width(len);
      // Occlusion along the lower storeys fades with height.
      for(const [lo,hi,brightness] of bands){
        for(const j of order){
          const z=j>1?hi:lo;
          wall.point(j%2?b:a,z,offset+(j%2?u:0),layout.v(z),tone,j>1?(hi===h?1:.88):brightness,style);
        }
      }
      offset+=u;
      if(!near||len<2)continue;
      const angle=Math.atan2(b.y-a.y,b.x-a.x);
      const x=(a.x+b.x)/2,y=(a.y+b.y)/2;
      equipment.add(tower?0xc6cbcd:0xede9db,x,y,h+.33,len+.1,.33,.76,angle);
      if(style===facade.balconies&&len>9&&h>=8&&p.distanceTo(origin)<145){
        // Projecting balcony slabs, with the glazing set back from the edge.
        const outward=clockwise?1:-1;
        const dx=-Math.sin(angle)*outward,dy=Math.cos(angle)*outward;
        const width=Math.min(len*.7,12);
        for(let floor=1;floor<floors;floor++){
          const z=h*floor/floors;
          equipment.add(0xdedcd4,x+.72*dx,y+.72*dy,z,width,1.56,.28,angle);
          if(!atlas.generated)equipment.add(0x768a91,x+1.47*dx,y+1.47*dy,z+.56,width,.09,.9,angle);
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
  wall.draw(group,wallMaterial(atlas,ground,blocks,origin));
  const map=pavement&&new T.Texture(pavement);
  if(map){
    map.colorSpace=T.SRGBColorSpace;map.wrapS=map.wrapT=T.RepeatWrapping;
    map.needsUpdate=true;
  }
  flat.draw(group,new T.MeshLambertMaterial({map,vertexColors:true,side:T.DoubleSide}));
  equipment.build(group);
}

// Keep the mapped silhouettes in the distance with one indexed mesh.
// Each corner needs just two vertices, shared by the walls and roof.
export function skyline(group:T.Group,features:Feature[]){
  if(!features.length)return;
  const positions:number[]=[],colors:number[]=[],indices:number[]=[];
  const palette=[0xd6cec5,0xe1dad0,0xc2bdb7,0xb8c5cb,0xd0d3d6].map(hex=>new T.Color(hex));
  for(const {points,size:height,seed} of features){
    const base=positions.length/3;
    const tint=palette[seed%palette.length];
    const clockwise=T.ShapeUtils.isClockWise(points);
    for(let i=0;i<points.length;i++){
      const {x,y}=points[i];
      positions.push(x,y,0,x,y,height);
      colors.push(tint.r*.48,tint.g*.48,tint.b*.48,tint.r,tint.g,tint.b);
      const a=base+2*i,b=base+2*((i+1)%points.length);
      if(clockwise)indices.push(a,a+1,b,b,a+1,b+1);
      else indices.push(a,b,a+1,b,b+1,a+1);
    }
    for(const [i,j,k] of T.ShapeUtils.triangulateShape(points.slice(),[])){
      indices.push(base+2*i+1,base+2*j+1,base+2*k+1);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  const material=new T.MeshLambertMaterial({vertexColors:true,flatShading:true});
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vBlock;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',`
        #include <begin_vertex>
        vBlock=position;`);
    shader.fragmentShader='varying vec3 vBlock;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',`
        // Project onto the wider horizontal axis without splitting shared corners.
        vec3 dx=dFdx(vBlock),dy=dFdy(vBlock);
        vec3 face=abs(cross(dx,dy));
        if(face.z<max(face.x,face.y)){
          vec2 axis=face.x>face.y?vec2(0.,1.):vec2(1.,0.);
          vec2 cell=vec2(dot(vBlock.xy,axis)/3.2,vBlock.z/3.4);
          vec3 footprint=abs(dx)+abs(dy);
          vec2 pixel=vec2(dot(footprint.xy,axis)/3.2,footprint.z/3.4);
          // Average unresolved columns before floors, preserving horizontal bands.
          vec2 span=vec2(.68,.54);
          vec2 pane=clamp((span*.5-abs(fract(cell)-.5))/max(pixel,vec2(.001))+.5,0.,1.);
          vec2 blur=smoothstep(vec2(.24),vec2(.85),pixel);
          pane=mix(pane,span,blur);
          vec3 glass=outgoingLight*vec3(.27,.38,.47)+reflectionTint*vec3(.035,.065,.09);
          if(windowLight>0.){
            vec3 room=fract(vec3(floor(cell),axis.x)*vec3(.1031,.1030,.0973));
            room+=dot(room,room.yzx+33.33);
            float lamp=step(.81,fract((room.x+room.y)*room.z));
            glass+=vec3(.58,.34,.15)*windowLight*mix(lamp,.19,max(blur.x,blur.y));
          }
          outgoingLight=mix(outgoingLight,glass,pane.x*pane.y);
        }
        #include <opaque_fragment>`);
  };
  group.add(new T.Mesh(geometry,material));
}
