import {useEffect,useRef,useState} from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {exitCard,appendFacilityIcons,arrangeExitIcons,facilityPaths} from './exitIcons.ts';
import {Footprints,ArrowUpDown} from 'lucide-react';
import {mallLift,stationBuildings,hospitalWalk,passagePaths,beilinsonLandmarks,exits,exitFacilities,facilityLabels,facilities,googleExit,stationMaps,destination,exitHint,stationPage} from './exits.ts';
import type {Stop} from './routes.ts';

export function addStationBuildings(group:L.LayerGroup){
  for(const {color,outline} of stationBuildings){
    L.polygon(outline,{color,weight:2,fillOpacity:.29,interactive:false}).addTo(group);
  }
}

export function addExit(group:L.LayerGroup,row:typeof exits[number]){
  const [id,ref,lat,lon]=row;
  const hint=exitHint(id,ref);
  const title=hint+' · פתיחה בגוגל מפות';
  const html=document.createElement('div');
  html.textContent=ref||'↗';
  appendFacilityIcons(html,id,ref);
  // Keep the two adjacent stair labels on opposite sides of their map points.
  const anchor=ref==='מערב'?42:ref==='צפון'?0:21;
  const icon=L.divIcon({className:'rail-exit',html,iconSize:[id===36322?42:26,26],
    iconAnchor:id===36322?[anchor,13]:[13,13],tooltipAnchor:[34,0]});
  const open=()=>window.open(googleExit(lat,lon),'_blank','noopener,noreferrer');
  const marker=L.marker([lat,lon],{icon,alt:title,zIndexOffset:1200,riseOnHover:true});
  marker.on('add',()=>marker.getElement()?.setAttribute('aria-label',title))
    .on('keydown',e=>{
      const key=e.originalEvent;
      if(key.repeat||(key.key!=='Enter'&&key.key!==' '))return;
      L.DomEvent.stop(key);
      open();
    })
    .on('click',open).addTo(group);
  marker.bindTooltip(exitCard(id,ref),{opacity:1,direction:'auto',className:'exit-hint'}).on('tooltipopen',e=>{
    // Keep long Hebrew descriptions within the small station map.
    const tip=e.tooltip.getElement();
    const bounds=tip?.closest('.leaflet-container')?.getBoundingClientRect();
    if(!tip||!bounds)return;
    tip.style.translate='';
    const rect=tip.getBoundingClientRect();
    const dx=Math.max(bounds.left+5-rect.left,Math.min(0,bounds.right-5-rect.right));
    const dy=Math.max(bounds.top+5-rect.top,Math.min(0,bounds.bottom-5-rect.bottom));
    tip.style.translate=dx+'px '+dy+'px';
    tip.style.setProperty('--arrow-offset',-dy+'px');
  });
  return marker;
}

export function layoutExits(map:L.Map,markers:L.Marker[]){
  arrangeExitIcons(markers.map(marker=>{
    const {x,y}=map.latLngToContainerPoint(marker.getLatLng());
    return {pin:marker.getElement()!,x,y};
  }));
}

function FacilityList({id,letter}:{id:number;letter:string}){
  const items=exitFacilities(id,letter);
  if(!items.length)return <em>{facilities(id,letter)}</em>;
  return <span className="exit-access">{items.map(item=>
    <span key={item} className={'access-chip '+item}>
      <svg className="access-icon" aria-hidden="true" viewBox="0 0 24 24"><path d={facilityPaths[item]}/></svg>
      {facilityLabels[item]}
    </span>)}</span>;
}

export function ExitMap({stops,initial,close,tour,showWalk,toggleWalk}:{showWalk:boolean;toggleWalk:()=>void;tour?:(id:number,ref:string)=>void;stops:Stop[];initial:number;close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const walk=useRef<L.LayerGroup|null>(null);
  const container=useRef<HTMLDivElement>(null);
  const [id,select]=useState(initial);
  const stop=stops.find(s=>s.station.id===id)!;

  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  useEffect(()=>{
    const map=L.map(container.current!,{maxZoom:19,zoomSnap:.25});
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
      maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(map);
    const group=L.featureGroup().addTo(map);
    const [lon,lat]=stop.station.coordinates;
    L.circleMarker([lat,lon],{radius:6,color:'white',fillColor:'#dc2442',fillOpacity:1})
      .bindTooltip(stop.station.nameHe).addTo(group);
    const markers=exits.filter(row=>row[0]===id).map(row=>addExit(group,row));
    if(id===36322){
      addStationBuildings(group);
      L.polyline(passagePaths,{color:'#5939af',weight:4,dashArray:'5 6',interactive:false}).addTo(group);
      walk.current=L.layerGroup().addTo(map);
      L.circleMarker([mallLift.lat,mallLift.lon],{radius:4,color:'white',fillColor:'#095379',fillOpacity:1})
        .bindTooltip('מעלית לקניון',{permanent:true,direction:'right',offset:[35,-14],className:'destination-tag'})
        .on('click',()=>window.open(googleExit(mallLift.lat,mallLift.lon),'_blank','noopener,noreferrer')).addTo(group);
      for(const {name,lat,lon} of beilinsonLandmarks){
        const gate=name===beilinsonLandmarks[0].name;
        L.circleMarker([lat,lon],{radius:gate?5:0,color:'white',fillColor:'#174776',fillOpacity:1})
          .bindTooltip(gate?'שער הולכי רגל':name,{permanent:true,direction:gate?'right':'center',
            interactive:true,className:'destination-tag'})
          .on('click',()=>window.open(googleExit(lat,lon),'_blank','noopener,noreferrer')).addTo(group);
      }
    }
    map.fitBounds(group.getBounds(),{padding:id===36322?[16,8]:[43,48],maxZoom:18});
    layoutExits(map,markers);
    map.on('zoomend',()=>layoutExits(map,markers));
    const resize=new ResizeObserver(()=>map.invalidateSize());
    resize.observe(container.current!);
    return ()=>{resize.disconnect();map.remove();};
  },[id,stop]);
  useEffect(()=>{
    if(id!==36322||!walk.current)return;
    walk.current.clearLayers();
    if(showWalk){
      L.polyline(hospitalWalk,{color:'white',weight:8,interactive:false}).addTo(walk.current);
      L.polyline(hospitalWalk,{color:'#00715f',weight:5,interactive:false}).addTo(walk.current);
    }
  },[id,stop,showWalk]);
  return <dialog ref={dialog} className="exit-dialog" aria-label="מפת יציאות" onCancel={close} onKeyDown={e=>e.stopPropagation()}>
    <header><strong>יציאות</strong>
      <select aria-label="תחנה במפת היציאות" value={id} onChange={e=>select(+e.target.value)}>
        {stops.filter(s=>exits.some(r=>r[0]===s.station.id)).map(({station:s})=><option key={s.id} value={s.id}>{s.nameHe}</option>)}
      </select>
      <button onClick={close} aria-label="סגירת מפת היציאות">✕</button>
    </header>
    <div ref={container} className={id===36322?'exit-map hospital-map':'exit-map'} dir="ltr"/>
    {id===36322&&<>
      <button className="walk-toggle" aria-pressed={showWalk} onClick={toggleWalk}>
        <Footprints size={18}/>{showWalk?'הסתר':'הצג'} מסלול הליכה לבית החולים
      </button>
      <small>המעבר התת־קרקעי מסומן בסגול מקווקו.{showWalk&&' הקו הירוק מוביל מהיציאה הדרומית לשער בילינסון.'}</small>
      <small><a href={googleExit(mallLift.lat,mallLift.lon)} target="_blank" rel="noopener noreferrer">
        <ArrowUpDown size={14}/> מעלית בצד הקניון הגדול ↗</a></small>
    </>}
    <small>בחירת יציאה פותחת את מיקום הפתח בגוגל מפות</small>
    {exits.filter(r=>r[0]===id).map(([,ref,lat,lon,node])=>
      <div className="exit-actions" key={node}><a className={id===36322?'exit-row direction-row':'exit-row'} aria-label={exitHint(id,ref)+' · פתיחה בגוגל מפות'} href={googleExit(lat,lon)} target="_blank" rel="noopener noreferrer">
        <b>{ref||'↗'}</b><span>{destination(id,ref)}</span><span aria-hidden="true">↗</span>
        <FacilityList id={id} letter={ref}/>
      </a>
      {tour&&<button aria-label={'סיור תלת־ממדי ביציאה '+ref} onClick={()=>tour(id,ref)}>3D</button>}
      </div>)}
    {id===36322?<small>באדום מרכז התחנה. הפתחים והיעדים לפי OpenStreetMap. <a href={googleExit(beilinsonLandmarks[0].lat,beilinsonLandmarks[0].lon)} target="_blank" rel="noopener noreferrer">שער בילינסון בגוגל מפות ↗</a></small>:<small>באדום מרכז התחנה. מיקום הפתחים לפי OpenStreetMap. היעדים לפי <a href={stationPage(id)} target="_blank" rel="noopener noreferrer">תבל מטרו</a>.
      המתקנים לפי <a href={stationMaps[id]} target="_blank" rel="noopener noreferrer">מפת דנקל</a>. אין מידע על תקינות בזמן אמת.</small>}
  </dialog>;
}
