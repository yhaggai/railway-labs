import { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowDownUp, ArrowRight, ChevronRight, CircleHelp, Crosshair, Database, Layers3, MapPin, Route as RouteIcon, TrainFront, X } from 'lucide-react';
import { RailwayMap, levelColor } from './Map.tsx';
import { buildRoute } from './routes.ts';
import type { Stop } from './routes.ts';
import type { Coord, OSMData, Snapshot, Variant } from './model.ts';
import type { Interval } from './track.ts';
import './style.css';
import type { TrackingState } from './tracking.ts';
import { TrackingPanel } from './TrackingPanel.tsx';
import { JourneyPanel, initialLayers } from './JourneyPanel.tsx';
import { analyzeJourney } from './journey.ts';
import type { Journey } from './journey.ts';

const dataFolder = import.meta.env.BASE_URL + 'data/v1/';
const km = (meters:number) => (meters/1000).toFixed(2);
const m = (meters:number) => Math.round(meters).toLocaleString()+' m';
const duration = (seconds:number) => `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`;
type Data = { snapshot:Snapshot; osm:OSMData; comparison:Record<string,{intervals:Interval[]}> };
type Selection = { type:'station'; id:number } | { type:'track'; meters:number } | null;

function Heading() {
  return <header className="topbar">
    <div className="brand"><span className="brand-icon"><TrainFront size={20} strokeWidth={2.3}/></span><strong>Railway Lab</strong><span className="phase">PHASE 02</span></div>
    <div className="top-source"><span className="source-dot"/> GTFS + OpenStreetMap</div>
  </header>;
}

function App() {
  const [data,setData]=useState<Data>();
  const [error,setError]=useState('');
  useEffect(()=>{
    const controller=new AbortController();
    Promise.all(['routes.json','osm.json','comparison.json'].map(async file=>{
      const response=await fetch(dataFolder+file,{signal:controller.signal});
      if(!response.ok) throw new Error(`Could not load ${file} (HTTP ${response.status})`);
      return response.json();
    })).then(([snapshot,osm,comparison])=>setData({snapshot,osm,comparison})).catch(e=>{
      if(!controller.signal.aborted) setError(String(e));
    });
    return ()=>controller.abort();
  },[]);
  return <><Heading/>{data ? <Workspace {...data}/> : <p className="loading" role={error?'alert':'status'}>{error || 'Loading railway data…'}</p>}</>;
}

function Workspace({snapshot,osm,comparison}:Data) {
  const variants=useMemo(()=>snapshot.variants.filter(v=>v.line==='1'||v.line==='3'),[snapshot]);
  const trackingRoutes=useMemo(()=>variants.map(v=>({id:v.id,line:v.line,directionId:v.directionId,route:buildRoute(snapshot,v,comparison[v.id]?.intervals??[])})),[snapshot,comparison,variants]);
  const [liveState,setLiveState]=useState<TrackingState|null>(null);
  const [explorer,setExplorer]=useState(false);
  const [variant,setVariant]=useState(()=>variants.find(v=>v.line==='1' && v.directionId===1)!);
  const [research,setResearch]=useState(true);
  const [showPoints,setShowPoints]=useState(false);
  const [showOSM,setShowOSM]=useState(false);
  const [follow,setFollow]=useState(false);
  const [position,setPosition]=useState<number|null>(null);
  const [selection,setSelection]=useState<Selection>(null);
  const [showSources,setShowSources]=useState(false);
  useEffect(()=>{
    if(explorer||liveState?.status!=='tracking'||!liveState.routeId)return;
    const detected=variants.find(v=>v.id===liveState.routeId);
    if(detected){setVariant(detected);setResearch(false);}
  },[liveState,explorer,variants]);
  const route=useMemo(()=>buildRoute(snapshot,variant,comparison[variant.id].intervals),[snapshot,variant,comparison]);
  const [journey,setJourney]=useState<Journey>();
  const [gpsIndex,setGpsIndex]=useState(0);
  const [gpsLayers,setGpsLayers]=useState(initialLayers);
  const gps=useMemo(()=>journey?analyzeJourney(journey,route):[],[journey,route]);
  const stations=useMemo(()=>{
    const byStation=new Map(route.stops.map(stop=>[stop.station.id,stop]));
    for(const other of variants.filter(v=>v.directionId===variant.directionId && v.id!==variant.id)) {
      for(const stop of buildRoute(snapshot,other,[]).stops) {
        if(!byStation.has(stop.station.id)) byStation.set(stop.station.id,stop);
      }
    }
    return [...byStation.values()];
  },[route,snapshot,variants,variant]);
  const {track,stops}=route;
  const listed=research ? route.research : stops;
  const start=research ? listed[0].position.meters : 0;
  const end=research ? listed.at(-1)!.position.meters : track.length;
  const liveMeters=liveState?.status==='tracking'&&liveState.routeId===variant.id?liveState.meters:null;
  const meters=explorer?(gps[gpsIndex]?.projected.meters ?? position ?? start):(liveMeters??start);
  const showTrain=explorer?(position!==null||gps.length>0):liveMeters!==null;
  const current=track.at(meters);
  const previous=stops.findLast(stop=>stop.position.meters<=meters+.01);
  const next=stops.find(stop=>stop.position.meters>meters+.01);
  const selectedStop=selection?.type==='station' ? stops.find(s=>s.station.id===selection.id) : undefined;

  function chooseVariant(nextVariant:Variant, preserveResearch:boolean) {
    setVariant(nextVariant);
    setResearch(preserveResearch && buildRoute(snapshot,nextVariant,[]).research.length>0);
    setSelection(null);
    setPosition(null);
  }

  function chooseView(active:boolean) {
    if(active && !route.research.length) {
      chooseVariant(variants.find(v=>v.line==='1' && v.directionId===variant.directionId)!,true);
      return;
    }
    setResearch(active);
    setSelection(null);
    setPosition(null);
  }

  function inspectTrack(value:number) {
    if(!explorer)return;
    if(value<start-.01 || value>end+.01) setResearch(false);
    setPosition(value);
    setSelection({type:'track',meters:value});
  }

  function selectStop(stop:Stop) {
    if(!explorer)return;
    if(stop.position.meters<start-.01 || stop.position.meters>end+.01) setResearch(false);
    setPosition(stop.position.meters);
    setSelection({type:'station',id:stop.station.id});
  }

  function selectOtherStation(platformId:number) {
    if(!explorer)return;
    const other=variants.find(v=>v.directionId===variant.directionId && v.platformIds.includes(platformId))!;
    const otherRoute=buildRoute(snapshot,other,comparison[other.id].intervals);
    const stop=otherRoute.stops.find(s=>s.platform.id===platformId)!;
    setVariant(other);
    setResearch(false);
    setPosition(stop.position.meters);
    setSelection({type:'station',id:stop.station.id});
  }

  function selectOtherTrack(other:Variant, point:Coord) {
    if(!explorer)return;
    const otherRoute=buildRoute(snapshot,other,comparison[other.id].intervals);
    const value=otherRoute.track.project(point).meters;
    setVariant(other);
    setResearch(false);
    setPosition(value);
    setSelection({type:'track',meters:value});
  }

  const stopIndex=selectedStop ? stops.indexOf(selectedStop) : -1;
  const detail=selection?.type==='track' ? track.at(selection.meters) : undefined;
  const detailNext=detail ? stops.find(s=>s.position.meters>detail.meters+.01) : undefined;
  const detailPrevious=detail ? stops.findLast(s=>s.position.meters<=detail.meters+.01) : undefined;
  const completeLength=variants.filter(v=>v.directionId===variant.directionId).length;
  return <main className="workspace">
    <TrackingPanel routes={trackingRoutes} onTrackingChange={setLiveState}/>
    <button className="outline" onClick={()=>{setExplorer(v=>!v);setPosition(null);setSelection(null);}}>{explorer?'Return to live map':'Open research explorer (simulation)'}</button>
    <p>{explorer?'Research mode — marker is a simulation or recorded GPS, not your live location.':showTrain?'Estimated live train position — experimental.':'No confirmed train position. Map shows railway geography only.'}</p>
    <section className="intro">
      <div><div className="eyebrow"><span/> TEL AVIV LIGHT RAIL</div>
        <h1>Red Line Explorer</h1>
        <p>Explore the track, stations, and tunnels of the Tel Aviv Red Line.</p>
      </div>
      <button className="outline source-button" onClick={()=>setShowSources(!showSources)} aria-expanded={showSources}><Database size={15}/> Data sources</button>
    </section>
    {showSources && <section className="source-panel" aria-label="Data sources">
      <div><strong>Geographic snapshot v1</strong><p>Ministry feed {snapshot.metadata.release.feedDate.slice(0,10)} · OSM extract {osm.timestamp.slice(0,10)}. Tunnel colors reflect alignment with mapped OSM track tags. Portal markers use OSM nodes.</p></div>
      <div className="source-links"><a href={snapshot.metadata.repository} target="_blank" rel="noreferrer">GTFS source</a><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OSM attribution</a><a href={dataFolder+'routes.geojson'} download>GeoJSON</a><a href={dataFolder+'routes.json'} download>JSON</a></div>
    </section>}
    <div className="viewbar">
      <div className="views" aria-label="Map view">
        <button className={!research?'active':''} aria-pressed={!research} onClick={()=>chooseView(false)}><RouteIcon size={16}/> Full Red Line</button>
        <button className={research?'active':''} aria-pressed={research} onClick={()=>chooseView(true)}><Crosshair size={16}/> Research segment</button>
      </div>
      <div className="view-meta"><span className="line-pill">R{variant.line}</span><span>{research?'Arlozorov – Kroll':`${completeLength} service variants`}</span></div>
    </div>
    <div className="layout">
      <section className="map-card" aria-label="Railway visualization">
        <div className="map-head">
          <div className="map-title"><Layers3 size={17}/><strong>Route map</strong></div>
          <div className="switches">
            <label><input type="checkbox" checked={showPoints} onChange={e=>setShowPoints(e.target.checked)}/> Geometry points</label>
            <label><input type="checkbox" checked={showOSM} onChange={e=>setShowOSM(e.target.checked)}/> OSM overlay</label>
          </div>
        </div>
        <RailwayMap route={route} variants={variants} variant={variant} stations={stations} osm={osm}
          research={research} points={showPoints} comparison={showOSM} follow={explorer?follow:showTrain} meters={meters} showTrain={showTrain}
          gps={explorer?gps:undefined} events={explorer?journey?.events:undefined} gpsLayers={gpsLayers} gpsIndex={gpsIndex} onGpsSelect={setGpsIndex}
          selected={selectedStop?.station.id??null} onTrack={inspectTrack} onStation={selectStop} onOtherStation={selectOtherStation} onOtherTrack={selectOtherTrack}/>
        <div className="legend" aria-label="Map legend">
          <span><i style={{background:levelColor.surface}}/> Above ground</span>
          <span><i style={{background:levelColor.underground}}/> Underground</span>
          <span><i style={{background:levelColor.unknown}}/> Unknown</span>
          <span><i className="portal-key"/> Tunnel transition</span>
          {showOSM && <span><i className="osm-key"/> OSM geometry</span>}
        </div>
      </section>
      <aside className="side">
        <section className="route-card">
          <div className="section-label"><RouteIcon size={16}/> SERVICE & DIRECTION</div>
          <label className="field">Variant
            <select value={variant.line} onChange={e=>chooseVariant(variants.find(v=>v.line===e.target.value && v.directionId===variant.directionId)!,research)}>
              <option value="1">R1 · Petah Tikva ↔ Bat Yam</option>
              <option value="3">R3 · Kiriyat Arieh ↔ Elifelet</option>
            </select>
          </label>
          <button className="direction" onClick={()=>chooseVariant(variants.find(v=>v.line===variant.line && v.directionId!==variant.directionId)!,research)}>
            <ArrowDownUp size={15}/><span>Toward <strong>{stops.at(-1)!.station.nameEn}</strong></span>
          </button>
        </section>
        <section className="journey-card">
          {selection && <div className="inspection">
            <div className="inspection-head"><strong>{selectedStop?.station.nameEn ?? 'Track position'}</strong><button className="icon-button" aria-label="Close details" onClick={()=>setSelection(null)}><X size={17}/></button></div>
            {selectedStop && <>
              <p className="hebrew" lang="he">{selectedStop.station.nameHe}</p>
              <dl>
                <div><dt>Station code</dt><dd>{selectedStop.station.id}</dd></div>
                <div><dt>Platform / GTFS ID</dt><dd>{selectedStop.platform.code} / {selectedStop.platform.id}</dd></div>
                <div><dt>Platform latitude, longitude</dt><dd>{selectedStop.platform.coordinates[1].toFixed(6)}, {selectedStop.platform.coordinates[0].toFixed(6)}</dd></div>
                <div><dt>Station centroid</dt><dd>{selectedStop.station.coordinates[1].toFixed(6)}, {selectedStop.station.coordinates[0].toFixed(6)}</dd></div>
                <div><dt>Route distance</dt><dd>{km(selectedStop.position.meters)} km</dd></div>
                <div><dt>From previous stop</dt><dd>{stopIndex>0 ? m(selectedStop.position.meters-stops[stopIndex-1].position.meters):'—'}</dd></div>
                <div><dt>To next stop</dt><dd>{stops[stopIndex+1] ? m(stops[stopIndex+1].position.meters-selectedStop.position.meters):'—'}</dd></div>
                <div><dt>Scheduled to next</dt><dd>{selectedStop.scheduled ? duration(selectedStop.scheduled.median)+' median' : '—'}</dd></div>
              </dl>
            </>}
            {detail && <dl>
              <div><dt>Latitude, longitude</dt><dd>{detail.coordinates[1].toFixed(6)}, {detail.coordinates[0].toFixed(6)}</dd></div>
              <div><dt>Route distance</dt><dd>{m(detail.meters)}</dd></div>
              <div><dt>Heading</dt><dd>{detail.heading.toFixed(1)}°</dd></div>
              <div><dt>Previous stop</dt><dd>{detailPrevious?.station.nameEn ?? '—'}</dd></div>
              <div><dt>Next stop</dt><dd>{detailNext?.station.nameEn ?? '—'}</dd></div>
              <div><dt>Distance to next</dt><dd>{detailNext ? m(detailNext.position.meters-detail.meters):'—'}</dd></div>
              <div><dt>Track level</dt><dd className="level-value">{track.levelAt(detail.meters)}</dd></div>
            </dl>}
          </div>}
          <div className="journey-head"><div className="section-label"><MapPin size={16}/> {research?'RESEARCH JOURNEY':'ROUTE STATIONS'}</div><p>{listed.length} stations <span>·</span> {km(end-start)} km</p></div>
          <ol className="station-list">
            {listed.map(stop=><li key={stop.station.id}><button className={selectedStop?.station.id===stop.station.id?'selected':''} onClick={()=>selectStop(stop)}>
              <span className="station-dot"/><span className="station-text"><strong>{stop.station.nameEn}</strong><span lang="he">{stop.station.nameHe}</span></span>
              <span className="station-distance">{km(stop.position.meters-start)} km</span><ChevronRight size={14} className="station-chevron"/>
            </button></li>)}
          </ol>
        </section>
      </aside>
    </div>
    {explorer && <JourneyPanel route={route} journey={journey} setJourney={setJourney} index={gpsIndex} setIndex={setGpsIndex} layers={gpsLayers} setLayers={setGpsLayers}/>}
    {explorer && !journey && <section className="position-card" aria-label="Train position controls">
      <div className="position-head"><span className="position-icon"><TrainFront size={19}/></span><div><strong>Train position</strong><span className="position-caption">Manual distance along the route</span></div>
        <label className="follow"><input type="checkbox" checked={follow} onChange={e=>setFollow(e.target.checked)}/> Follow train</label>
      </div>
      <div className="slider-line">
        <span>0 km</span><input type="range" aria-label="Distance along the selected route" aria-valuetext={km(meters-start)+' kilometers'} min={start} max={end} step="any" value={meters}
          style={{background:`linear-gradient(to right,#df464d ${100*(meters-start)/(end-start)}%,#e9ebee 0)`}}
          onChange={e=>{setPosition(Number(e.target.value));setSelection(null);}}/><span>{km(end-start)} km</span>
      </div>
      <div className="position-readout"><strong>{km(meters-start)} km</strong><span><ArrowRight size={14}/> {previous?.station.nameEn ?? 'Route start'}{next ? ' → '+next.station.nameEn : ''}</span><span className="heading">{current.heading.toFixed(0)}° heading</span></div>
    </section>}
    <footer><CircleHelp size={14}/> Select a station or track segment to inspect its coordinates and distances.</footer>
  </main>;
}

createRoot(document.getElementById('root')!).render(<App/>);
