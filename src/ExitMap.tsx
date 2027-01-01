import {useEffect,useRef,useState} from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {exits,facilities,googleExit,stationMaps,destination,exitHint,stationPage} from './exits.ts';
import type {Stop} from './routes.ts';

export function addExit(group:L.LayerGroup,row:typeof exits[number]){
  const [id,ref,lat,lon]=row;
  const hint=exitHint(id,ref);
  const title=hint+' · פתיחה בגוגל מפות';
  const icon=L.divIcon({className:'rail-exit',html:ref||'↗',iconSize:[26,26]});
  const marker=L.marker([lat,lon],{icon,alt:title,zIndexOffset:1200})
    .on('click',()=>window.open(googleExit(lat,lon),'_blank','noopener,noreferrer')).addTo(group);
  marker.getElement()?.setAttribute('aria-label',title);
  marker.bindTooltip(hint,{direction:'auto',className:'exit-hint'});
  return marker;
}

export function ExitMap({stops,initial,close,tour}:{tour?:(id:number,ref:string)=>void;stops:Stop[];initial:number;close:()=>void}){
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
    for(const row of exits)if(row[0]===id)addExit(group,row);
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
    {exits.filter(r=>r[0]===id).map(([,ref,lat,lon,node])=>
      <div className="exit-actions" key={node}><a className="exit-row" href={googleExit(lat,lon)} target="_blank" rel="noopener noreferrer">
        <b>{ref||'↗'}</b><span>{destination(id,ref)}
          <em>{facilities(id,ref)}</em></span><span aria-hidden="true">↗</span>
      </a>
      {tour&&<button aria-label={'סיור תלת־ממדי ביציאה '+ref} onClick={()=>tour(id,ref)}>3D</button>}
      </div>)}
    <small>באדום מרכז התחנה. מיקום הפתחים לפי OpenStreetMap. היעדים לפי <a href={stationPage(id)} target="_blank" rel="noopener noreferrer">תבל מטרו</a>.
      המתקנים לפי <a href={stationMaps[id]} target="_blank" rel="noopener noreferrer">מפת דנקל</a>. אין מידע על תקינות בזמן אמת.</small>
  </dialog>;
}
