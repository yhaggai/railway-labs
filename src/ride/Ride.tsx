import {stationDestination} from './network.ts';
import {entrances,stationViews,type StationView} from './railStations.ts';
import {ExitMap} from '../ExitMap.tsx';
import {exits} from '../exits.ts';
import {useEffect,useRef,useState} from 'react';
import {Car,TrainFront,Sun,Sunrise,Sunset,Moon,Cloud,CloudRain,CloudFog,ArrowLeft,ArrowLeftRight,Camera,ChevronDown,Maximize,Minimize,Orbit,Pause,Play,MapPin,View,Map as MapIcon,RotateCcw} from 'lucide-react';
import {times,conditions,type Time,type Weather} from './atmosphere.ts';
import {useLocalWeather} from './useLocalWeather.ts';
import {fadeEnd} from './daylight.ts';
import {startRide} from './scene.ts';
import type {RideTarget,View as Preset} from './scene.ts';
import type {CandidateRoute,TrackingState} from '../tracking.ts';
import './ride.css';

const timeIcons={sunrise:Sunrise,day:Sun,sunset:Sunset,night:Moon};
const weatherIcons={clear:Sun,cloudy:Cloud,rain:CloudRain,fog:CloudFog};

type Props={
  routes:CandidateRoute[];current:TrackingState;source:'live'|'replay';
  initialDemo:boolean;enableLive:()=>void;close:()=>void;playing:boolean;toggle:()=>void;
  index:number;count:number;seek:(i:number)=>void;
};

function Viewport({target,preset,locate,follow,navigate}:{navigate:(id:number)=>void;follow:()=>void;locate:(name:string)=>void;target:RideTarget;preset:{id:Preset}}){
  const [overview,setOverview]=useState(false);
  const onStation=useRef(navigate);onStation.current=navigate;
  const bearing=useRef(0);
  const dial=useRef<SVGSVGElement>(null);
  const overlay=useRef<HTMLDivElement>(null);
  const ref=useRef<HTMLCanvasElement>(null);
  const latest=useRef(target);latest.current=target;
  const controller=useRef<ReturnType<typeof startRide>|null>(null);
  const [warning,setWarning]=useState('');
  const [loading,setLoading]=useState(true);
  useEffect(()=>{
    const canvas=ref.current!;
    try{
      controller.current=startRide(canvas,overlay.current!,()=>latest.current,locate,()=>setWarning('חלק מנתוני העיר לא נטענו'),()=>setLoading(false),north=>{
        bearing.current=north;
        if(dial.current)dial.current.style.transform='rotate('+north+'rad)';
      },setOverview,id=>onStation.current(id));
    }catch(error){
      console.error(error);setWarning('לא ניתן להפעיל תלת־ממד. יש לפתוח בדפדפן עם תמיכה ב־WebGL 2.');
    }
    return ()=>{controller.current?.dispose();controller.current=null;};
  },[]);
  useEffect(()=>{controller.current?.preset(preset.id);},[preset]);
  return <><canvas ref={ref} aria-label="מבט על העיר מעל המסלול" /><div ref={overlay} className="city-labels"/>
    {!loading&&!(preset.id in stationViews)&&<button className="ride-network" onClick={()=>overview?follow():controller.current?.overview()}>
      {overview?<><TrainFront size={17}/>חזרה לרכבת</>:<><MapIcon size={17}/>R1 + R3</>}
    </button>}
    {overview&&<div className="network-key" dir="ltr"><b>R1</b><b>R3</b><span>מקווקו · מנהרה</span></div>}
    {!loading&&<button type="button" className="ride-compass" title="יישור המבט לצפון" aria-label="יישור המבט לצפון" onClick={()=>controller.current?.north()}>
      <svg ref={dial} style={{transform:'rotate('+bearing.current+'rad)'}} viewBox="0 0 40 40" width="40" height="40" aria-hidden="true">
        <text x="20" y="10" fill="white" textAnchor="middle" fontSize="10">N</text>
        <path d="M20 12 14 22 20 20 26 22Z" fill="#ff5266"/>
        <path d="M20 34 14 22 20 20 26 22Z" fill="#eef5fa"/>
      </svg>
    </button>}<div className="above-dot" aria-label="מיקום משוער מעל הקרקע"/>{loading&&!warning&&<span className="city-loading" role="status">טוען את העיר…</span>}{warning&&<p className="ride-warning" role="alert">{warning}</p>}</>;
}

export default function Ride({routes,current,source,initialDemo,enableLive,close,playing,toggle,index,count,seek}:Props){
  const [demo,setDemo]=useState(initialDemo);
  const [range,setRange]=useState(fadeEnd);
  const [showCars,setShowCars]=useState(true);
  const [hd,setHd]=useState(true);
  const [immersive,setImmersive]=useState(false);

  const [showWalk,setShowWalk]=useState(false);
  const [exitId,setExitId]=useState<number|null>(null);
  const [street,setStreet]=useState('');

  const demoRoutes=routes.filter(({line,route})=>
    (line==='1' && route.stops[0].station.nameHe==='הקוממיות') ||
    (line==='3' && route.stops[0].station.nameHe==='אליפלט')
  );
  const [entry]=useState(()=>{
    const params=new URLSearchParams(location.hash.slice('#ride?'.length));
    const selected=routes.find(r=>r.line===params.get('line') && String(r.directionId)===params.get('direction'));
    const stop=selected?.route.stops.find(s=>String(s.station.id)===params.get('station'));
    const time=Object.keys(times).find(key=>key===params.get('time')) as Time|undefined;
    const weather=Object.keys(conditions).find(key=>key===params.get('weather')) as Weather|undefined;
    const tour=Object.keys(stationViews).find(k=>k===params.get('tour')) as StationView|undefined;
    return {tour,close:params.get('view')==='train',auto:params.get('auto')==='1',time,weather,id:selected?.id??demoRoutes[0].id, meters:stop?.position.meters, paused:!!stop};
  });
  const [auto,setAuto]=useState(entry.auto);
  const [manual,setManual]=useState({
    time:entry.time??'day', weather:entry.weather??'clear'
  });
  const local=useLocalWeather(auto);
  const time=auto?local.time:manual.time;
  const weather=auto && local.weather?local.weather:manual.weather;
  function selectScene(time:Time,weather:Weather){
    setManual({time,weather});
    setAuto(false);
  }
  const SceneIcon=weather==='clear'?timeIcons[time]:weatherIcons[weather];
  const [rate,setRate]=useState(1);
  const legTime=useRef(0);
  const [moving,setMoving]=useState(!entry.paused);
  const [meters,setMeters]=useState(entry.meters??11285);
  const [variant,setVariant]=useState(entry.id);
  const [preset,setPreset]=useState<{id:Preset}>({id:entry.tour??(entry.close?'train':'chase')});
  const visit=preset.id in stationViews?preset.id as StationView:null;
  const [backView,setBackView]=useState<Preset>(entry.close?'train':'chase');
  const [hint,setHint]=useState(true);
  const service=routes.find(r=>r.id===(demo?variant:current.routeId));
  const route=service?.route;
  // A platform fix can land ahead of the train. Follow the filter's blended
  // approach until it confirms arrival instead of snapping to that fix.
  const inbound=route?.stops.findIndex(s=>s.station.nameHe===current.nextStation)??-1;
  // The track can extend beyond the terminal platform.
  const start=route?.stops[0].position.meters??0;
  const end=route?.stops.at(-1)?.position.meters??start;
  const demoMeters=Math.max(start,Math.min(meters,end));
  const finished=demo&&demoMeters===end;
  const distance=demo?demoMeters:route&&current.progressKind==='estimated'&&current.progress!==null&&inbound>0?
    route.stops[inbound-1].position.meters*(1-current.progress)+route.stops[inbound].position.meters*current.progress:
    current.meters;
  const ready=route&&distance!==null;
  const previous=route?.stops.findLast(s=>s.position.meters<=(distance??0));
  const next=route?.stops.find(s=>s.position.meters>(distance??0));
  const arrived=demo?(previous?.position.meters===demoMeters?previous.station.nameHe:null):current.atStation;
  const stationId=previous?.station.id??route?.stops[0].station.id;
  useEffect(()=>{
    if(!demo || !service?.line || service.directionId==null || stationId==null)return;
    const params=new URLSearchParams({
      line:service.line, direction:String(service.directionId), station:String(stationId)
    });
    if(visit)params.set('tour',visit);
    if((visit?backView:preset.id)==='train')params.set('view','train');
    if(auto)params.set('auto','1');
    else {
      if(time!=='day')params.set('time',time);
      if(weather!=='clear')params.set('weather',weather);
    }
    const hash='#ride?'+params;
    if(location.hash!==hash)history.replaceState(history.state,'',hash);
  },[demo,service,stationId,auto,time,weather,preset.id]);
  const exitStop=route?.stops.filter(s=>exits.some(r=>r[0]===s.station.id))
    .sort((a,b)=>Math.abs(a.position.meters-(distance??0))-Math.abs(b.position.meters-(distance??0)))[0];
  const run=demo?!visit&&moving&&!finished&&exitId===null:source==='live'||playing;
  useEffect(()=>{
    const prev=document.body.style.overflow;document.body.style.overflow='hidden';
    const escape=(e:KeyboardEvent)=>{
      if(e.key==='Escape' && !document.querySelector('.ride-scenery:popover-open'))close();
    };
    window.addEventListener('keydown',escape);
    return ()=>{document.body.style.overflow=prev;window.removeEventListener('keydown',escape);};
  },[close]);
  useEffect(()=>{
    const id=setTimeout(()=>setHint(false),6500);return ()=>clearTimeout(id);
  },[]);
  // Measure station dwell and acceleration in simulated seconds.
  useEffect(()=>{legTime.current=arrived?-6:0;},[route,next,arrived]);
  useEffect(()=>{
    if(!demo||!run||!route||!next)return;
    const destination=next.position.meters;
    let last=performance.now();
    const id=window.setInterval(()=>{
      const now=performance.now(),dt=Math.min(200,now-last)*rate/1000;last=now;
      if(document.hidden)return;
      legTime.current+=dt;
      const elapsed=legTime.current;
      if(elapsed<=0)return;
      setMeters(m=>{
        const left=destination-m;
        if(left<.1)return destination;
        const speed=Math.min(14,1+elapsed*1.25,Math.sqrt(2.4*left));
        return Math.min(destination,m+speed*Math.min(dt,elapsed));
      });
    },50);
    return ()=>clearInterval(id);
  },[demo,run,route,next,rate]);
  const mode=source==='live'?'מעקב חי':'הקלטה';
  const station=arrived??(demo?next?.station.nameHe??'סוף המסלול':current.nextStation??'ממתין לזיהוי');
  const segment=next&&previous&&distance!==null?(distance-previous.position.meters)/(next.position.meters-previous.position.meters):null;
  const [turn,setTurn]=useState(0);
  const reverse=service && routes.find(r=>r.line===service.line && r.id!==service.id);
  function navigate(id:number){
    const destination=stationDestination(routes,service,id);
    if(!destination)return;
    setDemo(true);
    setMoving(false);
    setVariant(destination.service.id);
    setMeters(destination.meters);
    setPreset({id:'train'});
  }
  function reverseDirection(){
    if(!reverse || !previous)return;
    const stops=reverse.route.stops;
    const start=stops.find(stop=>stop.station.id===previous.station.id);
    const finish=stops.find(stop=>stop.station.id===next?.station.id);
    if(!start)return;
    const from=start.position.meters;
    setMeters(finish && segment!==null ? from+(finish.position.meters-from)*segment : from);
    setTurn(value=>value+1);
    setVariant(reverse.id);
  }
  const progress=arrived?1:demo?segment:current.progress;
  const origin=demo&&arrived&&previous===route?.stops[0];
  const percent=origin?'0%':arrived?'100%':progress==null?'—':Math.min(99,Math.max(0,Math.round(progress*100)))+'%';
  const phase=finished?'תחנה סופית':arrived?'בתחנה':!demo&&!current.nextStation?'':'בדרך אל';
  const estimated=!demo&&(current.status==='uncertain'||current.progressKind==='estimated');
  const readout=finished?'סיום':origin?'מוצא':arrived?'הגעה':estimated?'משוער':'במקטע';
  const playback=finished?'הפעלת ההדגמה מהתחלה':run?'השהיה':'ניגון';
  function togglePlayback(){
    if(!demo){toggle();return;}
    if(finished)setMeters(start);
    setMoving(!run);
  }
  const presets:[Preset,string,typeof View][]=[['chase','מבט קדימה',Camera],['train','מבט מקרוב על הרכבת',TrainFront],['side','מהצד',View],['aerial','מבט על',MapIcon]];
  return <div className={immersive&&ready?"ride immersive":"ride"} dir="rtl" role="dialog" aria-modal="true" aria-label="העיר שמעליי">
    {ready?<Viewport navigate={navigate} follow={()=>setPreset({id:'train'})} locate={setStreet} target={{showWalk,openExits:setExitId,network:demoRoutes,route,meters:distance,playing:run,rate:demo?rate:1,showCars,demo,hd,turn,range,time,weather}} preset={preset}/>:
      <div className="ride-empty"><MapPin size={42}/><h2>{source==='replay'&&!count?'יש לטעון הקלטה במסך הראשי':'ממתין לזיהוי נסיעה'}</h2><p>כשהמיקום והכיוון יזוהו, נציג את העיר שמעל המסלול.</p><button onClick={()=>setDemo(true)}>נסיעת הדגמה</button></div>}
    {ready&&<button className="ride-expand" onClick={()=>setImmersive(!immersive)}
      aria-label={immersive?'הצגת פרטי הנסיעה':'תצוגת עיר נקייה'} title={immersive?'הצגת פרטי הנסיעה':'תצוגת עיר נקייה'}>
      {immersive?<Minimize size={19}/>:<Maximize size={19}/>}
    </button>}
    {ready&&!immersive&&<>
      <button className="ride-cars" aria-label="מכוניות בכביש" aria-pressed={showCars}
        title={showCars?'הסתרת מכוניות':'הצגת מכוניות'} onClick={()=>setShowCars(value=>!value)}>
        <Car size={21}/>
      </button>
      <button className="ride-scenery-toggle" popoverTarget="ride-scenery"
        aria-label="שעה ומזג אוויר" title={times[time]+' · '+conditions[weather]}>
        <SceneIcon size={20}/>
      </button>
      <div className="ride-scenery" id="ride-scenery" popover="auto">
        <button className="ride-auto" aria-pressed={auto} onClick={()=>setAuto(!auto)}>
          סנכרון אוטומטי · תל אביב
        </button>
        {auto&&<p role="status">
          {local.failed
            ? (local.weather?'העדכון נכשל · מוצג מזג האוויר האחרון':'אין נתוני מזג אוויר · השעה משוערת')
            : local.weather?times[time]+' · '+conditions[weather]:'מעדכן מזג אוויר…'}
          {' · '}<a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>
        </p>}
        <strong>שעה ביום</strong>
        <div>
          {(Object.keys(times) as Time[]).map(key=>{
            const Icon=timeIcons[key];
            return <button key={key} aria-pressed={time===key} onClick={()=>selectScene(key,weather)}>
              <Icon size={19}/>{times[key]}
            </button>;
          })}
        </div>
        <strong>מזג אוויר</strong>
        <div>
          {(Object.keys(conditions) as Weather[]).map(key=>{
            const Icon=weatherIcons[key];
            return <button key={key} aria-pressed={weather===key} onClick={()=>selectScene(time,key)}>
              <Icon size={19}/>{conditions[key]}
            </button>;
          })}
        </div>
      </div>
    </>}
    {ready&&!visit&&!immersive&&exitStop&&<button className="ride-exits" onClick={()=>setExitId(exitStop.station.id)}><MapPin size={15}/>יציאות</button>}
    {exitId!==null&&route&&<ExitMap showWalk={showWalk} toggleWalk={()=>setShowWalk(value=>!value)} key={service?.id} stops={route.stops} initial={route.stops.some(s=>s.station.id===exitId)?exitId:exitStop!.station.id} close={()=>setExitId(null)}
      tour={demo?(id,ref)=>{
        const entry=entrances.find(e=>e.station===id&&e.ref===ref);
        if(entry){
          setExitId(null);
          setBackView(preset.id);
          setPreset({id:entry.key});
        }
      }:undefined}/>}
    {ready&&demo&&!immersive&&<div className="rail-visits">
      <select aria-label="סיור בתחנות וביציאות" value={visit??''} onChange={e=>{
        if(!visit)setBackView(preset.id);
        setPreset({id:(e.target.value||backView) as Preset});
      }}>
        <option value="">{visit?'חזרה לנסיעה':'סיור בתחנות רכבת'}</option>
        {['רכבת ישראל','דנקל · מתחמי יציאות','אתרים בסביבה'].map((name,i)=><optgroup key={name} label={name}>
          {Object.entries(stationViews).filter(([id,site])=>(site.venue?2:Number(id==='arlo'||id.startsWith('exit-')))===i)
            .map(([id,item])=><option key={id} value={id}>{item.title}</option>)}
        </optgroup>)}
      </select>
      {visit&&<button onClick={()=>setPreset({id:backView})}>חזרה לנסיעה</button>}
    </div>}
    <div className="ride-top">
      <div className="ride-modes">
        <button aria-pressed={!demo} onClick={()=>{if(visit)setPreset({id:backView});if(demo)setStreet('');enableLive();setDemo(false);history.replaceState(history.state,'','#follow');}}><i/>{mode}</button>
        <button aria-pressed={demo} onClick={()=>setDemo(true)}>הדגמה</button>
      </div>
      <button className="ride-close" onClick={close} aria-label="חזרה למעקב"><ArrowLeft size={20}/></button>
    </div>
    {ready&&<div className="ride-cameras">
      {presets.map(([id,title,Icon])=><button key={id} title={title} aria-label={title} aria-pressed={preset.id===id} onClick={()=>setPreset({id})}><Icon size={20}/></button>)}
      <select className="ride-range" dir="ltr" aria-label="מרחק תצוגה" title="מרחק תצוגה"
        value={range} onChange={e=>setRange(Number(e.target.value))}>
        <option value={800}>800 m</option>
        <option value={1200}>1.2 km</option>
        <option value={fadeEnd}>2 km</option>
      </select>
      <button className="ride-hd" title={hd?'מעבר למצב חסכוני':'הפעלת איכות גבוהה'} aria-label="איכות גבוהה HD" aria-pressed={hd} onClick={()=>setHd(value=>!value)}>HD</button>
      <button title="איפוס מצלמה" aria-label="איפוס מצלמה" onClick={()=>setPreset({id:'chase'})}><RotateCcw size={18}/></button>
    </div>}
    <div className={visit?'ride-bottom station-visit':'ride-bottom'}>
      {hint&&ready&&<span className="ride-tip"><Orbit size={17}/>מבט מעל הקרקע · גרירה לסיבוב</span>}
      {demo&&route&&<div className="ride-selectors">
        <div className="ride-pick">
          <ChevronDown size={16}/>
          <select aria-label="מסלול להדגמה" value={service?.line} onChange={e=>{
            const selected=demoRoutes.find(r=>r.line===e.target.value)!;
            setVariant(selected.id);
            setMeters(selected.route.stops[0].position.meters);
          }}>
            {demoRoutes.map(({id,line})=><option key={id} value={line}>
              {line==='1'
                ? (reverse?.id===id?'R1 · תחנה מרכזית פתח תקווה ← בת ים':'R1 · בת ים ← תחנה מרכזית פתח תקווה')
                : (reverse?.id===id?'R3 · קריית אריה ← אליפלט':'R3 · אליפלט ← קריית אריה')}
            </option>)}
          </select>
        </div>
        <button className="ride-reverse" aria-label="הפוך כיוון נסיעה" title="הפוך כיוון נסיעה"
          disabled={!reverse} onClick={reverseDirection}>
          <ArrowLeftRight size={18}/>
        </button>
        <div className="ride-pick">
          <ChevronDown size={16}/>
          <select aria-label="בחירת תחנה" value={stationId}
            onChange={e=>setMeters(route.stops[e.target.selectedIndex].position.meters)}>
            {route.stops.map(({station})=><option key={station.id} value={station.id}>{station.nameHe}</option>)}
          </select>
        </div>
      </div>}
      {(ready||(!demo&&source==='replay'&&count>0))&&<div className="ride-panel">
        <div className="ride-info">
          <div className="ride-sign"><MapPin size={22}/></div>
          <div className="ride-destination">
            <small>{demo?'הדגמה':mode}{ready&&street?' · ליד '+street:''}</small>
            <strong role="status" aria-atomic="true">{phase} {station}</strong>
          </div>
          <div className="ride-readout">
            <b dir="ltr">{percent}</b><small>{readout}</small>
          </div>
          {demo&&<select className="ride-speed" dir="ltr" aria-label="מהירות ההדגמה" title="מהירות ההדגמה"
            value={rate} onChange={e=>setRate(Number(e.target.value))}>
            {[0.5,1,1.5,2,4,8].map(value=><option key={value} value={value}>{value}×</option>)}
          </select>}
          {(demo||source==='replay')&&<button aria-label={playback} title={playback} onClick={togglePlayback}>
            {run?<Pause size={19}/>:<Play size={19}/>}
          </button>}
        </div>
        {demo||source==='replay'?<input type="range" aria-label={demo?'מיקום לאורך המסלול':'מיקום בהקלטה'}
          aria-valuetext={demo?arrived?phase+' '+station:percent+' במקטע אל '+station:undefined}
          min={demo?start:0} max={demo?end:count-1} step={demo?'any':1} value={demo?demoMeters:index}
          onChange={e=>demo?setMeters(+e.target.value):seek(+e.target.value)}/>:
          progress!==null&&<progress aria-label="התקדמות במקטע" max="1" value={progress}/>}
      </div>}
      <span className="ride-credit" dir="ltr"><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a> · TLV3D · <a href="https://registry.opendata.aws/dataforgood-fb-forests/">Meta/WRI</a> · <a href="https://opendatasource.tel-aviv.gov.il/" target="_blank" rel="noreferrer">עיריית תל אביב־יפו</a></span>
    </div>
  </div>;
}
