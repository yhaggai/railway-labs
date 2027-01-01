import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,routes} from '../scripts/benchmark.ts';
import {replayInputs,runReplay} from '../src/trackingReplay.ts';
import {TrackingEngine} from '../src/tracking.ts';

const stop=routes[2].route.stops[21];
test('cold and midway fixes use directed track distance and preserve station evidence through a tunnel',()=>{
  for(const start of [0,55]){
    const {frames}=runReplay(fixture(false),routes,start);
    const state=frames.find(f=>f.time===90)!.state;
    assert.equal(state.direction,'Eastbound');
    assert.equal(state.nextStation,stop.station.nameHe);
    const length=stop.position.meters-routes[2].route.stops[20].position.meters;
    assert.ok(Math.abs(state.progress!-(1-210/length))<.005);
  }
  const frames=runReplay(fixture(),routes).frames;
  const gap=frames.find(f=>f.time===100)!.state;
  assert.equal(gap.nextStation,stop.station.nameHe);
  assert.equal(gap.progress,null);
  assert.ok(gap.stationConfidence>gap.positionConfidence);
  assert.equal(frames.find(f=>f.time===154)!.state.status,'tracking');
  const events=frames.filter(f=>f.state.event?.time===f.time);
  assert.deepEqual(events.map(f=>f.state.event!.type),['arrival','departure']);
  assert.ok(Math.abs(events[0].time-120)<6&&Math.abs(events[1].time-140)<10);
});
test('reset in a tunnel waits for evidence and wrong localization is discarded',()=>{
  const reset=runReplay(fixture(),routes,80).frames;
  assert.ok(reset.filter(f=>f.time<154).every(f=>f.state.meters===null));
  assert.ok(reset.find(f=>f.state.progress!==null)!.time<=170);
  const wrong=runReplay(fixture(false,0,true),routes).frames;
  assert.equal(wrong.find(f=>f.time===40)!.state.meters,null);
  assert.equal(wrong.find(f=>f.time===54)!.state.nextStation,stop.station.nameHe);
});
test('off railway, slow walking and duplicate coordinates do not imply travel',()=>{
  assert.ok(runReplay(fixture(false,.06),routes).frames.every(f=>!f.state.routeId));
  const engine=new TrackingEngine(routes);
  for(let i=0;i<=160;i++){
    const [longitude,latitude]=routes[0].route.track.at(5000+1.4*i).coordinates;
    assert.equal(engine.ingest({type:'gps',time:i,latitude,longitude,accuracy:10}).meters,null);
  }
  const fix=fixture(false).streams.gps[0];
  const repeated=new TrackingEngine(routes);
  for(let i=0;i<100;i++)assert.equal(repeated.ingest({...fix,type:'gps',time:i}).gpsAge,i);
});
test('manual markers are excluded, Generic Sensor fallback aligns origins and converts radians',()=>{
  const raw=fixture();
  const before=runReplay(raw,routes);
  raw.streams.events=[];
  assert.deepEqual(runReplay(raw,routes).frames,before.frames);
  const sample={mono:401000050,x:1,y:0,z:0};
  const {inputs}=replayInputs({session:{start:{mono:50}},streams:{
    LinearAccelerationSensor:[sample],Gyroscope:[sample]}});
  assert.deepEqual(inputs,[{type:'motion',time:0,acceleration:1,rotation:180/Math.PI}]);
});
test('brief refresh restores recent observations, without exposing old percentages',()=>{
  const raw=fixture();
  const inputs=replayInputs(raw).inputs.filter(i=>i.time<=50).map(i=>({...i,time:i.time-60}));
  const replay=runReplay({...raw,inputs:[...inputs,{type:'tick',time:0}]},routes);
  assert.equal(replay.frames[0].state.nextStation,stop.station.nameHe);
  assert.equal(replay.frames[0].state.progress,null);
});
test('westbound sparse fixes identify the shared segment without a specific service',()=>{
  const engine=new TrackingEngine(routes);
  const west=routes[5].route;
  for(const i of [1,2]){
    const [longitude,latitude]=west.stops[i].position.coordinates;
    engine.ingest({type:'gps',time:120*i,longitude,latitude,accuracy:12});
  }
  const s=engine.state();
  assert.equal(s.direction,'Westbound');
  assert.equal(s.nextStation,west.stops[3].station.nameHe);
  assert.ok(s.candidates.length>=2);
});
