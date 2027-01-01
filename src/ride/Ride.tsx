import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,Camera,ChevronDown,Maximize,Minimize,Orbit,Pause,Play,MapPin,View,Map as MapIcon,RotateCcw} from 'lucide-react';
import {startRide} from './scene.ts';
import type {RideTarget,View as Preset} from './scene.ts';
import type {CandidateRoute,TrackingState} from '../tracking.ts';
import {scanSource,scanTerms,type ScanState} from './scan.ts';
import './ride.css';

type Props={
  routes:CandidateRoute[];current:TrackingState;source:'live'|'replay';
  initialDemo:boolean;initialScan:boolean;enableLive:()=>void;close:()=>void;playing:boolean;toggle:()=>void;
  index:number;count:number;seek:(i:number)=>void;
};

function Viewport({target,preset,locate,onScan}:{onScan:(status:ScanState)=>void;locate:(name:string)=>void;target:RideTarget;preset:{id:Preset}}){
  const overlay=useRef<HTMLDivElement>(null);
  const ref=useRef<HTMLCanvasElement>(null);
  const latest=useRef(target);latest.current=target;
  const controller=useRef<ReturnType<typeof startRide>|null>(null);
  const [warning,setWarning]=useState('');
  const [loading,setLoading]=useState(true);
  useEffect(()=>{
    const canvas=ref.current!;
    try{
      controller.current=startRide(canvas,overlay.current!,()=>latest.current,locate,()=>setWarning('חלק מנתוני העיר לא נטענו'),()=>setLoading(false),onScan);
    }catch(error){
      console.error(error);setWarning('לא ניתן להפעיל תלת־ממד. יש לפתוח בדפדפן עם תמיכה ב־WebGL 2.');
    }
    return ()=>{controller.current?.dispose();controller.current=null;};
  },[]);
  useEffect(()=>{controller.current?.preset(preset.id);},[preset]);
  return <><canvas ref={ref} aria-label="מבט על העיר מעל המסלול" /><div ref={overlay} className="city-labels"/><div className="above-dot" aria-label="מיקום משוער מעל הקרקע"/>{loading&&!warning&&<span className="city-loading" role="status">טוען את העיר…</span>}{warning&&<p className="ride-warning" role="alert">{warning}</p>}</>;
}

export default function Ride({routes,current,source,initialDemo,initialScan,enableLive,close,playing,toggle,index,count,seek}:Props){
  const [demo,setDemo]=useState(initialDemo);
  const [immersive,setImmersive]=useState(false);
  const [scan,setScan]=useState(initialScan);
  const [hd,setHd]=useState(false);
  const [scanStatus,setScanStatus]=useState<ScanState>(initialScan?'loading':'off');
  const [info,setInfo]=useState(false);
  const [moving,setMoving]=useState(true);
  const [street,setStreet]=useState('');
  const [meters,setMeters]=useState(11285);
  const [variant,setVariant]=useState('3');
  const [preset,setPreset]=useState<{id:Preset}>({id:'chase'});
  const [hint,setHint]=useState(true);
  const service=routes.find(r=>r.id===(demo?variant:current.routeId));
  const route=service?.route;
  // A platform fix can land ahead of the train. Follow the filter's blended
  // approach until it confirms arrival instead of snapping to that fix.
  const inbound=route?.stops.findIndex(s=>s.station.nameHe===current.nextStation)??-1;
  const distance=demo?meters:route&&current.progressKind==='estimated'&&current.progress!==null&&inbound>0?
    route.stops[inbound-1].position.meters*(1-current.progress)+route.stops[inbound].position.meters*current.progress:
    current.meters;
  const ready=route&&distance!==null;
  const end=route?.track.length??0;
  const previous=route?.stops.findLast(s=>s.position.meters<=(distance??0));
  const next=route?.stops.find(s=>s.position.meters>(distance??0));
  const arrived=demo?(previous&&Math.abs(meters-previous.position.meters)<.01?previous.station.nameHe:null):current.atStation;
  const run=demo?moving:source==='live'||playing;
  useEffect(()=>{
    const prev=document.body.style.overflow;document.body.style.overflow='hidden';
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')close();};
    window.addEventListener('keydown',escape);
    return ()=>{document.body.style.overflow=prev;window.removeEventListener('keydown',escape);};
  },[close]);
  useEffect(()=>{
    const id=setTimeout(()=>setHint(false),6500);return ()=>clearTimeout(id);
  },[]);
  useEffect(()=>{
    if(!demo||!moving||!route||!next||(scan&&scanStatus==='loading'))return;
    const departure=performance.now()+(arrived?6000:0);
    const destination=next.position.meters;
    let last=performance.now();
    const id=window.setInterval(()=>{
      const now=performance.now(),dt=Math.min(200,now-last)/1000;last=now;
      if(document.hidden||now<departure)return;
      setMeters(m=>{
        const left=destination-m;
        if(left<.1)return destination;
        const speed=Math.min(14,1+(now-departure)/800,Math.sqrt(2.4*left));
        return Math.min(destination,m+speed*dt);
      });
    },50);
    return ()=>clearInterval(id);
  },[demo,moving,route,next,arrived,scan,scanStatus]);
  const mode=source==='live'?'מעקב חי':'הקלטה';
  const station=arrived??(demo?next?.station.nameHe??'סוף המסלול':current.nextStation??'ממתין לזיהוי');
  const segment=next&&previous&&distance!==null?(distance-previous.position.meters)/(next.position.meters-previous.position.meters):null;
  const progress=arrived?1:demo?segment:current.progress;
  const presets:[Preset,string,typeof View][]=[['chase','מבט קדימה',Camera],['side','מהצד',View],['aerial','מבט על',MapIcon]];
  return <div className={immersive&&ready?"ride immersive":"ride"} dir="rtl" role="dialog" aria-modal="true" aria-label="העיר שמעליי">
    {ready?<Viewport locate={setStreet} onScan={setScanStatus} target={{route,meters:distance,playing:run,demo,scan,hd}} preset={preset}/>:
      <div className="ride-empty"><MapPin size={42}/><h2>{source==='replay'&&!count?'יש לטעון הקלטה במסך הראשי':'ממתין לזיהוי נסיעה'}</h2><p>כשהמיקום והכיוון יזוהו, נציג את העיר שמעל המסלול.</p><button onClick={()=>setDemo(true)}>נסיעת הדגמה</button></div>}
    {ready&&<button className="ride-expand" onClick={()=>setImmersive(!immersive)}
      aria-label={immersive?'הצגת פרטי הנסיעה':'תצוגת עיר נקייה'} title={immersive?'הצגת פרטי הנסיעה':'תצוגת עיר נקייה'}>
      {immersive?<Minimize size={19}/>:<Maximize size={19}/>}
    </button>}
    <div className="ride-top">
      <div className="ride-modes">
        <button aria-pressed={!demo} onClick={()=>{if(demo){setStreet('');setScan(false);setHd(false);setInfo(false);}enableLive();setDemo(false);}}><i/>{mode}</button>
        <button aria-pressed={demo} onClick={()=>setDemo(true)}>הדגמה</button>
      </div>
      <button className="ride-close" onClick={close} aria-label="חזרה למעקב"><ArrowLeft size={20}/></button>
    </div>
    {ready&&<div className="ride-cameras">
      {presets.map(([id,title,Icon])=><button key={id} title={title} aria-label={title} aria-pressed={preset.id===id} onClick={()=>setPreset({id})}><Icon size={20}/></button>)}
      <button title="איפוס מצלמה" aria-label="איפוס מצלמה" onClick={()=>setPreset({id:'chase'})}><RotateCcw size={18}/></button>
    </div>}
    {ready&&<div className="ride-layers">
      <div className="scan-controls">
        <button aria-label="סריקה עירונית" aria-pressed={scan} onClick={()=>{
          if(scan){setScan(false);setHd(false);setInfo(false);}else setInfo(!info);
        }}><i/> {scan?(scanStatus==='visible'?'סריקה והדמיה':scanStatus==='outside'?'מחוץ לכיסוי · הדמיה':scanStatus==='offline'?'סריקה לא זמינה · הדמיה':'טוען סריקה…'):'סריקה עירונית'}</button>
        {scan&&scanStatus==='visible'&&<button aria-label="HD · סריקה באיכות גבוהה" title="איכות גבוהה · צריכת נתונים מוגברת" aria-pressed={hd} onClick={()=>setHd(!hd)}>HD</button>}
      </div>
      {info&&<div className="scan-info">
        <strong>מרכז תל אביב בתלת־ממד</strong>
        <p>ניסוי לצפייה לא מסחרית. הסריקה נטענת מ־ArcGIS וצורכת נתונים, במיוחד במצב HD. הבקשות לאריחים עשויות לחשוף את אזור הנסיעה. בהיעדר כיסוי תוצג ההדמיה המקומית.</p>
        <button onClick={()=>{setInfo(false);setScan(true);}}>הפעלת סריקה</button>
      </div>}
    </div>}
    <div className="ride-bottom">
      {hint&&ready&&<span className="ride-tip"><Orbit size={17}/>מבט מעל הקרקע · גרירה לסיבוב</span>}
      {demo&&<div className="ride-pick"><ChevronDown size={16}/><select aria-label="מסלול להדגמה" value={variant} onChange={e=>{setVariant(e.target.value);setMeters(55);}}>
        {routes.map(({route,id,line})=><option key={id} value={id}>R{line} · {route.stops[0].station.nameHe} ← {route.stops.at(-1)!.station.nameHe}</option>)}
      </select></div>}
      {(ready||(!demo&&source==='replay'&&count>0))&&<div className="ride-panel">
        <div className="ride-info">
          <div className="ride-sign"><MapPin size={22}/></div>
          <div className="ride-destination"><small>{demo?'הדגמה':mode} · {arrived?'בתחנה':'בדרך אל'} {station}</small><strong>{ready&&street?'ליד '+street:'העיר שמעליי'}</strong></div>
          <div className="ride-readout"><b dir="ltr">{progress!=null?Math.round(progress*100)+'%':'—'}</b><small>{demo?'לאורך המקטע':(current.status==='uncertain'||current.progressKind==='estimated')&&!current.atStation?'משוער':current.atStation?'הגעה':'במקטע'}</small></div>
          {(demo||source==='replay')&&<button aria-label={run&&(!demo||meters<end)?'השהיה':'ניגון'} onClick={()=>{
            if(!demo){toggle();return;}
            if(meters>=end){setMeters(0);setMoving(true);}else setMoving(!moving);
          }}>{run&&(!demo||meters<end)?<Pause size={19}/>:<Play size={19}/>}</button>}
        </div>
        {demo||source==='replay'?<input type="range" aria-label="מיקום בנסיעה" min={0} max={demo?end:count-1} step={demo?'any':1} value={demo?meters:index}
          onChange={e=>demo?setMeters(+e.target.value):seek(+e.target.value)}/>:progress!==null&&<progress max="1" value={progress}/>}
      </div>}
      <span className="ride-credit" dir="ltr"><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>{scan?<> · <a href={scanTerms} target="_blank" rel="noreferrer">Esri</a></>:" · TLV3D"} · <a href={scan?scanSource:"https://opendatasource.tel-aviv.gov.il/"} target="_blank" rel="noreferrer">עיריית תל אביב־יפו</a></span>
    </div>
  </div>;
}
