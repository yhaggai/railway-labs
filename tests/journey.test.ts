import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseJourney,analyzeJourney,analyzeArrivals} from '../src/journey.ts';
import {Track} from '../src/track.ts';
import type {Route} from '../src/routes.ts';
const raw={session:{name:'synthetic',start:{mono:1000}},streams:{gps:[{mono:2000,epoch:10000,latitude:32,longitude:34,accuracy:25,speed:null},{mono:3000,epoch:11000,latitude:32,longitude:34,accuracy:80,speed:0}],events:[{mono:2500,epoch:10500,name:'Arrived at station'},{mono:3500,epoch:11500,name:'Arrived at station'}]}};
test('normalizes GPS and events against the same origin, preserving duplicates',()=>{
 const j=parseJourney(raw);
 assert.equal(j.events[0].seconds,1.5);
 assert.equal(j.fixes.length,2);
 assert.equal(j.fixes[0].mono,2000);
});
test('rejects malformed recordings',()=>assert.throws(()=>parseJourney({})));
test('projects fixes, preserves repeated coordinates and flags duplicate arrival markers',()=>{
 const track=new Track({type:'LineString',coordinates:[[34,32],[34.01,32]]});
 const route={track,stops:[{station:{nameEn:'Test'},platform:{coordinates:[34,32]}}]} as unknown as Route;
 const j=parseJourney(raw), fixes=analyzeJourney(j,route);
 assert.equal(fixes[0].seconds,1);
 assert.equal(fixes[1].gap,1);
 assert.equal(fixes[1].repeated,true);
 assert.ok(fixes[0].projected.offset<0.01);
 assert.equal(analyzeArrivals(j,route)[0].possibleDuplicate,true);
});
