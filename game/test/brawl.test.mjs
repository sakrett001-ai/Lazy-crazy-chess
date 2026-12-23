import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3,Quaternion,Triangle} from 'three';
import {createFighter} from '../src/cast.mjs';
import {duelPlan} from '../src/action.mjs';

const v=(...xyz)=>new Vector3(...xyz);
const world=joint=>joint.getWorldPosition(v());
const chest=f=>f.joints.torso.localToWorld(v(0,.214,.082).multiplyScalar(f.scale));
const boss=f=>f.joints.shield.localToWorld(v(-.014,.012,.145).multiplyScalar(f.scale));
const shieldOrientation=f=>f.joints.shield.getWorldQuaternion(new Quaternion());
const label=(colour,d)=>colour+' takes from '+d+' squares';

function scene(colour,d,level='heavy',force=1){
 const A=createFighter('r',colour),B=createFighter('r',colour==='w'?'b':'w');
 const p=duelPlan('r','r',d,1,level,1,Array(5).fill(force));
 const seek=t=>p.sample(t,A,B);
 seek(0);
 const attacks=p.events.filter(e=>e.brawl===true&&e.side===-1);
 return {A,B,p,seek,attacks,id:label(colour,d)};
}
function* bouts(){
 for(const colour of ['w','b'])for(let d=1;d<=7;d++)yield scene(colour,d);
}

test('Only losing support on the shaft triggers the unarmed counter, regardless of colour and distance',()=>{
 for(const {p,attacks,id} of bouts()){
  const at=p.weapons.release;
  assert.ok(at!==null&&p.weapons.loss.side===-1,id);
  assert.deepEqual(attacks.map(e=>e.kind),['ram','elbow','elbow','drive'],id);
  assert.ok(attacks.every((e,i)=>e.at>(i?attacks[i-1].at:at)&&e.at<p.finish),id);
  assert.ok(!p.events.some(e=>e.side===-1&&e.at>at&&e.style==='hammer'),id);
  assert.ok(!p.weapons.hits.some(h=>h.side===-1&&h.at>at),id);
  assert.deepEqual(p.events.filter(e=>e.kind==='finish').map(e=>e.side),[1],id);
 }
 for(const colour of ['w','b'])for(let d=1;d<=7;d++){
  for(const [level,k] of [['light',1],['medium',1],['heavy',1.20]]){
   const {B,p,seek,id}=scene(colour,d,level,k);
   assert.equal(p.weapons.release,null,id);
   assert.ok(!p.events.some(e=>e.brawl||e.kind==='elbow'||e.kind==='drive'),id);
   seek(p.finish);
   assert.equal(B.joints.hammer.parent,B.joints.weapon,id);
  }
 }
});

test('Defender closes the gap, leads with the shield face, then strikes with a bent right arm',t=>{
 let worstGap=0,maxAngle=0,minAdvance=Infinity;
 for(const {A,B,seek,attacks,id} of bouts()){
  const ram=attacks.find(e=>e.kind==='ram');
  assert.ok(ram,id);
  seek(ram.at-.28);
  const gap=world(B.root).x-world(A.root).x,prior=boss(B).x;
  seek(ram.at);
  const advance=gap-(world(B.root).x-world(A.root).x);
  minAdvance=Math.min(minAdvance,advance);
  assert.ok(advance>.05&&boss(B).x<prior,id+' ram approach '+advance);
  assert.ok(v(0,0,1).applyQuaternion(shieldOrientation(B)).x<-.60,id+' shield edge first');
  assert.ok(boss(B).distanceTo(chest(A))<.18,id+' shield misses chest');
  const elbows=attacks.filter(e=>e.kind==='elbow');
  assert.ok(elbows.length,id);
  for(const e of elbows){
   seek(e.at);
   const shoulder=world(B.joints.rightArm),elbow=world(B.joints.rightFore),fist=world(B.joints.weapon);
   const angle=shoulder.sub(elbow).angleTo(fist.sub(elbow))*180/Math.PI;
   const miss=elbow.distanceTo(chest(A));
   worstGap=Math.max(worstGap,miss);
   maxAngle=Math.max(maxAngle,angle);
   assert.ok(angle<125,id+' straight-arm elbow '+angle);
   assert.ok(miss<.20,id+' elbow misses cuirass '+miss);
  }
 }
 t.diagnostic('Min approach '+minAdvance.toFixed(3)+' squares, worst elbow to chest '+worstGap.toFixed(3)+', max joint angle '+maxAngle.toFixed(1)+'°');
});

test('The sustained press shifts both stances and the attacker leans into the shove',t=>{
 let minTravel=Infinity,minLean=Infinity;
 for(const {A,B,seek,attacks,id} of bouts()){
  const press=attacks.find(e=>e.kind==='drive');
  assert.ok(press,id);
  assert.ok(Math.abs(press.duration-.66)<1e-8);
  const frames=[];
  for(let i=0;i<=24;i++){
   seek(press.at+press.duration*i/24);
   const spine=B.joints.torso.localToWorld(v(0,.32*B.scale,0));
   frames.push({a:world(A.root).x,b:world(B.root).x,lean:world(B.joints.torso).x-spine.x});
  }
  for(const side of ['a','b']){
   const travel=frames[0][side]-frames.at(-1)[side];
   assert.ok(travel>=.12,id+' insufficient travel '+side+' '+travel);
   minTravel=Math.min(minTravel,travel);
   // A teleport or a single knockback at the very end is not a drive.
   const moving=frames.slice(1).filter((f,i)=>frames[i][side]-f[side]>.001);
   assert.ok(moving.length>=6,id+' abrupt shove '+side);
  }
  const lean=Math.max(...frames.map(f=>f.lean));
  minLean=Math.min(minLean,lean);
  assert.ok(lean>.04,id+' upright torso '+lean);
 }
 t.diagnostic('Both stances advance along the push at least '+minTravel.toFixed(3)+' squares. Minimum forward lean '+minLean.toFixed(3));
});

test('Scrubbing to the clinch reconstructs both rigs while the detached hammer follows its world trajectory',()=>{
 for(const {A,B,p,seek,attacks,id} of bouts()){
  const {release,trajectory}=p.weapons,hammer=B.joints.hammer;
  const press=attacks.find(e=>e.kind==='drive');
  assert.ok(press&&trajectory,id);
  function sample(t){
   seek(t);
   assert.notEqual(hammer.parent,B.joints.weapon,id);
   const expected=trajectory.sample(t-release);
   assert.ok(world(hammer).distanceTo(expected.position)<1e-7,id+' hammer translation');
   assert.ok(hammer.getWorldQuaternion(new Quaternion()).angleTo(expected.rotation)<1e-6,id+' hammer rotation');
   return [A,B].flatMap(f=>['torso','rightFore','weapon','shield','leftFoot','rightFoot'].flatMap(key=>{
    const joint=f.joints[key];joint.updateWorldMatrix(true,false);
    return [...joint.matrixWorld.elements];
   }));
  }
  const at=press.at+press.duration*.51,first=sample(at);
  sample(p.duration);
  seek(release-.03);
  assert.equal(hammer.parent,B.joints.weapon,id);
  for(const e of attacks)sample(e.at);
  const replay=sample(at);
  assert.ok(first.every((x,i)=>Math.abs(x-replay[i])<1e-7),id+' seek changed clinch pose');
 }
});

import {drive,shove} from '../src/brawl.mjs';
import {METRES} from '../src/flight.mjs';
test('Drive conserves entry momentum, responds to resistance and brakes at a planted stop',()=>{
 const {attacker,defender,entry,v0,duration}=drive;
 assert.ok(Math.abs((attacker+defender)*v0-attacker*entry)<1e-9);
 assert.ok(drive.at(0).metres===0&&drive.at(duration).speed<1e-9);
 assert.ok(shove({brace:.65}).travel<drive.travel);
 assert.ok(shove({attacker:145}).travel>drive.travel);
 const v=Array.from({length:67},(_,i)=>drive.at(i/100).speed);
 assert.ok(v.every(x=>x>=-1e-9)&&Math.max(...v)>v0);
});

test('Strike the rendered cuirass with the elbow cap and keep both shield bosses locked',t=>{
 let worst=0,gap=0;
 const tri=new Triangle(),xyz=v();
 for(const {A,B,seek,attacks} of bouts()){
  const chest=A.joints.torso;
  const geo=chest.children.find(o=>o.isMesh).geometry;
  for(const beat of attacks.filter(e=>e.kind==='elbow')){
   seek(beat.at);
   // The centres of the rounded steel caps are the real elbow joints.
   // Query each triangle of the opposing cuirass instead of the cue marker.
   const mid=chest.worldToLocal(world(B.joints.rightFore));
   let near=Infinity;
   for(let i=0;i<geo.index.count;i+=3){
    const ix=n=>geo.index.getX(i+n);
    tri.setFromAttributeAndIndices(geo.attributes.position,ix(0),ix(1),ix(2));
    near=Math.min(near,mid.distanceTo(tri.closestPointToPoint(mid,xyz)));
   }
   worst=Math.max(worst,Math.abs(near-.035*B.scale)*METRES);
  }
  const press=attacks.find(e=>e.kind==='drive');
  for(let n=0;n<=80;n++){
   seek(press.at+n*press.duration/80);
   gap=Math.max(gap,boss(A).distanceTo(boss(B))*METRES);
   assert.ok(v(0,0,1).applyQuaternion(shieldOrientation(A)).x>.97);
   assert.ok(v(0,0,1).applyQuaternion(shieldOrientation(B)).x<-.97);
  }
 }
 t.diagnostic('Elbow proxy to armour error '+(worst*1000).toFixed(2)+' mm, boss separation '+(gap*1000).toFixed(4)+' mm');
 assert.ok(worst<.004&&gap<.001);
});
