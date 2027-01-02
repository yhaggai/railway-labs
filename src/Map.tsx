import {addStationBuildings,addExit,layoutExits} from './ExitMap.tsx';
import {beilinsonLandmarks,exits} from './exits.ts';
import { useEffect, useRef } from 'react';
import L from 'leaflet';
import { LocateFixed } from 'lucide-react';
import type { Coord, OSMData, Variant, Level } from './model.ts';
import type { Route, Stop } from './routes.ts';
import 'leaflet/dist/leaflet.css';
import type { AnalyzedFix, JourneyEvent } from './journey.ts';
import { nearestFix } from './JourneyPanel.tsx';
import type { JourneyLayers } from './JourneyPanel.tsx';

export const levelColor: Record<Level,string> = { surface:'#df464d', underground:'#7353bf', unknown:'#45576b' };
const latLng = ([lon,lat]:Coord): L.LatLngTuple => [lat,lon];
function label(text:string) {
  const span=document.createElement('span');
  span.textContent=text;
  return span;
}
type Props = {
  gps?:AnalyzedFix[]; events?:JourneyEvent[]; gpsLayers?:JourneyLayers; gpsIndex?:number; onGpsSelect?:(index:number)=>void;
  route:Route; variants:Variant[]; variant:Variant; stations:Stop[]; osm:OSMData; research:boolean;
  points:boolean; comparison:boolean; follow:boolean; meters:number; showTrain?:boolean; selected:number|null;
  onTrack:(meters:number)=>void; onStation:(stop:Stop)=>void; onOtherStation:(platformId:number)=>void; onOtherTrack:(variant:Variant,point:Coord)=>void;
};

export function RailwayMap(props:Props) {
  const container=useRef<HTMLDivElement>(null);
  const mapRef=useRef<L.Map|null>(null);
  const layers=useRef<L.LayerGroup|null>(null);
  const gpsGroup=useRef<L.LayerGroup|null>(null);
  const gpsSelected=useRef<L.LayerGroup|null>(null);
  const train=useRef<L.Marker|null>(null);
  const fitRef=useRef<()=>void>(()=>{});
  const latest=useRef(props);
  latest.current=props;

  useEffect(()=>{
    const map=L.map(container.current!,{zoomControl:false,preferCanvas:false}).setView([32.08,34.8],12);
    mapRef.current=map;
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
      maxZoom:19, attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
    }).addTo(map);
    L.control.zoom({position:'topright'}).addTo(map);
    L.control.scale({imperial:false,position:'bottomright'}).addTo(map);
    layers.current=L.layerGroup().addTo(map);
    gpsGroup.current=L.layerGroup().addTo(map);
    gpsSelected.current=L.layerGroup().addTo(map);
    train.current=L.marker([0,0],{ interactive:false, zIndexOffset:800 });
    const resize=new ResizeObserver(()=>map.invalidateSize({pan:false}));
    resize.observe(container.current!);
    return ()=>{resize.disconnect();map.remove();mapRef.current=null;};
  },[]);

  const {route,variant,variants,osm,research,stations,points,comparison,selected,meters,follow,showTrain=true}=props;
  useEffect(()=>{
    const map=mapRef.current!;
    const fit=()=>{
      const coords=research ? route.track.slice(route.research[0].position.meters,route.research.at(-1)!.position.meters)
        : variants.filter(v=>v.directionId===variant.directionId).flatMap(v=>v.geometry.coordinates);
      map.fitBounds(L.latLngBounds(coords.map(latLng)),{padding:[52,65],maxZoom:14,animate:false});
    };
    fitRef.current=fit;
    fit();
  },[route,variant,variants,research]);

  useEffect(()=>{
    const map=mapRef.current!;
    const group=L.layerGroup();
    if(stations.some(s=>s.station.id===36322)){
      addStationBuildings(group);
      for(const {name,lat,lon} of beilinsonLandmarks.slice(1)){
        L.tooltip({permanent:true,direction:'center',className:'destination-tag'})
          .setLatLng([lat,lon]).setContent(name).addTo(group);
      }
    }
    const markers:L.Marker[]=[];
    for(const row of exits){
      const station=stations.find(s=>s.station.id===row[0])?.station;
      if(station)markers.push(addExit(group,row));
    }
    const refresh=()=>{
      if(map.getZoom()<16){group.remove();return;}
      group.addTo(map);
      layoutExits(map,markers);
    };
    map.on('zoomend',refresh);
    refresh();
    return ()=>{map.off('zoomend',refresh);group.remove();};
  },[stations]);

  useEffect(()=>{
    const group=layers.current!;
    group.clearLayers();
    const {track}=route;
    const limits=research ? [route.research[0].position.meters,route.research.at(-1)!.position.meters] : [0,track.length];
    const activeEdge=(coords: Coord[], color:string, weight:number, opacity:number)=>{
      const line=L.polyline(coords.map(latLng),{color,weight,opacity,bubblingMouseEvents:false,smoothFactor:0}).addTo(group);
      line.on('click',e=>latest.current.onTrack(track.project([e.latlng.lng,e.latlng.lat]).meters));
    };
    for(const other of variants.filter(v=>v.line!==variant.line && v.directionId===variant.directionId)) {
      L.polyline(other.geometry.coordinates.map(latLng),{color:'#7a8291',weight:5,opacity:.48,smoothFactor:0})
        .on('click',e=>latest.current.onOtherTrack(other,[e.latlng.lng,e.latlng.lat])).addTo(group);
    }
    if(comparison) {
      for(const way of osm.ways.filter(w=>w.tags['name:en']==='Red Line')) {
        L.polyline(way.coordinates.map(latLng),{color:'#007b82',weight:2,dashArray:'4 5',opacity:.9,smoothFactor:0,interactive:false}).addTo(group);
      }
      for(const platform of osm.platforms.filter(w=>w.coordinates.some(c=>track.project(c).offset<65))) {
        L.polyline(platform.coordinates.map(latLng),{color:'#078b81',weight:3,opacity:.8})
          .bindTooltip(label('OSM platform way '+platform.id)).addTo(group);
      }
    }
    activeEdge(track.geometry.coordinates,'#727d91',8,.42);
    for(const interval of track.intervals) {
      const start=Math.max(interval.start,limits[0]);
      const end=Math.min(interval.end,limits[1]);
      if(start>=end) continue;
      activeEdge(track.slice(start,end),'#fff',9,.94);
      activeEdge(track.slice(start,end),levelColor[interval.level],5,1);
    }
    if(points) for (const coord of track.geometry.coordinates) {
      L.circleMarker(latLng(coord),{radius:2.5,color:'#203348',weight:1,fillColor:'#fff',fillOpacity:1})
        .on('click',()=>latest.current.onTrack(track.project(coord).meters)).addTo(group);
    }
    for(const portal of osm.portals) {
      const offset=track.project(portal.coordinates).offset;
      if(offset>35 && research) continue;
      L.circleMarker(latLng(portal.coordinates),{radius:4,color:'#fff',weight:1.5,fillColor:'#302249',fillOpacity:1})
        .bindTooltip(label('Mapped tunnel transition · OSM '+portal.id))
        .on('click',function(this:L.CircleMarker){this.bindPopup(label('Mapped tunnel transition · OSM node '+portal.id)).openPopup();}).addTo(group);
    }
    const activeIds=new Set(route.stops.map(s=>s.station.id));
    const highlighted=new Set((research ? route.research : route.stops).map(s=>s.station.id));
    for(const stop of stations) {
      const active=activeIds.has(stop.station.id);
      const highlightedStop=highlighted.has(stop.station.id);
      const chosen=selected===stop.station.id;
      const icon=L.divIcon({className:'station-marker'+(chosen?' chosen':'')+(highlightedStop?' highlighted':''),
        iconSize:[16,16],iconAnchor:[8,8],html:'<span></span>'});
      const marker=L.marker(latLng(stop.platform.coordinates),{icon,alt:stop.station.nameHe,zIndexOffset:chosen?500:0})
        .bindTooltip(label(stop.station.nameHe),{permanent:highlightedStop || !research,direction:'top',offset:[0,-7],className:'station-label'})
        .on('click',()=>active ? latest.current.onStation(stop) : latest.current.onOtherStation(stop.platform.id)).addTo(group);
      marker.getElement()?.setAttribute('aria-label',stop.station.nameEn+' · '+stop.station.nameHe);
    }
    if(comparison) {
      // Put the thin comparison tracks above GTFS strokes so both remain visible where they coincide.
      group.eachLayer(layer=>{if(layer instanceof L.Polyline && layer.options.dashArray) layer.bringToFront();});
    }
  },[route,variant,variants,osm,research,stations,points,comparison,selected]);

  useEffect(()=>{
    const map=mapRef.current!, marker=train.current!;
    if(!showTrain){marker.remove();return;}
    const position=route.track.at(meters);
    const coordinate=latLng(position.coordinates);
    train.current!.setLatLng(coordinate).setIcon(L.divIcon({
      className:'train-marker', iconSize:[32,32], iconAnchor:[16,16],
      html:`<span style="transform:rotate(${position.heading}deg)">▲</span>`,
    }));
    if(!map.hasLayer(marker)) marker.addTo(map);
    if(follow) mapRef.current!.panTo(coordinate,{animate:false});
  },[route,meters,follow,showTrain]);

  const {gps,events,gpsLayers,gpsIndex}=props;
  useEffect(()=>{
    const group=gpsGroup.current!;
    group.clearLayers();
    if(!gps?.length || !gpsLayers) return;
    for(const [i,f] of gps.entries()){
      const raw=latLng(f.coordinates), projected=latLng(f.projected.coordinates);
      if(gpsLayers.accuracy) L.circle(raw,{radius:f.fix.accuracy,color:'#3479bc',weight:1,fillOpacity:.035,interactive:false}).addTo(group);
      if(gpsLayers.error) L.polyline([raw,projected],{color:'#778898',weight:1,dashArray:'3 4',interactive:false}).addTo(group);
      if(gpsLayers.raw) L.circleMarker(raw,{radius:4,color:'#225b99',weight:1,fillColor:'#438fe0',fillOpacity:.75,bubblingMouseEvents:false})
        .bindTooltip(label(f.seconds.toFixed(1)+' s · accuracy '+f.fix.accuracy.toFixed(1)+' m')).on('click',()=>latest.current.onGpsSelect?.(i)).addTo(group);
      if(gpsLayers.projected) L.circleMarker(projected,{radius:3,color:'#167d51',weight:1,fillColor:'#2fbf83',fillOpacity:.9,bubblingMouseEvents:false})
        .bindTooltip(label(f.seconds.toFixed(1)+' s · projected '+f.projected.meters.toFixed(1)+' m')).on('click',()=>latest.current.onGpsSelect?.(i)).addTo(group);
    }
    for(const e of events??[]){
      const arrival=e.name==='Arrived at station', tunnel=e.name==='Entered tunnel'||e.name==='Exited tunnel';
      if(!(arrival&&gpsLayers.arrivals||tunnel&&gpsLayers.tunnels)) continue;
      const i=nearestFix(gps,e.seconds), f=gps[i];
      L.circleMarker(latLng(f.coordinates),{radius:8,color:arrival?'#9a51c5':'#d18b19',weight:3,fillOpacity:0,bubblingMouseEvents:false})
        .bindTooltip(label(e.name+' · '+e.seconds.toFixed(1)+' s · nearest GPS fix '+(f.seconds-e.seconds).toFixed(1)+' s from event')).on('click',()=>latest.current.onGpsSelect?.(i)).addTo(group);
    }
  },[gps,events,gpsLayers]);
  useEffect(()=>{
    const group=gpsSelected.current!;
    group.clearLayers();
    const f=gps?.[gpsIndex??0];
    if(!f||!gpsLayers) return;
    if(gpsLayers.raw) L.circleMarker(latLng(f.coordinates),{radius:9,color:'#143d73',weight:3,fillOpacity:0,interactive:false}).addTo(group);
    if(gpsLayers.projected) L.circleMarker(latLng(f.projected.coordinates),{radius:7,color:'#116644',weight:3,fillOpacity:0,interactive:false}).addTo(group);
  },[gps,gpsIndex,gpsLayers]);
  return <div className="map-wrap">
    <div className="leaflet-map" ref={container} aria-label="Map of the Tel Aviv Red Line" />
    <button className="map-fit" type="button" title="Fit route" aria-label="Fit route" onClick={()=>fitRef.current()}><LocateFixed size={18}/></button>
  </div>;
}
