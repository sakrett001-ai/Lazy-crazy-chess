import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Vector3} from 'three';
import {METRES} from '../src/flight.mjs';
import {createFighter} from '../src/cast.mjs';
import {duelPlan} from '../src/action.mjs';
import {dressRook,unpackRooks} from '../src/rooks.mjs';

test('HD approach keeps knee travel in reserve and short transfers do not rock the entire body',t=>{
 const raw=gunzipSync(readFileSync(new URL('../assets/rooks.bin.gz',import.meta.url)));
 const suits=unpackRooks(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length));
 const fighters=['w','b'].map(c=>dressRook(createFighter('r',c),suits[c]));
 const plan=duelPlan('r','r',5,1),hz=120;
 const hits=plan.events.filter(e=>e.style);
 const end=hits.find(e=>e.brawl&&e.kind==='ram').at;
 const lateral=[0,0],peakY=[0,0],last=[];
 for(let i=0;i<=hz*plan.finish;i++){
  const at=i/hz;
  plan.sample(at,...fighters);
  for(const [k,f] of fighters.entries()){
   const {leftLeg,rightLeg}=f.joints;
   const p=leftLeg.getWorldPosition(new Vector3())
     .lerp(rightLeg.getWorldPosition(new Vector3()),.5).multiplyScalar(METRES);
   if(i){
    lateral[k]+=Math.abs(p.z-last[k].z);
    if(k===0?at<hits[0].at:at>=hits[1].at&&at<end)
     peakY[k]=Math.max(peakY[k],hz*Math.abs(p.y-last[k].y));
   }
   last[k]=p;
  }
 }
 // Clip regressions, not limits on human movement. Lateral travel sums
 // all world-Z displacements, including deliberate flank changes.
 t.diagnostic(JSON.stringify({lateralTravel_m:lateral,approachPeakVertical_m_s:peakY}));
 assert.ok(lateral.every(m=>m<2.0));
 assert.ok(peakY[0]<.75&&peakY[1]<1.35);
});
