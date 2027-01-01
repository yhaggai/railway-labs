import {lazy,Suspense,useCallback,useEffect,useMemo,useState,useRef} from 'react';
import {TrackingEngine} from './tracking.ts';
import type {CandidateRoute,TrackingState,TrackingInput} from './tracking.ts';
import {runReplay} from './trackingReplay.ts';
import {ReplayChart} from './ReplayChart.tsx';
import type {ReplayFrame,RecordedEvent} from './trackingReplay.ts';

// Older preview links also open the local city without starting sensors.
const cameraHash=()=>['#ride','#scan'].includes(location.hash)?'demo':location.hash==='#follow'?'follow':null;
const Ride=lazy(()=>import('./ride/Ride.tsx'));
const labels:Record<TrackingState['status'],string>={searching:'מחפש נסיעה ברכבת',possible:'נסיעה אפשרית — בודק כיוון',tracking:'נסיעה זוהתה',uncertain:'מיקום לא ודאי', 'not-detected':'לא זוהתה נסיעה ברכבת'};
export function TrackingPanel({routes,onTrackingChange}:{routes:CandidateRoute[];onTrackingChange:(state:TrackingState|null)=>void}){
  const [deferLive,setDeferLive]=useState(()=>cameraHash()==='demo');
  const [camera,setCamera]=useState(cameraHash);
  const closeCamera=useCallback(()=>{
    setCamera(null);setDeferLive(false);
    if(['#ride','#follow','#scan'].includes(location.hash))history.replaceState(null,'',location.pathname+location.search);
  },[]);
  useEffect(()=>{
    const change=()=>{
      if(location.hash==='#follow')setDeferLive(false);
      setCamera(cameraHash());
    };
    window.addEventListener('hashchange',change);
    return ()=>window.removeEventListener('hashchange',change);
  },[]);
  const [mode,setMode]=useState<'live'|'replay'>('live');
  const [state,setState]=useState<TrackingState>(()=>new TrackingEngine(routes).state());
  const [notice,setNotice]=useState('');
  const [frames,setFrames]=useState<ReplayFrame[]>([]);
  const [events,setEvents]=useState<RecordedEvent[]>([]);
  const [index,setIndex]=useState(0);
  const [playing,setPlaying]=useState(false);
  const [rate,setRate]=useState(10);
  const [debug,setDebug]=useState(false);
  const [motionCount,setMotionCount]=useState(0);
  const [gpsCount,setGpsCount]=useState(0);
  const [accuracy,setAccuracy]=useState<number|null>(null);

  const [marks,setMarks]=useState<{time:number;name:string}[]>([]);
  const raw=useRef({start:0,gps:[] as object[],acceleration:[] as object[],rotation:[] as object[],gravity:[] as object[],inputs:[] as TrackingInput[]});
  const stamp=()=>({mono:performance.now(),epoch:Date.now()});
  const engine=useMemo(()=>new TrackingEngine(routes),[routes,mode]);
  useEffect(()=>{
    if(mode!=='live'||deferLive)return;
    let active=true;
    const start=performance.now();
    let motion=0,gps=0;
    const data=raw.current={start,gps:[],acceleration:[],rotation:[],gravity:[],inputs:[]} as typeof raw.current;
    const log=data.inputs;
    // A same-tab refresh may occur inside a tunnel. Reapply only recent
    // observations and age them by the actual time since the last callback.
    const key='railway.recent.v1';
    const origin=performance.timeOrigin+start;
    try{
      const saved=JSON.parse(sessionStorage.getItem(key)??'null');
      if(saved&&Date.now()-saved.savedAt<30000){
        for(const item of saved.inputs){
          const time=item.time+(saved.origin-origin)/1000;
          if(time<0&&time>=-300){
            const prior={...item,time};
            engine.ingest(prior);log.push(prior);
          }
        }
        engine.ingest({type:'tick',time:0});
      }
    }catch{/* Private browsing can disable storage. */}
    let checkpoint=0;
    let sumA=0,sumR=0,n=0;
    setState(engine.state());setNotice('');setMarks([]);setAccuracy(null);setMotionCount(0);setGpsCount(0);
    const time=()=> (performance.now()-start)/1000;
    const feed=(input:TrackingInput)=>{log.push(input);setState(engine.ingest(input));};
    const onMotion=(e:DeviceMotionEvent)=>{
      const a=e.acceleration,r=e.rotationRate;
      const ts=stamp(),g=e.accelerationIncludingGravity;
      if(g)data.gravity.push({...ts,x:g.x,y:g.y,z:g.z});
      if(a)data.acceleration.push({...ts,x:a.x,y:a.y,z:a.z});
      if(r)data.rotation.push({...ts,alpha:r.alpha,beta:r.beta,gamma:r.gamma});
      if(!a||!r||[a.x,a.y,a.z,r.alpha,r.beta,r.gamma].some(v=>v==null||!Number.isFinite(v)))return;
      sumA+=Math.hypot(a.x!,a.y!,a.z!);sumR+=Math.hypot(r.alpha!,r.beta!,r.gamma!);n++;motion++;
    };
    window.addEventListener('devicemotion',onMotion);
    const watch=navigator.geolocation?.watchPosition(p=>{
      if(!active)return;
      gps++;setGpsCount(gps);setAccuracy(p.coords.accuracy);
      const ts=stamp();
      data.gps.push({...ts,timestamp:p.timestamp,latitude:p.coords.latitude,longitude:p.coords.longitude,accuracy:p.coords.accuracy,speed:p.coords.speed,heading:p.coords.heading,altitude:p.coords.altitude});
      if(Math.abs(ts.epoch-p.timestamp)>15000)return;
      feed({type:'gps',time:(ts.mono-start)/1000,latitude:p.coords.latitude,longitude:p.coords.longitude,accuracy:p.coords.accuracy,speed:p.coords.speed});
    },e=>{if(active)setNotice(e.message);},{enableHighAccuracy:true,maximumAge:0,timeout:15000});
    if(!navigator.geolocation)setNotice('Location API unavailable');
    const timer=window.setInterval(()=>{
      if(n){feed({type:'motion',time:time(),acceleration:sumA/n,rotation:sumR/n});sumA=sumR=n=0;}
      else feed({type:'tick',time:time()});
      setMotionCount(motion);
      if(time()-checkpoint>=5){
        checkpoint=time();
        try{
          const inputs=log.slice(-2500).filter(i=>i.time>=checkpoint-300);
          sessionStorage.setItem(key,JSON.stringify({origin,inputs,savedAt:Date.now()}));
        }catch{/* Tracking still works without session storage. */}
      }

    },200);
    return ()=>{active=false;window.removeEventListener('devicemotion',onMotion);clearInterval(timer);if(watch!==undefined)navigator.geolocation.clearWatch(watch);};
  },[engine,mode,deferLive]);
  useEffect(()=>{
    if(mode!=='replay'||!playing||!frames.length)return;
    if(index>=frames.length-1){setPlaying(false);return;}
    const t=setTimeout(()=>setIndex(i=>i+1),Math.max(10,(frames[index+1].time-frames[index].time)*1000/rate));
    return ()=>clearTimeout(t);
  },[mode,playing,frames,index,rate]);
  const current=mode==='replay'?frames[index]?.state??new TrackingEngine(routes).state():state;
  useEffect(()=>{onTrackingChange(mode==='live'?state:null);},[mode,state,onTrackingChange]);
  const percent=current.progress===null?null:Math.round(current.progress*100);
  async function enable(){
    try{
      const ctor=DeviceMotionEvent as typeof DeviceMotionEvent & {requestPermission?:()=>Promise<string>};
      if(ctor.requestPermission&&await ctor.requestPermission()!=='granted'){setNotice('Motion permission denied');return;}
      setNotice('Motion access requested. Check the sample counter.');
    }catch(e){setNotice(String(e));}
  }
  async function load(file:File){
    try{setPlaying(false);setNotice('');const result=runReplay(JSON.parse(await file.text()),routes);setEvents(result.events);setFrames(result.frames);setIndex(0);}
    catch(e){setNotice(String(e));}
  }
  function exportLog(){
    const {start,inputs,...streams}=raw.current;
    const timeOrigin=performance.timeOrigin;
    const events=marks.map(({time,name})=>({name,mono:start+time*1000,epoch:timeOrigin+start+time*1000}));
    const session={name:'Journey '+new Date().toISOString(),timeOrigin,start:{mono:start,epoch:start+timeOrigin},end:stamp()};
    const blob=new Blob([JSON.stringify({session,streams:{...streams,events},inputs})],{type:'application/json'});
    const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='railway-tracking-diagnostics.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <section className="position-card" aria-label="Automatic railway tracking" style={{marginBottom:20,padding:20}}>
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap'}}><h2 style={{margin:0}}>Railway Tracker <small>· Experimental</small></h2><div><button className="outline" aria-pressed={mode==='live'} onClick={()=>{setMode('live');setPlaying(false);}}>Live</button> <button className="outline" aria-pressed={mode==='replay'} onClick={()=>{if(mode==='live'&&(gpsCount||motionCount))exportLog();setMode('replay');setNotice('');}}>Replay</button></div></div>
    <div style={{direction:'rtl',display:'flex',gap:8,marginTop:14,flexWrap:'wrap'}}>
      <button className="outline" style={{background:'#18334a',color:'white'}} onClick={()=>setCamera('follow')}>העיר שמעליי</button>
      <button className="outline" onClick={()=>setCamera('demo')}>נסיעת הדגמה</button>
    </div>
    {camera&&<Suspense fallback={<p>טוען תצוגת תלת־ממד…</p>}>
      <Ride key={camera} routes={routes} current={current} source={mode} enableLive={()=>setDeferLive(false)} initialDemo={camera==='demo'} close={closeCamera} playing={playing}
        index={index} count={frames.length} seek={i=>{setPlaying(false);setIndex(i);}}
        toggle={()=>{if(index===frames.length-1)setIndex(0);setPlaying(p=>!p);}}/>
    </Suspense>}
    <div dir="rtl" style={{textAlign:'center',padding:'24px 8px'}} aria-live="polite">
      <p style={{color:'#64748b'}}>{labels[current.status]}</p>
      <div style={{fontSize:14}}>{current.atStation?'עכשיו בתחנה':'התחנה הבאה'}</div>
      <h2 style={{fontSize:36,margin:'8px 0 20px'}}>{current.atStation??current.nextStation??'—'}</h2>
      {current.atStation&&current.nextStation&&<p>אחרי היציאה · {current.nextStation}</p>}
      {current.progressKind==='estimated'&&<p style={{color:'#92520a'}}>התקדמות משוערת לפי תנועה וזמן נסיעה</p>}
      <p dir="ltr">{current.direction} {current.candidates.length>0&&' · '+[...new Set(current.candidates.map(id=>'R'+routes.find(r=>r.id===id)?.line))].join(' / ')}</p>
      {percent!==null&&<progress aria-label={current.atStation?'הגעה לתחנה':'התקדמות לתחנה הבאה'} max={100} value={percent??0} style={{width:'100%',height:18,accentColor:current.atStation?'#047857':current.progressKind==='estimated'?'#b45309':'#df464d'}}/>}
      {current.atStation&&<strong style={{color:'#047857'}}>הגענו · {percent}%</strong>}
      {!current.atStation&&<div style={{display:'flex',justifyContent:'space-between',gap:8}}><span>{current.previousStation??'—'}</span><strong>{percent===null?'—':(current.progressKind==='estimated'?'כ־':'')+percent+'%'}</strong><span>{current.nextStation??'—'}</span></div>}
      <div style={{display:'flex',justifyContent:'space-around',gap:12,marginTop:24,flexWrap:'wrap'}}>
        <div>מהירות משוערת<br/><strong>{current.speed===null?'—':Math.round(current.speed*3.6)+' קמ״ש'}</strong></div>
        <div>זמן משוער<br/><strong>{current.etaSeconds===null?'—':Math.round(current.etaSeconds)+' שנ׳'}</strong></div>
        <div>סביבה משוערת<br/><strong>{current.level==='underground'?'מנהרה':current.level==='surface'?'מעל הקרקע':'לא ידוע'}</strong></div>
      </div>
    </div>
    <p>Station confidence {Math.round(current.stationConfidence*100)}% · Position {Math.round(current.positionConfidence*100)}% (heuristic)</p>
    {current.event&&<p>Last detected {current.event.type} · {current.event.station}</p>}
    {notice&&<p role="alert">{notice}</p>}
    {mode==='live'&&<><p>Sensor Recorder · {motionCount} motion samples · {gpsCount} GPS. Keep screen on. Recent tracking inputs stay in this tab for refresh recovery. Save raw data before refreshing.</p>
      {motionCount===0&&<button className="outline" onClick={()=>void enable()}>Enable motion permissions</button>}
      <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{['Arrived at station','Departed station','Entered tunnel','Exited tunnel'].map(name=><button key={name} className="outline" onClick={()=>setMarks(m=>[...m,{name,time:(performance.now()-raw.current.start)/1000}])}>{name}</button>)}<button className="outline" onClick={exportLog}>Save recording JSON</button></div><p>{marks.length} manual markers (evaluation only)</p></>}
    {mode==='replay'&&<><input type="file" accept=".json,application/json" onChange={e=>{const f=e.target.files?.[0];if(f)void load(f);}}/>
      {frames.length>0&&<><button className="outline" onClick={()=>{if(index===frames.length-1)setIndex(0);setPlaying(p=>!p);}}>{playing?'Pause':'Play'}</button> <select aria-label="Playback rate" value={rate} onChange={e=>setRate(Number(e.target.value))}>{[1,5,10,30].map(v=><option key={v} value={v}>{v}×</option>)}</select><input type="range" aria-label="Replay timeline" min={0} max={frames.length-1} value={index} onChange={e=>{setPlaying(false);setIndex(Number(e.target.value));}}/><p>{frames[index].time.toFixed(1)} seconds</p></>}</>}
    {mode==='replay'&&<ReplayChart frames={frames} events={events} routes={routes}/>}
    <button className="outline" onClick={()=>setDebug(d=>!d)} aria-expanded={debug}>Debug</button>
    {debug&&<pre style={{overflowX:'auto',fontSize:12}}>{JSON.stringify({state:current,...(mode==="live"?{gpsCount,motionCount,reportedAccuracy:accuracy}:{}),estimatedCoordinates:current.meters===null?null:routes.find(r=>r.id===current.routeId)?.route.track.at(current.meters).coordinates,confidenceIsHeuristic:true},null,2)}</pre>}
    <p style={{fontSize:12,color:'#64748b'}}>Prototype only. Station predictions are unvalidated; use official train displays for navigation.</p>
  </section>;
}
