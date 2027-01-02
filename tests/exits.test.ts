import test from 'node:test';
import assert from 'node:assert/strict';
import {exitFacilities,exitHint,exits,facilityLabels} from '../src/exits.ts';
import {facilityPaths} from '../src/exitIcons.ts';

test('Bialik distinguishes all three sets of mapped facilities',()=>{
  assert.deepEqual(exitFacilities(20715,'A'),['stairs','escalator']);
  assert.deepEqual(exitFacilities(20715,'B'),['stairs']);
  assert.deepEqual(exitFacilities(20715,'C'),['stairs','escalator','lift']);
});

test('station-only or missing information never creates a facility icon for an exit',()=>{
  assert.deepEqual(exitFacilities(20701,''),[]);
  assert.match(exitHint(20701,''),/אין פירוט לפי פתח/);
  assert.deepEqual(exitFacilities(20709,'C'),[]);
  assert.match(exitHint(20709,'C'),/אין מידע/);
  assert.deepEqual(exitFacilities(20711,'C'),[]);
});

test('every mapped exit symbol has both a path and a Hebrew text equivalent',()=>{
  for(const [station,ref] of exits){
    const items=exitFacilities(station,ref);
    if(station!==20701&&!(station===20709&&ref==='C'))assert.ok(items.length);
    for(const item of items){
      assert.ok(facilityPaths[item]);
      assert.ok(exitHint(station,ref).includes(facilityLabels[item]));
    }
  }
});
