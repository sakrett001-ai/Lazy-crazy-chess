import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createFighter} from '../src/cast.mjs';
import {duelPlan} from '../src/action.mjs';
import {dressRook,unpackRooks} from '../src/rooks.mjs';
import {balance} from '../src/balance.mjs';
import {inspectMotion} from '../src/dynamic.mjs';
import {catchPlan} from '../src/recovery.mjs';

const raw=gunzipSync(readFileSync(new URL('../assets/rooks.bin.gz',import.meta.url)));
const suits=unpackRooks(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length));
function pair(hd){
 return ['w','b'].map(c=>{
  const f=createFighter('r',c);
  return hd?dressRook(f,suits[c]):f;
 });
}
function scene(on,hd=true){
 const actors=pair(hd),plan=duelPlan('r','r',5,1,'heavy',1,undefined,on);
 plan.sample(0,...actors);
 return {actors,plan,beats:plan.events.filter(e=>e.style)};
}
const snap=f=>['leftFoot','rightFoot','torso','head'].map(s=>f.joints[s].getWorldPosition(new Vector3()).toArray());
test('The response needs a support boundary, a backward velocity and time to recover',()=>{
 const at={at:3},next={at:3.9},velocity=new Vector3(-.45,0,0);
 const run=reading=>catchPlan(null,1,at,next,reading,null);
 for(const margin of [null,0,.05,-.004])assert.equal(run({margin,velocity}),null);
 assert.equal(run({margin:-.08,velocity:velocity.clone().negate()}),null);
 assert.equal(catchPlan(null,1,at,{at:3.4},{margin:-.09,velocity},null),null);
 const p=duelPlan('r','p',5,1);
 p.sample(0,createFighter('r','w'),createFighter('p','b'));
 assert.deepEqual(p.recoveries,[]);
});
test('Corrections keep the hit poses, hammer release, end pose and a continuous base of support',()=>{
 for(const hd of [false,true]){
  const a=scene(false,hd),b=scene(true,hd);
  assert.equal(a.plan.recoveries.length,0);
  assert.equal(b.plan.recoveries.length,4);
  assert.equal(a.plan.weapons.release,b.plan.weapons.release);
  assert.deepEqual(a.beats.map(e=>[e.kind,e.at,e.side]),b.beats.map(e=>[e.kind,e.at,e.side]));
  for(const time of [...a.beats.map(e=>e.at),a.plan.duration]){
   for(const s of [a,b])s.plan.sample(time,...s.actors);
   for(let i=0;i<2;i++){
    const before=snap(a.actors[i]).flat(),after=snap(b.actors[i]).flat();
    assert.ok(before.every((v,j)=>Math.abs(v-after[j])<1e-7),time+' contact '+i);
   }
  }
  for(const c of b.plan.recoveries){
   assert.ok(c.margin<0);
   assert.ok(c.moves[0].land<c.moves[1].start);
   const cues=b.plan.events.filter(e=>e.kind==='step'&&e.side===c.side&&e.at>c.at&&e.at<c.until);
   assert.deepEqual(cues.map(q=>q.at),c.moves.map(m=>m.land));
   for(const m of c.moves){
    const f=b.actors[c.side===1?0:1];
    for(const t of [m.start,(m.start+m.land)/2,m.land]){
     b.plan.sample(t,...b.actors);
     assert.ok(balance(f).hull.length>=2);
     assert.equal(f.support[m.foot].plant,t!==((m.start+m.land)/2));
     assert.ok(f.support[1-m.foot].plant);
    }
   }
  }
 }
});
test('SD and HD rebinding rebuild the same footsteps, with no cue duplication or history dependence',()=>{
 const {plan,actors}=scene(true),t=plan.events.find(e=>e.riposte).at+.143;
 const first=inspectMotion(plan,t,...actors)[1],pose=snap(actors[1]);
 const marks=()=>plan.events.filter(e=>e.kind==='step').map(e=>[e.at,e.side,e.x,e.z]);
 const cues=marks();
 plan.sample(plan.duration,...actors);
 plan.sample(t,...pair(false));
 const again=inspectMotion(plan,t,...actors)[1];
 assert.deepEqual(marks(),cues);
 assert.deepEqual(snap(actors[1]),pose);
 assert.ok(Math.abs(first.margin-again.margin)<1e-12);
 assert.ok(first.point.distanceTo(again.point)<1e-10);
});
test('The HD counter recovers sooner with lower peak COM velocity and a smaller mean deficit',()=>{
 function run(on){
  const {plan,actors,beats}=scene(on),hit=beats.find(e=>e.riposte);
  let peak=0,sum=0,inside=0,first=Infinity;
  for(let k=0;k<108;k++){
   const d=inspectMotion(plan,hit.at+k/120,...actors)[1];
   peak=Math.max(peak,d.speed);sum+=Math.max(0,-d.margin);
   inside=d.margin>=0?inside+1:0;
   if(inside===11)first=Math.min(first,k-10);
  }
  return {peak,sum,first};
 }
 const a=run(false),b=run(true);
 assert.ok(b.first<a.first&&b.peak<a.peak*.8&&b.sum<a.sum);
});
