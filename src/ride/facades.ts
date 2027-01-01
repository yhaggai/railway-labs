import * as T from 'three';
import type {Feature} from './geodata.ts';

// The fallback has one 128px square per bay. Layers repeat separately, so styles
// cannot bleed into one another at the edges or in the smaller mip levels.
const columns=8,rows=4,bay=128;
export const atlasSize={width:columns*bay,height:rows*bay,layers:4};
export const facade={curtain:0,ribbed:1,shutters:2,balconies:3} as const;

// The four sections of the ImageGen sheet have different numbers of bays.
// Boundaries measured on the source prevent half-windows at corners and
// line up the generated floor slabs with the actual heights of the buildings.
export const generatedSize={width:720,height:640,layers:4};
export const panels=[
  {count:10,bayWidth:1.45,left:4,right:624,slabs:[2,161,319,477,626]},
  {count:9,bayWidth:1.59,left:645,right:1253,slabs:[1,158,315,472,626]},
  {count:4,bayWidth:3.22,left:8,right:618,slabs:[628,804,965,1128,1253]},
  {count:2,bayWidth:6.45,left:642,right:1233,slabs:[628,786,946,1103,1253]}
] as const;

// Approximate glazing, stored only in alpha. Geometry excludes masonry and
// spandrels. Bright neutral shutters and warm finishes reflect less light.
export function glassMask(style:number,x:number,y:number,red:number,blue:number){
  const dark=1-T.MathUtils.smoothstep(red,90,209);
  if(style===facade.curtain){
    if(x<.055||x>.945||y<.065||y>.83)return 0;
    return .5+.5*dark;
  }
  if(style===facade.ribbed){
    if(x<.17||x>.82||y<.035||y>.91)return 0;
    return .36+.64*dark;
  }
  if(style===facade.shutters){
    if(x<.16||x>.87||y<.15||y>.81||red>blue+8)return 0;
    return dark*.5;
  }
  if(x<.055||x>.945||y<.24||y>.965||red>blue+14)return 0;
  return dark*(y>.66?.44:.21);
}

function generatedAtlas(source:ImageBitmap){
  const {width,height,layers}=generatedSize;
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d',{willReadFrequently:true})!;
  const pixels=new Uint8Array(width*height*4*layers);
  const storey=height/rows;
  panels.forEach(({left,right,slabs,count},style)=>{
    for(let j=0;j<rows;j++){
      ctx.drawImage(source,left,slabs[j],right-left,slabs[j+1]-slabs[j],0,j*storey,width,storey);
    }
    const rgba=ctx.getImageData(0,0,width,height).data;
    const span=width/count;
    for(let y=0,i=0;y<height;y++){
      const v=(y%storey+.5)/storey;
      for(let x=0;x<width;x++,i+=4){
        rgba[i+3]=Math.round(255*glassMask(style,(x%span+.5)/span,v,rgba[i],rgba[i+2]));
      }
    }
    pixels.set(rgba,style*width*height*4);
  });
  return textureArray(pixels,width,height,layers);
}

export function facadeLayout({size:h,radius,seed}:Pick<Feature,'size'|'radius'|'seed'>,generated=false){
  const tower=h>37;
  const commercial=tower||(radius>55&&h>=9);
  const style=commercial?(tower&&(h>=145||seed%3===0)?facade.ribbed:facade.curtain):
    seed%2?facade.balconies:facade.shutters;
  const floors=Math.max(1,Math.round(h/(commercial?3.68:3.18)));
  const bays=generated?panels[style].count:columns;
  const spacing=generated?panels[style].bayWidth:(commercial?2.65:3.38);
  // The same integer bay phase on both sides of each corner, even on curved
  // towers. Storey boundaries are exactly at the base and the roof.
  return {style,floors,commercial,
    u:(seed%bays)/bays,
    width:(meters:number)=>Math.max(1,Math.round(meters/spacing))/bays,
    v:(z:number)=>(Math.floor(seed/columns)%rows-floors*z/h)/rows};
}

type Pen=CanvasRenderingContext2D;
function sheet(){
  const c=document.createElement('canvas');
  c.width=atlasSize.width;c.height=atlasSize.height;
  return c.getContext('2d',{alpha:false,willReadFrequently:true})!;
}

// Paint colour and glazing coverage in the same coordinate system. Separate
// canvases preserve the RGB of opaque masonry when its reflectivity is zero.
function paint(color:Pen,glass:Pen,style:number){
  let seed=7381+style;
  const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const rect=(paint:string|CanvasGradient,x:number,y:number,w:number,h:number)=>{
    color.fillStyle=paint;color.fillRect(x,y,w,h);
  };
  function fade(y:number,h:number,...colors:string[]){
    const grad=color.createLinearGradient(0,y,0,y+h);
    colors.forEach((c,i)=>grad.addColorStop(i/(colors.length-1),c));
    return grad;
  }
  function glazing(x:number,y:number,w:number,h:number,amount=1){
    glass.fillStyle='rgb('+Math.round(255*amount)+',0,0)';
    glass.fillRect(x,y,w,h);
  }
  function windowPane(x:number,y:number,w:number,h:number,office:boolean){
    const warm=rand()<.065;
    const tone=warm?'#c7975d':rand()<.45?'#40606d':'#2d4559';
    rect(fade(y,h,'#16232f',tone,warm?'#f5dfab':'#637b81'),x,y,w,h);
    glazing(x,y,w,h,office?.98:.58);
    // Behind the glass, ceiling lights, vertical partitions and half-drawn blinds.
    if(rand()>.68)rect(warm?'#fff5bd':'#cce0dd82',x+w*.18,y+h*.13,w*.6,2);
    const mullion=x+Math.floor(w*(.28+.44*rand()));
    rect('#1727368c',mullion,y,2,h);
    rect('#a6b3a854',mullion+2,y,1,h);
    if(rand()>.46){
      const stop=Math.round(h*(.08+rand()*.73));
      rect(fade(y,stop,'#596975','#c7c9bf'),x,y,w,stop);
      for(let row=2;row<stop;row+=3)rect('#293e4a52',x,y+row,w,1);
      rect('#292f35',x,y+stop,w,1);
      glazing(x,y,w,stop,office?.62:.35);
    }
    rect(fade(y,9,'#0614229e','#06142200'),x,y,w,9);
    rect('#101e2d69',x,y,3,h);
    rect('#cdd8d6a8',x+w-1,y,1,h);
  }
  function office(ribbed:boolean){
    const top=ribbed?8:4,bottom=ribbed?103:114,edge=ribbed?5:3;
    const w=64-edge*2,h=bottom-top;
    rect(ribbed?'#b1b4b2':'#36475a',0,0,bay,bay);
    for(const left of [0,64]){
      rect('#151f29',left+edge-2,top-2,w+4,h+5);
      windowPane(left+edge,top,w,h,true);
      rect(ribbed?'#e1e1d9':'#bccbd2',left,0,edge-1,128);
      rect('#3d4854',left+edge-1,0,1,128);
      rect('#ffffffb3',left+1,0,1,128);
      if(ribbed)rect('#717878',left+64-edge+2,0,edge-2,128);
      if(!ribbed){
        rect('#0d2333',left+edge,78,w,4);
        rect('#c6d1d6',left+edge,78,w,1);
        glazing(left+edge,78,w,4,0);
      }
    }
    rect(fade(bottom+3,124-bottom,'#435367',ribbed?'#b8bec3':'#667c8d',ribbed?'#d6d6d1':'#8a9ca2'),0,bottom+3,128,124-bottom);
    rect(ribbed?'#eeeae0':'#acbfc2',0,bottom+3,128,ribbed?4:2);
    rect('#344453',0,125,128,3);
    if(ribbed)rect('#e5e2d8',0,1,128,3);
  }
  function apartment(balcony:boolean){
    const x=balcony?6:19,y=balcony?10:23,w=128-2*x,h=balcony?98:67;
    rect(fade(0,128,'#c1bdb4','#eee9dd','#efeadf','#dad5c8'),0,0,128,128);
    rect('#9c957d40',0,0,1,128);
    rect('#776e5e',x-4,y-4,w+8,h+8);
    rect('#464744',x-1,y-1,w+3,h+4);
    for(let i=0;i<2;i++)windowPane(x+w*i/2+2,y+2,w/2-4,h-4,false);
    rect('#deded5',62,y,3,h);
    rect('#c2bcaf',x-2,y-1,3,h);
    if(!balcony&&rand()<.55){
      const stop=rand()<.26?h:Math.round(h*(.22+.53*rand()));
      rect(fade(y,stop,'#afa799','#ece8dc'),x,y,w,stop);
      for(let j=3;j<stop;j+=4)rect('#766d6194',x,y+j,w,1);
      glazing(x,y,w,stop,0);
    }
    if(!balcony){
      rect(fade(y+h,11,'#584936a3','#58493600'),x-4,y+h+4,w+13,11);
      rect('#fffdf2',x-5,y+h,w+10,4);
      if(rand()<.38){
        // Wall-mounted condenser with vent fins and a recessed fan.
        const a=rand()<.5?9:82;
        rect('#52483777',a+3,100,37,23);
        rect('#8e8a83',a,96,36,22);rect('#e8e6df',a,96,36,19);
        rect('#cfcac2',a+23,99,10,14);
        color.fillStyle='#535b5b';color.beginPath();color.arc(a+11,105,8,0,2*Math.PI);color.fill();
        for(let k=0;k<6;k++)rect('#d4d3cc88',a+3,99+k*2.4,16,1);
      }
      return;
    }
    rect(fade(0,30,'#291f1cab','#35261a00'),0,0,128,30);
    if(rand()<.45){
      const a=rand()<.5?22:101;
      rect('#a75c44',a-9,88,18,19);
      for(let i=0;i<50;i++)rect(rand()>.5?'#425539':'#76865a',a+rand()*26-13,67+rand()*22,4,6);
    }
    rect(fade(77,32,'#91b6bd74','#678891ca'),0,77,128,32);
    glazing(0,77,128,32,.48);
    rect('#464f51',0,74,128,3);
    for(const left of [0,42,84,126]){
      rect('#475053',left,75,2,34);glazing(left,75,2,34,0);
    }
    rect('#edf1ed',0,73,128,1);
    rect('#fefaf1',0,109,128,9);
    rect('#706b65',0,118,128,4);
    rect('#443d37',0,122,128,6);
    glazing(0,73,128,4,0);
  }
  glass.fillStyle='#000';glass.fillRect(0,0,atlasSize.width,atlasSize.height);
  for(let j=0;j<rows;j++)for(let i=0;i<columns;i++){
    color.setTransform(1,0,0,1,i*bay,j*bay);
    glass.setTransform(1,0,0,1,i*bay,j*bay);
    if(style<=facade.ribbed)office(style===facade.ribbed);
    else apartment(style===facade.balconies);
  }
  color.resetTransform();glass.resetTransform();
}

// Shared by every patch of one viewport. A texture array lets all walls
// share one draw, with ordinary repeat addressing and hardware mip filtering.
export function facadeAtlas(source:ImageBitmap|null){
  if(source?.width===1254&&source.height===1254){
    return {map:generatedAtlas(source),generated:true};
  }
  const {width,height,layers}=atlasSize;
  const pixels=new Uint8Array(width*height*4*layers);
  const color=sheet(),glass=sheet();
  for(let style=0;style<layers;style++){
    paint(color,glass,style);
    const rgba=color.getImageData(0,0,width,height).data;
    const coverage=glass.getImageData(0,0,width,height).data;
    for(let i=0;i<rgba.length;i+=4)rgba[i+3]=coverage[i];
    pixels.set(rgba,style*rgba.length);
  }
  return {map:textureArray(pixels,width,height,layers),generated:false};
}
function textureArray(pixels:Uint8Array<ArrayBuffer>,width:number,height:number,layers:number){
  const map=new T.DataArrayTexture(pixels,width,height,layers);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.colorSpace=T.SRGBColorSpace;
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.anisotropy=2;map.needsUpdate=true;
  return map;
}
