import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {createFighter} from '../src/cast.mjs';
import {balance,supportHull,stability} from '../src/balance.mjs';
import {MASS,METRES} from '../src/flight.mjs';
import {duelPlan} from '../src/action.mjs';

const v=(...xyz)=>new Vector3(...xyz);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' vs '+b);

test('Gravity projection has a signed Euclidean margin even beyond a corner',()=>{
 const p=[v(0,1,2),v(1,0,1),v(0,2,0),v(0,2,0),v(2,0,0),v(2,0,2),v(0,0,1)];
 const hull=supportHull(p);
 assert.equal(hull.length,4);
 near(stability(v(1,43,1),hull).margin,1);
 near(stability(v(5,0,6),hull).margin,-5);
 near(stability(v(1,1,.04/METRES),hull).power,1);
 near(stability(v(1,1,0),hull).power,.5);
 near(stability(v(1,1,-.04/METRES),hull).power,0);
 for(const pts of [[],[v()],[v(),v(1,0,1),v(2,0,2)]]){
  const r=stability(v(),supportHull(pts));
  assert.equal(r.power,0);
  if(!pts.length)assert.equal(r.margin,null);
 }
});

test('Projection follows the posed body, shield, slipping shaft and disarm',()=>{
 const f=createFighter('r','b'),j=f.joints;
 const initial=balance(f);
 near(initial.mass,128+MASS);
 j.shield.position.x+=.1;
 const shifted=balance(f);
 near(shifted.center.x-initial.center.x,.1*9/initial.mass);
 j.hammer.position.y+=.05;
 const slipping=balance(f);
 near(slipping.center.y-shifted.center.y,.05*MASS/initial.mass);
 f.root.add(j.hammer);
 const bare=balance(f);
 near(bare.mass,128);
 assert.equal(bare.armed,false);
 j.hammer.position.set(10,5,500);
 near(bare.center.distanceTo(balance(f).center),0);
 j.leftLeg.rotation.x=.5;
 assert.ok(balance(f).center.distanceTo(bare.center)>.005);
});

test('A raised heel, a swinging foot and a fall remove their support',()=>{
 const f=createFighter('r','w');
 near(balance(f).mass,119);
 f.support=[1,-1].map(sign=>({
  heel:v(.13*sign,0,-.08),toe:v(.13*sign,0,.10),width:.06,plant:true,load:.5
 }));
 const a=balance(f);
 assert.ok(a.margin>0);
 f.root.position.set(-2,0,1);
 f.root.rotation.y=1.2;
 const b=balance(f);
 near(a.margin,b.margin);
 near(f.root.localToWorld(a.center.clone()).distanceTo(b.center),0);
 f.support[0].heel.y=.02;
 assert.equal(balance(f).feet[0].points.length,2);
 f.support[0].plant=false;
 assert.ok(balance(f).margin<0);
 f.support[1].plant=false;
 assert.equal(balance(f).margin,null);
});

test('Duel balance is seekable through hammer release, the clinch and the fall',()=>{
 const f=createFighter('r','w'),g=createFighter('r','b'),plan=duelPlan('r','r',5,1);
 const {release}=plan.weapons;
 const sample=t=>{
  plan.sample(t,f,g);
  return balance(g);
 };
 const held=sample(release-.001);
 const loose=sample(release+.001);
 near(held.mass-loose.mass,MASS);
 assert.equal(loose.armed,false);
 const hits=plan.events.filter(e=>e.kind==='elbow');
 assert.equal(hits.length,2);
 for(const hit of hits){
  const r=sample(hit.at);
  assert.ok(r.feet.every(p=>p.plant));
  assert.ok(Number.isFinite(r.margin));
 }
 assert.equal(sample(plan.duration).margin,null);
 const replay=sample(release-.001);
 near(replay.center.distanceTo(held.center),0);
 near(replay.margin,held.margin);
});
