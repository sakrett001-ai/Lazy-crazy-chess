import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {catchPlan} from '../src/recovery.mjs';
import {duelPlan} from '../src/action.mjs';
import {createFighter} from '../src/cast.mjs';

// Same motion seen from either end of the board. Both feet need a new
// endpoint, but only one foot can begin widening the stance safely.
function catchStep(side,drift,opening,travel=.10,margin=-.04){
 const legs=[1,-1].map(sign=>[
  {b:0,x:sign*.06,z:sign*.12},
  {b:.52,x:sign*.06-opening,z:sign*.12-travel}
 ]);
 const reading={margin,velocity:new Vector3(-side*.45,0,side*drift)};
 return catchPlan({legs,hipOffset:.09},side,{at:0},{at:.75},reading,
  t=>[-side*travel*t/.75,side*opening*t/.75]);
}

test('An outward catch needs both lateral pressure and room on that side',()=>{
 for(const side of [1,-1]){
  const c=catchStep(side,.20,.04);
  assert.deepEqual(c.moves.map(m=>m.foot),[1,0]);
  assert.ok(c.moves[0].start>.10 && c.moves[0].land<c.moves[1].start);
  assert.ok(c.moves[1].land<c.until);
  assert.equal(c.marker(.06,null).phase,'brace');
  assert.equal(catchStep(side,-.20,.04).moves[0].foot,0);
  assert.equal(catchStep(side,.20,-.04).moves[0].foot,0);
  assert.equal(catchStep(side,.20,.15,.6).moves[0].foot,0);
  assert.ok(catchStep(side,.20,.04,.10,-.12).moves[0].start<c.moves[0].start);
 }
});

test('The two elbows in the five-square duel produce distinct recoveries',()=>{
 const plan=duelPlan('r','r',5,1);
 plan.sample(0,createFighter('r','w'),createFighter('r','b'));
 const elbows=plan.recoveries.filter(c=>c.kind==='elbow');
 assert.deepEqual(elbows.map(c=>c.moves[0].foot),[1,0]);
 const delays=plan.recoveries.map(c=>c.moves[0].start-c.at);
 assert.ok(Math.max(...delays)-Math.min(...delays)>.06);
});
