import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3,Quaternion} from 'three';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {duelPlan,pose} from '../src/action.mjs';
import {createFighter} from '../src/cast.mjs';
import {dressRook,unpackRooks} from '../src/rooks.mjs';
import {readRig,softLimit,elbowStop} from '../src/biomechanics.mjs';

const pack=gunzipSync(readFileSync(new URL('../assets/rooks.bin.gz',import.meta.url)));
const suits=unpackRooks(pack.buffer.slice(pack.byteOffset,pack.byteOffset+pack.length));
const hd=c=>dressRook(createFighter('r',c),suits[c]);
const sides=['left','right'],deg=180/Math.PI;
const pos=j=>j.getWorldPosition(new Vector3());

test('Soft stop is continuous, monotone and preserves the central range',()=>{
 let prior=-1;
 for(let i=0;i<=1800;i++){
  const v=i/10,r=softLimit(v,131,elbowStop);
  assert.ok(r>=prior&&r<elbowStop&&r<=v);
  if(v<=131)assert.equal(v,r);
  prior=r;
 }
 assert.ok(Math.abs((softLimit(131.001,131,140)-131)/.001-1)<1e-6);
});

test('Elbow flexion uses the included directions of the segments, independent of scene orientation',()=>{
 const f=createFighter('r','b');
 for(const a of [0,30,75,90,130]){
  const j=f.joints,axis=j.rightFore.position.clone().normalize();
  const v=new Vector3(0,0,1).projectOnPlane(axis).normalize();
  const direction=axis.clone().applyAxisAngle(v,a/deg);
  j.rightFore.quaternion.setFromUnitVectors(j.weapon.position.clone().normalize(),direction);
  f.root.rotation.set(a*.03,-1.7,.8);j.rightArm.rotation.set(-1.1,2.5,1.7);
  const arm=readRig(f).right;
  const origin=pos(j.rightArm),middle=pos(j.rightFore),end=pos(j.weapon);
  const measured=middle.clone().sub(origin).angleTo(end.sub(middle))*deg;
  assert.ok(Math.abs(arm.elbow-a)<1e-5&&Math.abs(arm.elbow-measured)<1e-5);
 }
});

test('Both articulated cuffs have weighted vertices and roll about the forearm without moving the grip',()=>{
 for(const c of ['w','b']){
  const f=hd(c);
  pose(f,'guard');
  const {skinIndex,skinWeight}=f.hd.geometry.attributes;
  for(const [s,id] of [['left',8],['right',16]]){
   const roll=f.joints[s+'Roll'],h=s==='left'?f.joints.guard:f.joints.weapon;
   let idVertex=-1,total=0;
   for(let i=0;i<skinIndex.count;i++){
    if(skinIndex.getW(i)===id&&skinWeight.getW(i)>.83){total++;idVertex=i;}
   }
   assert.ok(total>50);
   const vertex=()=>{f.root.updateMatrixWorld(true);return f.hd.getVertexPosition(idVertex,new Vector3())};
   const hand=pos(h),base=vertex();
   roll.rotateOnAxis(h.position.clone().normalize(),.5);
   assert.ok(base.distanceTo(vertex())>.0005);
   assert.ok(hand.distanceTo(pos(h))<1e-9);
   assert.ok(f.hd.skeleton.bones[id].parent===roll);
  }
 }
});

test('Two rook exchanges, one to seven squares, 120 Hz. Check both hands even between hits',t=>{
 const actors=[createFighter('r','w'),createFighter('r','b')];
 let maxGrip=0,maxElbow=0,maxKnee=0,measurements=0;
 for(let range=1;range<=7;range++)for(const variant of [0,1]){
  const p=duelPlan('r','r',range,variant);
  for(let i=0;i<=p.duration*120;i++){
   p.sample(i/120,...actors);
   for(const f of actors){
    const rig=readRig(f);
    for(const s of sides){
     const r=rig[s];
     for(const v of Object.values(r))assert.ok(Number.isFinite(v));
     assert.ok(Math.abs(r.roll)<=76);
     maxGrip=Math.max(maxGrip,r.wrist);
     maxElbow=Math.max(maxElbow,r.elbow);
     maxKnee=Math.max(maxKnee,r.knee);measurements++;
    }
   }
  }
 }
 t.diagnostic(JSON.stringify({measurements,maxGrip,maxElbow,maxKnee}));
 assert.ok(maxGrip<60&&maxElbow<=elbowStop&&maxKnee<138);
});

test('The HD disarm, counter and guard recovery no longer snap between consecutive poses',t=>{
 const pair=[hd('w'),hd('b')],p=duelPlan('r','r',5,1);
 let jump=0,elbowStep=0,spike=0;
 const last=new Map();
 for(let i=0;i<=120*p.duration;i++){
  p.sample(i/120,...pair);
  for(const f of pair)for(const s of sides){
   const hand=s==='left'?f.joints.guard:f.joints.weapon;
   const q=hand.getWorldQuaternion(new Quaternion()),elbow=pos(f.joints[s+'Fore']);
   const c=last.get(hand);
   if(c){
    jump=Math.max(jump,c.q.angleTo(q)*deg);
    elbowStep=Math.max(elbowStep,elbow.distanceTo(c.elbow)*1.7);
   }
   last.set(hand,{q,elbow});
   spike=Math.max(spike,readRig(f)[s].wrist);
  }
 }
 t.diagnostic(JSON.stringify({jump,elbowStep,spike}));
 assert.ok(jump<23&&elbowStep<.12&&spike<60);
 p.sample(p.weapons.release,...pair);
 assert.ok(readRig(pair[1]).right.wrist<46);
 p.sample(6.5,...pair);
 assert.ok(readRig(pair[1]).left.wrist<30);
});
