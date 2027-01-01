import {memo} from 'react';
import type {ReplayFrame,RecordedEvent} from './trackingReplay.ts';
import type {CandidateRoute} from './tracking.ts';

// Compare all services on one common distance axis, including short turns.
export const ReplayChart=memo(function ReplayChart({frames,events,routes}:{
  frames:ReplayFrame[]; events:RecordedEvent[]; routes:CandidateRoute[]
}){
  const target=routes.find(r=>r.id===frames.findLast(f=>f.state.routeId)?.state.routeId)??routes[0];
  if(!target||!frames.length)return null;
  const track=target.route.track;
  const span=frames.at(-1)!.time||1;
  const gps=[],estimates=[],motion=[];
  const marks=[];
  let last=-1;
  for(const {time,state,input} of frames){
    const x=time/span*800;
    if(input.type==='gps'&&Number.isFinite(input.longitude)&&Number.isFinite(input.latitude)){
      const p=track.project([input.longitude,input.latitude]);
      gps.push({x,y:p.meters,valid:input.accuracy<=50});
    }
    if(state.meters!==null&&time-last>=1){
      const match=routes.find(r=>r.id===state.routeId);
      if(match){
        const y=match===target?state.meters:track.project(match.route.track.at(state.meters).coordinates).meters;
        estimates.push({x,y,valid:state.progressKind==='gps'});last=time;
      }
    }
    if(input.type==='motion')motion.push(x.toFixed(1)+','+(301-Math.min(3,input.acceleration)*23).toFixed(1));
    if(state.event?.time===time)marks.push({x,arrival:state.event.type==='arrival'});
  }
  const ys=[...gps,...estimates].map(p=>p.y).filter(Number.isFinite);
  const low=ys.reduce((a,b)=>Math.min(a,b),track.length);
  const high=ys.reduce((a,b)=>Math.max(a,b),0);
  const y=(m:number)=>210-190*(m-low)/Math.max(1,high-low);
  return <figure style={{margin:'16px 0'}}>
    <figcaption>Distance along variant {target.id} · <b style={{color:'#b45309'}}>GPS</b> · <b style={{color:'#0369a1'}}>Estimate</b> (faint = uncertain) · Acceleration below, capped at 3 m/s²</figcaption>
    <svg viewBox="-4 0 812 330" width="100%" role="img" aria-label="GPS and estimated track distance, acceleration and station events over time">
      {target.route.stops.filter(s=>s.position.meters>=low&&s.position.meters<=high).map(s=>
        <g key={s.station.id} transform={'translate(0 '+y(s.position.meters)+')'}>
          <path d="M0 0H800" stroke="#d1d5db"/><text y="-3" fontSize="13">{s.station.nameEn}</text>
        </g>)}
      <polyline points={motion.join(' ')} stroke="#64748b" fill="none"/>
      {estimates.map((p,i)=><circle key={'e'+i} cx={p.x} cy={y(p.y)} r="2" fill="#0369a1" opacity={p.valid?1:.45}/>)}
      {gps.map((p,i)=><circle key={'g'+i} cx={p.x} cy={y(p.y)} r="3" fill="#d97706" opacity={p.valid?1:.3}/>)}
      {marks.map((m,i)=><path key={'m'+i} d={'M'+m.x+' 0V302'} stroke={m.arrival?'#00805e':'#9333ea'} strokeWidth="2"/>)}
      {events.filter(e=>e.name==='Arrived at station').map((e,i)=><path key={i} d={'M'+800*e.time/span+' 0V302'} stroke="#dc2626" strokeWidth="2" strokeDasharray="6 4"/>)}
      {[0,1,2,3,4].map(i=><text key={i} x={i*200} textAnchor={i===4?'end':'start'} y="324" fontSize="16">{Math.round(span*i/4)} s</text>)}
    </svg>
    <small>Red dashed = manual arrival · Green = detected arrival · Purple = departure</small>
  </figure>;
});
