import type {Batch} from './models.ts';

const paint=[0xe3e5e7,0x35455e,0xcdd0cf,0xb64236,0xf6f4eb,0x8fa4af,0x292932,0xf5f6f3,0x34615d,0x777c85,0xd2b995];

// Keep both ends fixed for the shared traffic lights. Vary the greenhouse
// independently of paint, with two sedans for each hatch, crossover and wagon.
const profiles=[
  // cabin center, glass length, roof length, roof height, belt height
  [-.12,2.78,1.90,1.48,1.00],
  [-.35,2.92,2.30,1.56,1.02],
  [-.16,2.86,2.04,1.44,.98],
  [-.26,3.04,2.44,1.73,1.10],
  [-.38,3.20,2.68,1.60,1.04],
] as const;

export function car(props:Batch,seed:number,x:number,y:number,ang:number){
  const id=seed>>>0;
  const color=paint[id%paint.length];
  const [center,length,roof,top,belt]=profiles[id%profiles.length];
  const cos=Math.cos(ang),sin=Math.sin(ang);
  function box(c:number,u:number,v:number,z:number,w:number,d:number,h:number){
    props.add(c,x+u*cos-v*sin,y+u*sin+v*cos,z,w,d,h,ang);
  }

  box(0x393b40,0,0,.035,4.7,2.05,.02);
  box(0x292c32,0,0,.36,4.34,1.79,.24);
  box(color,0,0,(belt+.39)/2,4.48,1.87,belt-.39);
  // One dark box spans each axle, exposing only the outer tire faces.
  for(const side of [-1,1]){
    box(0x1c1d22,side*1.43,0,.34,.62,1.92,.62);
    // Passive lens colors under the existing lamp sprites.
    box(0xdce8eb,2.25,side*.64,.86,.08,.51,.15);
    box(0xa52223,-2.25,side*.64,.86,.08,.52,.19);
  }
  box(0x212831,2.25,0,.66,.06,.80,.25);
  box(0xe8b945,-2.25,0,.68,.05,.49,.13);

  const glass=top-belt-.10;
  box(0x304454,center,0,belt+glass/2,length,1.73,glass);
  box(0x171f28,center+.10,0,belt+glass/2,.12,1.75,glass);
  box(color,center-.10,0,top-.05,roof,1.62,.10);
}
