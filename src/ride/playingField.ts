import * as T from 'three';
import {Batch} from './models.ts';
import type {Atmosphere} from './atmosphere.ts';

// A single working canvas survives city patch rebuilds. Each patch owns its GPU texture.
let turf:HTMLCanvasElement;
function pitchTexture(){
  if(!turf){
    turf=document.createElement('canvas');
    turf.width=1024;turf.height=1536;
    const c=turf.getContext('2d')!;
    let seed=17;
    const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
    const pixels=c.createImageData(1024,1536);
    for(let i=0;i<pixels.data.length;i+=4){
      const x=((i/4)%1024-512)/12.8,y=((i>>12)-768)/12.8;
      const cut=Math.floor(y/(52.5/9))&1;
      const worn=Math.max(0,1-Math.hypot(x*.16,(52.5-Math.abs(y))*.27));
      const tone=1+cut*.104+.034*(Math.floor(x/6)&1)+.14*(random()-.5)
        +.017*Math.sin(4*x)*Math.cos(y)+.015*Math.sin(y*.7+x*.6);
      const edge=1-.27*Math.max(0,(Math.abs(x)-34)/6,(Math.abs(y)-53)/7);
      pixels.data[i]=(64+worn*78)*tone*edge;
      pixels.data[i+1]=(133+worn*8)*tone*edge;
      pixels.data[i+2]=(54+worn*18)*tone*edge;
      pixels.data[i+3]=255;
    }
    c.putImageData(pixels,0,0);
    c.translate(512,768);c.scale(12.8,12.8);
    c.lineWidth=.145;c.strokeStyle='#fafbf0';
    c.strokeRect(-34,-52.5,68,105);
    c.beginPath();c.moveTo(-34,0);c.lineTo(34,0);c.stroke();
    function arc(x:number,y:number,r:number,a=0,b=2*Math.PI){
      c.beginPath();c.arc(x,y,r,a,b);c.stroke();
    }
    arc(0,0,9.15);arc(0,0,.13);
    for(let i=0;i<2;i++){
      c.rotate(Math.PI);
      c.strokeRect(-20.16,-52.5,40.32,16.5);
      c.strokeRect(-9.16,-52.5,18.32,5.5);
      arc(0,-41.5,.13);arc(0,-41.5,9.15,.645,Math.PI-.645);
      arc(-34,-52.5,1,0,Math.PI/2);arc(34,-52.5,1,Math.PI/2,Math.PI);
    }
  }
  const texture=new T.CanvasTexture(turf);
  texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=8;
  return texture;
}

// Reuse the sky's lighting uniform so time changes don't require rebuilding the venue.
export function lit(state:Atmosphere,strength:number,params:T.MeshLambertMaterialParameters={}){
  const mat=new T.MeshLambertMaterial(params);
  mat.onBeforeCompile=shader=>{
    shader.uniforms.stadiumLight=state.windowLight;
    shader.fragmentShader='uniform float stadiumLight;\n'+shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * stadiumLight * '+strength.toFixed(3)+';');
  };
  mat.customProgramCacheKey=()=> 'stadium-'+strength;
  return mat;
}

export function playingField(group:T.Group,b:Batch,lights:Batch,state:Atmosphere){
  const map=pitchTexture();
  const field=new T.Mesh(new T.PlaneGeometry(80,120),lit(state,1.22,{map}));
  field.position.z=.38;field.receiveShadow=true;group.add(field);
  const white=0xfdfbf1;
  for(const s of [-1,1]){
    const y=s*52.5;
    for(const x of [-3.66,3.66]){
      b.add(white,x,y,1.6,.125,.125,2.44);
      b.add(white,x,y+s,2.82,.08,2,.08);
      for(let i=0;i<=12;i++)b.add(white,x,y+s,.4+i*.2,.018,2,.018);
      for(let i=1;i<=10;i++)b.add(white,x,y+s*i*.2,1.6,.018,.018,2.44);
    }
    b.add(white,0,y,2.82,7.45,.125,.125);
    for(let i=-18;i<=18;i++){
      b.add(white,i*.2,y+s*2,1.6,.018,.018,2.44);
      b.add(white,i*.2,y+s,2.82,.018,2,.018);
    }
    for(let i=0;i<=12;i++)b.add(white,0,y+s*2,.4+i*.2,7.4,.018,.018);
    for(let i=0;i<=10;i++)b.add(white,0,y+s*i*.2,2.82,7.4,.018,.018);
    for(const x of [-34,34]){
      b.add(white,x,y,1.22,.045,.045,1.68);
      b.add(0xffc020,x+.2,y,1.89,.43,.032,.32);
    }
    // Touchline shelters, bucket seats and panelled LED boards.
    b.add(0x192f47,-39,s*12,1.33,.12,11,1.9);
    b.add(0xced7db,-38.3,s*12,2.32,1.72,11,.13);
    for(let i=-8;i<=8;i++){
      b.add(0x174481,-38.55,s*12+i*.61,1,.4,.52,.73);
      if(i%4===0)b.add(white,-37.5,s*12+i*.67,1.36,.06,.06,1.91);
    }
    for(let i=-9;i<=9;i++){
      const color=[0x08316d,0x047bad,0x1f3d77,0xae143c][(i+9)%4];
      lights.add(color,s*40.3,i*5.94,1,.16,5.89,1.05);
      for(let k=-1;k<=1;k++)lights.add(0xdbeeee,s*40.2,i*5.94+k*.55,1,.04,.25,.65);
      if(Math.abs(i)<=6)lights.add(color,i*5.94,s*57.4,1,5.89,.16,1.05);
    }
  }
  return map;
}
