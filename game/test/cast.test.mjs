import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {createFighter,shieldReaction} from '../src/cast.mjs';
import {duelPlan} from '../src/action.mjs';

const boss=(f,joint)=>joint.localToWorld(new Vector3(-.014,.012,.145).multiplyScalar(f.scale));
const leather=f=>f.joints.guard.getObjectByName('enarmes');
const seam=f=>{
 const p=leather(f).geometry.attributes.position;
 // Four half-straps, 9 sections per half, four points per section.
 const end=i=>new Vector3().fromBufferAttribute(p,4*(i*9+8));
 return [end(0).distanceTo(end(1)),end(2).distanceTo(end(3))];
};

test('a hammer breaks only the elbow strap and rewinding restores the whole rig',()=>{
 const a=createFighter('r','w'),b=createFighter('r','b');
 const other=createFighter('r','b');
 assert.equal(b.joints.shield.parent,b.joints.guard);
 assert.notEqual(leather(b).geometry,leather(other).geometry);
 const plan=duelPlan('r','r',3,1);
 const hit=plan.events.find(e=>e.side===1&&e.kind==='shield'&&e.style==='hammer');
 const sample=t=>{
  plan.sample(t,a,b);
  const before=boss(b,b.joints.guard);
  shieldReaction(a,plan.events,1,t);
  shieldReaction(b,plan.events,-1,t);
  assert.ok(before.distanceTo(boss(b,b.joints.guard))<1e-9);
  return [
   ...b.joints.shield.position,...b.joints.shield.quaternion,
   ...leather(b).geometry.attributes.position.array];
 };
 const rest=sample(hit.at-.21);
 assert.equal(leather(b).userData.torn,false);
 for(let frame=0;frame<=6;frame++){
  sample(hit.at+frame/60);
  assert.ok(boss(b,b.joints.shield).distanceTo(boss(b,b.joints.guard))<1e-7);
 }
 assert.ok(leather(b).userData.tension>.3);
 const broken=sample(hit.at+.32);
 assert.equal(leather(b).userData.torn,true);
 assert.equal(leather(a).userData.torn,false);
 assert.ok(seam(b)[0]<1e-6&&seam(b)[1]>.045);
 assert.ok(boss(b,b.joints.shield).distanceTo(boss(b,b.joints.guard))>.006);
 sample(plan.duration);
 assert.deepEqual(sample(hit.at-.21),rest);
 assert.deepEqual(sample(hit.at+.32),broken);
 assert.equal(leather(other).userData.torn,false);
});

test('light spear pressure loads the straps without breaking them',()=>{
 const f=createFighter('r','w');
 const events=[{at:0,style:'spear',kind:'shield',power:.7,side:-1}];
 shieldReaction(f,events,1,.04);
 assert.ok(leather(f).userData.tension>.25);
 shieldReaction(f,events,1,.21);
 assert.ok(seam(f).every(distance=>distance<1e-6));
 assert.ok(f.joints.shield.position.length()>.001);
 shieldReaction(f,events,1,1.5);
 assert.equal(leather(f).userData.torn,false);
 assert.equal(f.joints.shield.position.length(),0);
});
