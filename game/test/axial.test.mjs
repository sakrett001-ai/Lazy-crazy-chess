import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Vector3,Quaternion} from 'three';
import {createFighter} from '../src/cast.mjs';
import {duelPlan,pose} from '../src/action.mjs';
import {dressRook,unpackRooks} from '../src/rooks.mjs';
import {response} from '../src/axial.mjs';

const raw=gunzipSync(readFileSync(new URL('../assets/rooks.bin.gz',import.meta.url)));
const data=unpackRooks(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength));
const sd=c=>createFighter('r',c),hd=c=>dressRook(sd(c),data[c]);
const position=o=>o.getWorldPosition(new Vector3());

test('Active damping reduces peak angular displacement for the same blow',()=>{
 const peak=activation=>{
  let max=0;
  for(let i=1;i<=240;i++){
   const r=response(i/120,1.65,activation);
   assert.ok(Number.isFinite(r.torque));
   max=Math.max(max,Math.abs(r.angle));
  }
  return max;
 };
 assert.ok(peak(.9)<.65*peak(.1));
 assert.equal(response(-.01,1,1).angle,0);
 assert.ok(Math.abs(response(1,1.65,.9).angle)<1e-6);
});

test('The split SD suit retains every triangle and moves at the belt and waist',()=>{
 for(const c of ['w','b']){
  const f=sd(c),mesh=f.joints.torso.getObjectByName('torso-mesh');
  const original=mesh.geometry.index.count;
  pose(f,'idle');
  const parts=['pelvis','lumbar'].map(key=>f.axial[key].getObjectByName(key+'-shell'));
  assert.ok(parts.every(m=>m.geometry.index.count>30));
  assert.equal(parts.reduce((n,m)=>n+m.geometry.index.count,mesh.geometry.index.count),original);
  const before=parts.map(m=>m.getWorldQuaternion(new Quaternion()));
  pose(f,'attack',.26);
  for(const [i,m] of parts.entries())assert.ok(before[i].angleTo(m.getWorldQuaternion(new Quaternion()))>.04);
  pose(f,'idle');pose(f,'idle');
  assert.equal(f.joints.torso.getObjectsByProperty('name','pelvis-shell').length,1);
  assert.equal(sd(c).joints.torso.getObjectByName('torso-mesh').geometry.index.count,original);
 }
});

test('HD axial controls deform weighted vertices and reproduce the pose after rewind',()=>{
 for(const c of ['w','b']){
  const a=hd(c),b=hd(c==='w'?'b':'w'),p=duelPlan('r','r',5,1);
  const seek=t=>{
   p.sample(t,a,b);a.root.updateMatrixWorld(true);
   return Object.values(a.axial).flatMap(x=>x.isObject3D?x.matrixWorld.elements:[x]);
  };
  const frame=seek(1.214);
  assert.ok(a.axial.activation>.6&&Math.abs(a.axial.torque)>.01);
  const {skinIndex,skinWeight}=a.hd.geometry.attributes;
  for(const [key,bone] of [['pelvis',0],['lumbar',1],['leftScapula',5],['rightScapula',13]]){
   const ctrl=a.axial[key];
   assert.equal(a.hd.skeleton.bones[bone].parent,ctrl);
   let k=-1;
   for(let i=0;i<skinIndex.count&&k<0;i++)for(let j=0;j<4;j++){
    if(skinIndex.getComponent(i,j)===bone&&skinWeight.getComponent(i,j)>.1)k=i;
   }
   assert.ok(k>=0);
   const v=a.hd.getVertexPosition(k,new Vector3());
   ctrl.position.x+=.01;a.root.updateMatrixWorld(true);
   assert.ok(v.distanceTo(a.hd.getVertexPosition(k,new Vector3()))>.0009);
   ctrl.position.x-=.01;
  }
  seek(p.duration);seek(.2);
  assert.deepEqual(seek(1.214),frame);
 }
});

test('The forward axis follows the other face while the chest turns, then follows the fall',t=>{
 const pair=[hd('w'),hd('b')],p=duelPlan('r','r',5,1),stats=[];
 for(let i=0;i<60*p.finish;i++){
  p.sample(i/60,...pair);
  for(const [k,f] of pair.entries()){
   const eye=position(f.axial.eye),look=position(f.axial.look).sub(eye);
   const target=position(pair[1-k].axial.eye).sub(eye);
   stats.push(look.angleTo(target)*180/Math.PI);
  }
 }
 const mean=stats.reduce((sum,x)=>sum+x,0)/stats.length,peak=Math.max(...stats);
 t.diagnostic(JSON.stringify({samples:stats.length,mean,peak}));
 assert.ok(mean<7&&peak<32);
 p.sample(p.duration,...pair);
 const {eye,look}=pair[0].axial;
 assert.ok(position(look).sub(position(eye)).normalize().y<-.4);
});
