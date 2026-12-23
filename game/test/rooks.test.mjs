import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Vector3} from 'three';
import {createFighter} from '../src/cast.mjs';
import {duelPlan,pose} from '../src/action.mjs';
import {dressRook,unpackRooks,suitFloor} from '../src/rooks.mjs';

const gz=readFileSync(new URL('../assets/rooks.bin.gz',import.meta.url));
const data=gunzipSync(gz);
const raw=data.buffer.slice(data.byteOffset,data.byteOffset+data.length);
const suits=unpackRooks(raw);
const HD=c=>dressRook(createFighter('r',c),suits[c]);
const both=['w','b'];

test('Keep both cinema suits, their skinned components and two independent live hands',()=>{
 for(const c of both){
  const {geo,pivots}=suits[c];
  assert.equal(pivots.length,21);
  assert.equal(geo.attributes.position.count,c==='w'?110492:152156);
  assert.equal(geo.index.count/3,c==='w'?201388:274730);
  const f=HD(c);
  assert.equal(f.hd.skeleton.bones.length,21);
  assert.equal(f.hd.name,c==='w'?'Ivory':'Onyx');
  assert.throws(()=>dressRook(f,suits[c]));
  for(const prop of ['weapon','guard']){
   const digits=f.digits[prop].flat();
   assert.equal(new Set(digits).size,15);
   for(const joint of digits)assert.ok(joint.children.some(m=>m.isMesh&&m.visible));
  }
  // The bound palms of the source bust would obscure moving digits.
  const skin=geo.attributes.skinIndex;
  for(let i=0;i<skin.count;i++)assert.ok(![8,16].includes(skin.getX(i)));
  assert.equal(f.joints.torso.children.filter(m=>m.isMesh&&m.visible).length,0);
  assert.equal(f.joints.head.children.filter(m=>m.isMesh&&m.visible).length,0);
 }
});

test('A truncated or incompatible rig never replaces either of the light actors',()=>{
 assert.throws(()=>unpackRooks(raw.slice(0,-1)),/Missing mesh/);
 const corrupt=raw.slice(0);
 const bytes=new Uint8Array(corrupt);
 bytes[0]=0;assert.throws(()=>unpackRooks(corrupt),/Unknown rig/);
 bytes[0]=76;bytes[4]^=1;
 assert.throws(()=>unpackRooks(corrupt),/Wrong suit/);
 assert.throws(()=>dressRook(createFighter('p','w'),suits.w));
});

test('Seeking through disarm, changing detail and returning to the gallery preserve the grip clock',()=>{
 for(const c of both){
  const other=c==='w'?'b':'w',p=duelPlan('r','r',5,1);
  const hd=[HD(c),HD(other)],sd=[createFighter('r',c),createFighter('r',other)];
  p.sample(0,...sd);
  const at=p.weapons.release;
  assert.ok(at>2&&at<2.2);
  for(const dt of [-.02,.05,.27,1.6,3,.17,-.07]){
   const read=pair=>{
    p.sample(at+dt,...pair);
    const f=pair[1],h=f.joints.hammer;
    assert.equal(h.parent,dt<0?f.joints.weapon:f.root);
    return [h.getWorldPosition(new Vector3()).toArray(),...f.digits.weapon.flat().map(j=>j.quaternion.toArray())].flat();
   };
   const a=read(hd),b=read(sd);
   assert.ok(a.every((x,i)=>Math.abs(x-b[i])<1e-7));
  }
  p.sample(p.duration,...hd);
  pose(hd[1],'idle',0);
  assert.equal(hd[1].joints.hammer.parent,hd[1].joints.weapon);
 }
});

test('The actual posed, weighted body meets the floor after a fall and rewinds deterministically',()=>{
 for(const c of both){
  const a=HD(c),b=HD(c==='w'?'b':'w'),p=duelPlan('r','r',5,1);
  const low=t=>{
   p.sample(t,a,b);b.root.updateMatrixWorld(true);
   return suitFloor(b.hd);
  };
  const atRest=low(p.duration);
  // Independent Three.js path used by skinned raycasts.
  const mesh=b.hd,v=new Vector3();let y=Infinity;
  for(let i=0;i<mesh.geometry.attributes.position.count;i++){
   mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld);y=Math.min(y,v.y);
  }
  assert.ok(Math.abs(y-atRest)<1e-6);
  assert.ok(atRest>=-1e-6&&atRest<.015,'grounding error '+atRest);
  for(const dt of [0,.16,.39,.58,.92,1.1])assert.ok(low(p.finish+dt)>-.002);
  low(0);assert.ok(Math.abs(low(p.duration)-atRest)<1e-7);
 }
});
