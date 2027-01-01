import assert from 'node:assert/strict';
import test from 'node:test';
import {routes} from '../scripts/benchmark.ts';
import {stationAt,stationDestination,networkFrame,networkGeometry,mapFull,maxZoomOut} from '../src/ride/network.ts';

const {center,size,lines}=networkGeometry(routes);
test('overview highlights both branches and marks underground sections',()=>{
  assert.deepEqual(lines.map(l=>l.id),['1','3']);
  for(const {points,stops} of lines){
    assert.ok(points.some(p=>p.tunnel)&&points.some(p=>!p.tunnel));
    assert.ok(points[0].p.distanceTo(stops[0].p)<.01);
    assert.ok(points.at(-1)!.p.distanceTo(stops.at(-1)!.p)<.01);
  }
});
test('zoom keeps a moving train in frame and fits every station at full extent',()=>{
  for(const [w,h] of [[1280,720],[390,844],[844,390]]){
    for(const {p} of lines.flatMap(l=>l.stops)){
      for(const r of [mapFull,2000,7000,18000,maxZoomOut]){
        const {x,y,scale}=networkFrame(w,h,r,p,center,size);
        const a=x+p.x*scale,b=y-p.y*scale;
        assert.ok(a>10&&a<w-10&&b>10&&b<h-10);
        if(r===maxZoomOut)for(const line of lines)for(const stop of line.stops){
          assert.ok(x+stop.p.x*scale>10&&x+stop.p.x*scale<w-10);
          assert.ok(y-stop.p.y*scale>65&&y-stop.p.y*scale<h-110);
        }
      }
    }
  }
});
test('station picking resolves nearby markers and clickable endpoint labels',()=>{
  const hits=[{x:20,y:20,id:1,name:'A'},{x:28,y:20,id:2,name:'B',label:{x:40,y:40,width:60}}];
  assert.equal(stationAt(hits,23,20)?.id,1);
  assert.equal(stationAt(hits,25,20)?.id,2);
  assert.equal(stationAt(hits,68,40)?.id,2);
  assert.equal(stationAt(hits,90,90),undefined);
});
test('map visits keep shared stops on the active service and switch branches when necessary',()=>{
  const services=routes.filter(r=>r.line==='1'||r.line==='3').map((r,i)=>({...r,directionId:i%2}));
  for(const active of services)for(const {id} of lines.flatMap(l=>l.stops)){
    const result=stationDestination(services,active,id)!;
    assert.equal(result.service.directionId,active.directionId);
    if(active.route.stops.some(s=>s.station.id===id))assert.equal(result.service,active);
    assert.equal(result.service.route.stops.find(s=>s.station.id===id)?.position.meters,result.meters);
  }
});
