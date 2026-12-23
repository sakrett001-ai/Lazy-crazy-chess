import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {createFighter} from '../src/cast.mjs';
import {balance,supportHull} from '../src/balance.mjs';
import {METRES} from '../src/flight.mjs';
import {duelPlan} from '../src/action.mjs';
import {extrapolate,inspectMotion} from '../src/dynamic.mjs';

const v=(...args)=>new Vector3(...args);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' vs '+b);
const rook=c=>createFighter('r',c);

test('XCoM uses metres for gravity, ignores vertical speed and preserves inputs',()=>{
 const center=v(0,.981/METRES,0),velocity=v(1,23,0);
 const hull=supportHull([v(-.2,0,-.2),v(.2,0,-.2),v(.2,0,.2),v(-.2,0,.2)]);
 const still=extrapolate(center,v(0,4,0),hull);
 near(still.speed,0);near(still.margin,.2);
 const forward=extrapolate(center,velocity,hull);
 near(forward.speed,METRES);
 near(forward.point.x,Math.sqrt(.1));near(forward.point.y,0);
 near(forward.margin,.2-Math.sqrt(.1));
 near(forward.nearest.x,.2);near(forward.nearest.z,0);
 const back=extrapolate(center,v(0,0,-1),hull);
 near(back.margin,forward.margin);near(back.nearest.z,-.2);
 assert.deepEqual(velocity,v(1,23,0));near(center.y,.981/METRES);
 assert.equal(extrapolate(center,velocity,[]).margin,null);
});

test('Changing carried mass cannot impart velocity to a translating fighter',()=>{
 const A=rook('w'),B=rook('b'),release=.44,samples=[];
 const plan={duration:1,weapons:{release},sample(t,a,b,probe=false){
  samples.push([t,probe]);
  a.root.position.set(0,0,0);
  b.root.position.set(t*.3,0,-t*.6);
  const {hammer,weapon}=b.joints;
  if(t<release){
   weapon.add(hammer);hammer.position.set(0,0,0);hammer.quaternion.identity();
  }else{
   // At the switch the world hammer pose is continuous. Afterwards it is
   // independent of the translating fighter.
   if(hammer.parent===weapon){
    b.root.position.set(release*.3,0,-release*.6);
    b.root.attach(hammer);
    b.root.position.set(t*.3,0,-t*.6);
   }
  }
 }};
 for(const t of [0,.43,release,.41,.45,1,.18]){
  const [a,b]=inspectMotion(plan,t,A,B);
  near(a.speed,0);near(b.speed,Math.hypot(.3,.6)*METRES);
  near(b.velocity.x,.3);near(b.velocity.z,-.6);
  assert.deepEqual(samples.at(-1),[t,false]);
  assert.equal(B.joints.hammer.parent,t<release?B.joints.weapon:B.root);
 }
});

test('The velocity probe restores the rendered duel, disarm, finger pose and fall on arbitrary seeks',()=>{
 const a=rook('w'),b=rook('b'),plan=duelPlan('r','r',5,1);
 function snapshot(){
  return [a,b].map(f=>{
   f.root.updateMatrixWorld(true);
   const pose=[];
   f.root.traverse(o=>pose.push([o.id,...o.matrixWorld.elements]));
   return {pose,center:balance(f).center,armed:f.joints.hammer.parent===f.joints.weapon};
  });
 }
 const query=time=>{
  plan.sample(time,a,b);
  const before=snapshot();
  const result=inspectMotion(plan,time,a,b);
  assert.deepEqual(snapshot(),before);
  for(const s of result)assert.ok(Number.isFinite(s.speed)&&Number.isFinite(s.point.length()));
  return result;
 };
 const t=plan.weapons.release;
 const first=query(t-.01);
 assert.equal(query(plan.duration)[1].margin,null);
 query(t+.01);query(0);query(t);
 assert.deepEqual(query(t-.01),first);
 const mixed=duelPlan('r','p',3,0);
 assert.equal(inspectMotion(mixed,.5,a,createFighter('p','b'))[1],null);
});
