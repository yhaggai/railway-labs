import * as T from 'three';
import {passage,type Railway} from './geometry.ts';
import {stairs} from './beilinson.ts';
import {Batch} from './models.ts';

const {west,east,portal,exit,halfWidth,drop,trackOffset,platformStart,platformEnd}=passage;

// Cut both street layers along the actual alignment. Preserve the map UVs and
// leave the road over the station intact between the two openings.
export function openRamps(mesh:T.Mesh,span:number,rail:Railway|undefined,access=false){
  const half=span/2;
  const shape=new T.Shape([
    new T.Vector2(-half,-half),new T.Vector2(-half,half),
    new T.Vector2(half,half),new T.Vector2(half,-half)
  ]);
  if(access){
    for(const {outline} of stairs){
      shape.holes.push(new T.Path(outline.getPoints().map(p=>new T.Vector2(p.x-mesh.position.x,p.y-mesh.position.y))));
    }
  }
  // Either opening may extend beyond the edge of the moving ground patch.
  // Keep the hole strictly inside its parent polygon for triangulation.
  if(rail){
    for(const [start,end] of [[west,portal],[exit,east]]){
      const edge:T.Vector2[]=[];
      for(const side of [-1,1]){
        for(let i=0;i<=end-start;i+=2){
          const m=rail.atEast(side===1?start+i:end-i);
          const point=rail.onTrack(m,0,side*halfWidth).sub(mesh.position);
          if(Math.abs(point.x)<half&&Math.abs(point.y)<half)edge.push(new T.Vector2(point.x,point.y));
        }
      }
      if(edge.length>=4)shape.holes.push(new T.Path(edge));
    }
  }
  const geometry=new T.ShapeGeometry(shape);
  const uv=geometry.getAttribute('uv');
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)/span+.5,uv.getY(i)/span+.5);
  mesh.geometry.dispose();
  mesh.geometry=geometry;
}

// Shade the repeating bays without adding a point light for each fixture.
function tunnelFinish(rail:Railway,covered:boolean){
  const material=covered?new T.MeshBasicMaterial():new T.MeshLambertMaterial();
  const {p,angle}=rail.pose(rail.atEast((portal+exit)/2),exit-portal);
  material.onBeforeCompile=shader=>{
    shader.uniforms.stationOrigin={value:p};
    shader.uniforms.trackAxis={value:new T.Vector2(-Math.sin(angle),Math.cos(angle))};
    shader.vertexShader=`
      uniform vec3 stationOrigin;
      uniform vec2 trackAxis;
      varying vec3 alignment;
    `+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      vec3 delta=(instanceMatrix*vec4(transformed,1.)).xyz-stationOrigin;
      alignment=vec3(dot(delta.xy,trackAxis),dot(delta.xy,vec2(trackAxis.y,-trackAxis.x)),delta.z);
    `);
    shader.fragmentShader='varying vec3 alignment;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      float bay=mod(alignment.x+143.,8.)-4.;
      float side=abs(alignment.y);
      float z=alignment.z;
      float light=exp(-.24*bay*bay);
      #ifdef LAMBERT
        float wash=exp(-.32*pow(abs(z-.2),2.));
        outgoingLight+=diffuseColor.rgb*(vec3(.055,.069,.09)+vec3(.85,.61,.34)*wash*light);
      #else
        if(diffuseColor.b<.65){
          float top=smoothstep(-5.8,-.4,z);
          float downlight=exp(-.85*pow(abs(side-2.8),2.));
          float bounce=.43+.29*top+.18*light+.45*downlight;
          float seam=step(.985,fract(z*1.65))*step(3.95,side);
          outgoingLight*=bounce*(1.-.18*seam)*vec3(1.,.98,.94);
        }
      #endif
      #include <opaque_fragment>
    `);
  };
  return material;
}

function stationSigns(group:T.Group,rail:Railway){
  const board=document.createElement('canvas');
  board.width=1024;
  board.height=192;
  const ctx=board.getContext('2d')!;
  ctx.fillStyle='#122231';
  ctx.fillRect(0,0,1024,192);
  ctx.fillStyle='#d92842';
  ctx.fillRect(0,174,1024,18);
  ctx.fillStyle='white';
  ctx.textAlign='center';
  ctx.font='bold 96px Arial';
  ctx.fillText('בילינסון',756,120);
  ctx.font='64px Arial';
  ctx.fillText('Beilinson',283,113);
  const map=new T.CanvasTexture(board);
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=8;
  const sign=new T.MeshBasicMaterial({map});
  const panel=new T.PlaneGeometry(5.4,1);
  // Centre each board between the columns supporting the overhang.
  for(const d of [-45,-21,3,19]){
    const m=rail.atEast(d);
    for(const side of [-1,1]){
      const mesh=new T.Mesh(panel,sign);
      mesh.position.copy(rail.onTrack(m,2.5,side*(halfWidth-.32)));
      mesh.rotation.set(Math.PI/2,0,rail.pose(m).angle-side*Math.PI/2,'ZYX');
      group.add(mesh);
    }
  }
}

export function underpass(group:T.Group,rail:Railway){
  const concrete=new Batch(),lighting=new Batch();
  // Align each slab before scaling it, so the rails meet at the grade changes.
  for(let d=west+1;d<east;d+=2){
    const m=rail.atEast(d);
    const {p,angle}=rail.pose(m,2);
    const depth=rail.depth(m);
    const slope=rail.slope(m,2);
    const covered=d>portal&&d<exit;
    const platform=d>platformStart&&d<platformEnd;
    const crossing=d>=platformStart-4&&d<platformStart;
    const mouth=covered&&(d===portal+1||d===exit-1);
    function slab(batch:Batch,color:number,side:number,height:number,width:number,thickness:number,
      length=2.04,level=false){
      const rotation=new T.Euler(0,level?0:-slope,angle+Math.PI/2,'ZYX');
      const matrix=new T.Matrix4().makeRotationFromEuler(rotation);
      matrix.scale(new T.Vector3(level?length:length/Math.cos(slope),width,thickness));
      matrix.setPosition(p.x+side*Math.cos(angle),p.y+side*Math.sin(angle),height-depth);
      batch.items.push([color,matrix]);
    }
    const lining=covered?lighting:concrete;
    const bay=(d-west-1)%8;
    slab(lining,0x42464c,0,-.06,halfWidth*2+.2,.26);
    slab(lining,crossing?0xb76a60:0x8e8980,0,.055,2*trackOffset+3.4,.07);
    if(crossing){
      for(let i=-5;i<=5;i++)slab(concrete,0xf2ede3,i*.8,.107,.4,.025);
    }
    for(const side of [-1,1]){
      const lane=side*trackOffset;
      for(const gauge of [-.7175,.7175]){
        slab(lining,0x333638,lane+gauge,.105,.21,.05);
        slab(lining,0xbac2ca,lane+gauge,.145,.09,.045);
      }
      const wall=side*halfWidth;
      const top=covered?drop:depth+.42;
      if(!crossing){
        slab(lining,covered?0x92959a:0xc9c5b9,wall,top/2-.1,.4,top+.2,2.08,true);
        slab(lining,0x555b64,wall-side*.18,.4,.12,.68);
      }
      if(covered){
        slab(lighting,0xa32233,wall-side*.22,2.74,.06,.23);
        slab(lighting,0x333844,side*5.5,5.92,.45,.18);
        slab(lighting,0xfff4da,side*5.5,5.81,.28,.07,1.84);
        if(bay===0)slab(lighting,0x525865,wall-side*.26,3,.22,6,.18);
      }else{
        slab(concrete,0x555f66,wall,depth+.45,.46,.12,2.04,true);
        slab(concrete,0x8e969a,wall,depth+1.12,.09,.09,2.04,true);
        slab(concrete,0x717984,wall,depth+.8,.09,.7,.09,true);
        if(bay===0&&!crossing){
          slab(lighting,0xffe5bc,wall-side*.24,depth+.25,.06,.14,1.35,true);
          slab(concrete,0x898c90,wall-side*.22,top/2,.04,top,.09,true);
        }
      }
      if(platform){
        // Two outer platforms with short overhangs, open sky over both tracks.
        slab(concrete,0xd4cdbf,side*6.25,.29,4.3,.5);
        slab(concrete,0xf1c452,side*4.5,.55,.24,.025);
        slab(concrete,0x958d81,side*6.25,.545,4.3,.012,.03);
        slab(concrete,0x58616a,side*6.98,3.97,3.12,.22);
        slab(concrete,0xc8cbd0,side*6.98,4.12,3.15,.09);
        slab(lighting,0xfff6df,side*6.8,3.84,2.4,.045,.14);
        if(bay===0){
          slab(concrete,0x72777c,side*8.18,2.2,.15,3.4,.16);
          for(const shift of [-.85,.85]){
            const foot=rail.onTrack(m+shift,.77,side*7.4);
            concrete.add(0x4d565d,foot.x,foot.y,foot.z,.15,.46,.47,angle+Math.PI/2);
          }
          slab(concrete,0x967556,side*7.4,1.03,.55,.09,2.5);
          slab(concrete,0x967556,side*7.65,1.31,.08,.45,2.5);
        }
      }
      if(crossing){
        // Recessed pedestrian access from the passage under the roadway.
        slab(concrete,0xafa99f,side*7.6,.06,7,.12);
        slab(concrete,0x38434a,side*11,1.93,.2,3.9);
        slab(lighting,0xfff8e7,side*9.5,3.6,2.9,.06,.14);
      }
      slab(lining,0x373e46,lane,5.48,.037,.037);
    }
    if(covered){
      slab(lighting,0x353c48,0,6.2,halfWidth*2,.38);
    }else if((d-west-3)%24===0&&!crossing){
      slab(concrete,0x464e54,0,3.14,.23,6.28,.22);
      slab(concrete,0x555e66,0,5.65,6.4,.11,.1);
    }
    if(mouth){
      slab(concrete,0x989fa4,0,drop+.22,2*halfWidth+.46,1.34,2.42);
      slab(lighting,0xc52c3b,0,drop-.12,2*halfWidth,.16,2.46);
      slab(lighting,0xfff5d9,0,drop-.47,2*halfWidth,.06,2.48);
    }
  }
  concrete.build(group,new T.BoxGeometry(),tunnelFinish(rail,false));
  // Interior finishes and guide lights stay readable under the road at night.
  const interior=new T.Group();
  lighting.build(interior,new T.BoxGeometry(),tunnelFinish(rail,true)).castShadow=false;
  stationSigns(interior,rail);
  group.add(interior);
}
