import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Vector3} from 'three';
import {duelPlan} from '../src/action.mjs';
import {createFighter} from '../src/cast.mjs';
import {dressRook,unpackRooks} from '../src/rooks.mjs';
import {METRES} from '../src/flight.mjs';

test('The shield arm stays compact between elbow strikes and releases each ram without whipping back',t=>{
 const raw=gunzipSync(readFileSync(new URL('../assets/rooks.bin.gz',import.meta.url)));
 const suits=unpackRooks(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength));
 const actors=['w','b'].map(c=>dressRook(createFighter('r',c),suits[c]));
 const plan=duelPlan('r','r',5,1),hz=120;
 plan.sample(0,...actors);
 const hits=plan.events.filter(e=>e.style);
 const rams=hits.filter(e=>e.kind==='ram');
 const elbows=hits.filter(e=>e.kind==='elbow');
 const position=node=>node.getWorldPosition(new Vector3()).multiplyScalar(METRES);
 const centre=j=>position(j.shield);
 const peaks=[];
 for(const hit of rams){
  const j=actors[hit.side===1?0:1].joints;
  let previous,peak=0;
  for(let i=Math.ceil(hit.at*hz);i<=(hit.at+.425)*hz;i++){
   plan.sample(i/hz,...actors);
   const point=centre(j);
   if(previous)peak=Math.max(peak,point.distanceTo(previous)*hz);
   previous=point;
  }
  peaks.push(peak);
 }
 const offsets=[];
 for(let i=0;i<=(elbows[1].at-elbows[0].at)*hz;i++){
  plan.sample(elbows[0].at+i/hz,...actors);
  const j=actors[1].joints;
  offsets.push(centre(j).x-position(j.leftArm).x);
 }
 const range=Math.max(...offsets)-Math.min(...offsets);
 t.diagnostic(JSON.stringify({peakShield_m_s:peaks,foreAftTravelRelativeToShoulder_m:range}));
 // Regression limits for this duel only, not biological maxima.
 assert.equal(peaks.length,2);
 assert.ok(peaks.every(v=>v<10));
 assert.ok(range<.20);
});
