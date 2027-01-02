import {exitHint,exitFacilities,facilityLabels,type Facility} from './exits.ts';

// Shared 24px pictograms for React rows, Leaflet markers and the 3D overlay.
export const facilityPaths:Record<Facility,string>={
  stairs:'M2 20h5v-5h5v-5h5V5h5 M3 12l9-9 M6 3h6v6',
  escalator:'M4 16h2L16 6h4a2 2 0 0 1 0 4h-2L8 20H4a2 2 0 0 1 0-4Z M8 13V9 M9.5 5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0Z',
  lift:'M5 5l3-3 3 3 M13 2l3 3 3-3 M6 8h12q2 0 2 2v10q0 2-2 2H6q-2 0-2-2V10q0-2 2-2Z M12 8v14'
};

export function appendFacilityIcons(parent:HTMLElement,station:number,ref:string){
  const items=exitFacilities(station,ref);
  const walking='M14 4a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M5 13l2-4 5-2 4 5 4 1 M12 7l-2 7 5 3 1 5 M10 14l-2 5-4 3';
  const strip=document.createElement('div');
  strip.className='exit-symbols';
  strip.setAttribute('aria-hidden','true');
  const symbols:readonly (Facility|'walk')[]=items.length?items:['walk'];
  for(const item of symbols){
    const label=document.createElement('span');
    label.className='access-label';
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('class','access-icon '+item);
    const path=document.createElementNS(svg.namespaceURI,'path');
    path.setAttribute('d',item==='walk'?walking:facilityPaths[item]);
    svg.append(path);
    label.append(svg,document.createTextNode(item==='walk'?'הולכי רגל':facilityLabels[item]));
    strip.append(label);
  }
  parent.append(strip);
  return strip;
}

export function exitCard(station:number,ref:string){
  const card=document.createElement('div');
  card.className='exit-card';
  card.setAttribute('aria-hidden','true');
  const [title,destination]=exitHint(station,ref).split('\n');
  const heading=document.createElement('strong');
  heading.textContent=title;
  const detail=document.createElement('div');
  detail.textContent=destination;
  card.append(heading,detail);
  appendFacilityIcons(card,station,ref);
  return card;
}

// Stack nearby labels beneath their pins, keeping the letter at the mapped point.
export type ExitPin={pin:HTMLElement;x:number;y:number};
export function arrangeExitIcons(pins:ExitPin[]){
  const occupied=pins.map(({x,y})=>({x,y,width:42}));
  for(const {pin,x,y} of pins){
    const strip=pin.querySelector<HTMLElement>('.exit-symbols');
    if(!strip)continue;
    const count=strip.childElementCount;
    const width=9+20*count;
    const free=(size:number,dy:number)=>!occupied.some(other=>
      Math.abs(x-other.x)<(size+other.width)/2+2&&Math.abs(y+dy-other.y)<26);
    const offset=[28,56,84].find(dy=>free(width,dy))??28;
    const top=(offset-2)+'px';
    if(strip.style.top!==top){
      strip.style.top=top;
      pin.style.setProperty('--strip-top',top);
    }
    occupied.push({x,y:y+offset,width});
  }
}
