import {useEffect,useRef,useState} from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {exits,facilities,googleExit,stationMaps} from './exits.ts';
import type {Stop} from './routes.ts';

export function addExit(group:L.LayerGroup,row:typeof exits[number],station:string){
  const [id,ref,lat,lon,,street]=row;
  const title=station+' · יציאה '+ref+(street?' · ליד '+street:'')+' · '+facilities(id,ref)+' · פתיחה בגוגל מפות';
  const icon=L.divIcon({className:'rail-exit',html:ref||'↗',iconSize:[26,26]});
  const marker=L.marker([lat,lon],{icon,title,alt:title,zIndexOffset:1200})
    .on('click',()=>window.open(googleExit(lat,lon),'_blank','noopener,noreferrer')).addTo(group);
  marker.bindTooltip(title,{direction:'top'});
  return marker;
}

export function ExitMap({stops,initial,close}:{stops:Stop[];initial:number;close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const container=useRef<HTMLDivElement>(null);
  const [id,select]=useState(initial);
  const stop=stops.find(s=>s.station.id===id)!;

  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  useEffect(()=>{
    const map=L.map(container.current!,{maxZoom:19});
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
      maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(map);
    const group=L.featureGroup().addTo(map);
    const [lon,lat]=stop.station.coordinates;
    L.circleMarker([lat,lon],{radius:6,color:'white',fillColor:'#dc2442',fillOpacity:1})
      .bindTooltip(stop.station.nameHe).addTo(group);
    for(const row of exits)if(row[0]===id)addExit(group,row,stop.station.nameHe);
    map.fitBounds(group.getBounds(),{padding:[35,35],maxZoom:18});
    const resize=new ResizeObserver(()=>map.invalidateSize());
    resize.observe(container.current!);
    return ()=>{resize.disconnect();map.remove();};
  },[id,stop]);
  return <dialog ref={dialog} className="exit-dialog" aria-label="מפת יציאות" onCancel={close} onKeyDown={e=>e.stopPropagation()}>
    <header><strong>יציאות</strong>
      <select aria-label="תחנה במפת היציאות" value={id} onChange={e=>select(+e.target.value)}>
        {stops.filter(s=>exits.some(r=>r[0]===s.station.id)).map(({station:s})=><option key={s.id} value={s.id}>{s.nameHe}</option>)}
      </select>
      <button onClick={close} aria-label="סגירת מפת היציאות">✕</button>
    </header>
    <div ref={container} className="exit-map" dir="ltr"/>
    <small>בחירת יציאה פותחת את מיקום הפתח בגוגל מפות</small>
    {exits.filter(r=>r[0]===id).map(([,ref,lat,lon,node,street])=>
      <a className="exit-row" key={node} href={googleExit(lat,lon)} target="_blank" rel="noopener noreferrer">
        <b>{ref||'↗'}</b><span>{street?'ליד '+street:'פתח התחנה'}
          <em>{facilities(id,ref)}</em></span><span aria-hidden="true">↗</span>
      </a>)}
    <small>באדום מרכז התחנה. הפתחים ורחובות סמוכים לפי OpenStreetMap.
      המתקנים לפי <a href={stationMaps[id]} target="_blank" rel="noopener noreferrer">מפת דנקל</a>. אין מידע על תקינות בזמן אמת.</small>
  </dialog>;
}
