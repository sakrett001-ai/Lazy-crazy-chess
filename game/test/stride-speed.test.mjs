import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Vector3} from 'three';
import {createFighter} from '../src/cast.mjs';
import {duelPlan} from '../src/action.mjs';
import {dressRook,unpackRooks} from '../src/rooks.mjs';
import {METRES} from '../src/flight.mjs';

test('The charging and retreating HD boots keep their steps without the old ankle speed spikes',t=>{
 const raw=gunzipSync(readFileSync(new URL('../assets/rooks.bin.gz',import.meta.url)));
 const suits=unpackRooks(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length));
 const pair=['w','b'].map(c=>dressRook(createFighter('r',c),suits[c]));
 const plan=duelPlan('r','r',5,1),hz=120;
 const first=plan.events.find(e=>e.style).at;
 const counter=plan.events.find(e=>e.riposte).at;
 const feet=pair.flatMap(f=>[f.joints.leftFoot,f.joints.rightFoot]);
 const maxima={approach:0,exchange:0,retreat:0};
 let previous;
 for(let i=0;i<=plan.finish*hz;i++){
  const time=i/hz;
  plan.sample(time,...pair);
  const current=feet.map(foot=>foot.getWorldPosition(new Vector3()));
  const phase=time<=first?'approach':time>=counter?'retreat':'exchange';
  if(previous)current.forEach((p,k)=>{
   maxima[phase]=Math.max(maxima[phase],p.distanceTo(previous[k])*METRES*hz);
  });
  previous=current;
 }
 t.diagnostic(JSON.stringify({peakAnkleSpeed_m_s:maxima}));
 // These are regression thresholds for this clip, not physiological limits.
 assert.ok(maxima.approach<7.4&&maxima.exchange<8.5&&maxima.retreat<9.5);
 assert.equal(plan.events.filter(e=>e.kind==='step'&&e.side===1&&e.at<first).length,3);
});
