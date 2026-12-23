import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Vector3} from 'three';
import {duelPlan} from '../src/action.mjs';
import {createFighter} from '../src/cast.mjs';
import {dressRook,unpackRooks} from '../src/rooks.mjs';
import {METRES} from '../src/flight.mjs';

const raw=gunzipSync(readFileSync(new URL('../assets/rooks.bin.gz',import.meta.url)));
const suits=unpackRooks(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length));
const make=(c,hd)=>hd?dressRook(createFighter('r',c),suits[c]):createFighter('r',c);

test('Rooks lead with the anatomical left shoulder, elbow and shield throughout the entry',t=>{
 let minShoulder=Infinity,minHand=Infinity,minElbow=Infinity,minShield=Infinity;
 for(const hd of [false,true])for(const order of ['wb','bw']){
  const pair=[...order].map(c=>make(c,hd));
  for(let d=1;d<=7;d++){
   const p=duelPlan('r','r',d,1),end=p.events.find(e=>e.style).at-.51;
   for(let k=0;k<=Math.ceil(end*60);k++){
    p.sample(Math.min(k/60,end),...pair);
    for(const f of pair){
     const j=f.joints;
     const z=(node,y=0,d=0)=>f.root.worldToLocal(node.localToWorld(new Vector3(0,y,d))).z*METRES;
     minShoulder=Math.min(minShoulder,z(j.leftArm)-z(j.rightArm));
     minElbow=Math.min(minElbow,z(j.leftFore)-z(j.rightFore));
     minHand=Math.min(minHand,z(j.guard)-z(j.weapon));
     minShield=Math.min(minShield,z(j.shield,.012*f.scale,.145*f.scale)-z(j.hammer,.395*f.scale));
     assert.ok(j.torso.rotation.y<-.35&&j.torso.rotation.y>-.62);
    }
   }
  }
 }
 t.diagnostic(JSON.stringify({minShoulder,minElbow,minHand,minShield}));
 assert.ok(minShoulder>.23&&minHand>.31&&minElbow>.25&&minShield>.09);
});

test('First hammer strike releases the weapon shoulder and restores guard on rewind',()=>{
 for(const variant of [0,1]){
  const pair=['w','b'].map(c=>make(c,true)),plan=duelPlan('r','r',5,variant);
  const hit=plan.events.find(e=>e.style);
  function shoulders(t){
   plan.sample(t,...pair);
   return pair.map((f,i)=>{
    const x=s=>f.joints[s+'Arm'].getWorldPosition(new Vector3()).x;
    return (i?-1:1)*(x('left')-x('right'))*METRES;
   });
  }
  const guard=shoulders(.2);
  assert.ok(guard.every(v=>v>.21));
  const strike=shoulders(hit.at);
  assert.ok(strike[0]<-.20);
  if(variant)assert.ok(strike[1]>.20);
  shoulders(plan.finish+.7);
  assert.deepEqual(shoulders(.2),guard);
 }
});
