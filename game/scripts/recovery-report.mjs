// From game/: node scripts/recovery-report.mjs > review/recovery-report.json
// Compare only the recovery switch within this build. All distances refer to
// the defender. Each interval includes impact and excludes the next action.
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Vector3} from 'three';
import {duelPlan} from '../src/action.mjs';
import {createFighter} from '../src/cast.mjs';
import {dressRook,unpackRooks} from '../src/rooks.mjs';
import {METRES} from '../src/flight.mjs';
import {inspectMotion} from '../src/dynamic.mjs';

const hz=120,run=11;
const raw=gunzipSync(readFileSync(new URL('../assets/rooks.bin.gz',import.meta.url)));
const suits=unpackRooks(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength));
function round(n){
 if(!Number.isFinite(n))throw Error('Missing or nonfinite measurement');
 return +n.toFixed(4);
}

function setup(hd,enabled){
 const pair=['w','b'].map(c=>{
  const f=createFighter('r',c);
  return hd?dressRook(f,suits[c]):f;
 });
 const plan=duelPlan('r','r',5,1,'heavy',1,undefined,enabled);
 plan.sample(0,...pair); // Bind suits and resolve the actual step schedule.
 return {plan,pair,beats:plan.events.filter(e=>e.style)};
}

function measure({plan,pair,beats},i){
 const hit=beats[i],next=beats[i+1],start=hit.at;
 const index=hit.side===1?1:0,f=pair[index];
 const correction=plan.recoveries.find(c=>c.side===-hit.side&&c.at===start);
 const elapsed=at=>round(1000*(at-start));
 const plannedLandings=plan.events
  .filter(e=>e.kind==='step'&&e.side===-hit.side&&e.at>=start&&e.at<next.at)
  .map(e=>{
   const move=correction?.moves.find(m=>m.land===e.at);
   return {at_s:round(e.at),afterHit_ms:elapsed(e.at),recovery:!!e.recovery,
    ...(move?{foot:move.foot===0?'left':'right',liftAfterHit_ms:elapsed(move.start)}:{})};
  });
 const n=Math.ceil((next.at-start)*hz-1e-9);
 let negatives=0,deficit=0,min=Infinity,peakCOM=0,peakAnkle=0;
 let previous=null,firstNegative=null,streak=0,firstRun=null;
 for(let k=0;k<n;k++){
  const time=start+k/hz;
  const dyn=inspectMotion(plan,time,...pair)[index];
  if(!Number.isFinite(dyn.margin))throw Error('No dynamic support at '+time);
  const cm=dyn.margin*METRES*100;
  min=Math.min(min,cm);
  deficit+=Math.max(0,-cm);
  if(cm<0){
   firstNegative??=k;
   negatives++;streak=0;
  }else if(firstNegative!==null&&++streak===run)firstRun??=k-run+1;
  peakCOM=Math.max(peakCOM,dyn.speed);
  const feet=['leftFoot','rightFoot'].map(s=>f.joints[s].getWorldPosition(new Vector3()));
  if(previous)for(let j=0;j<2;j++){
   peakAnkle=Math.max(peakAnkle,feet[j].distanceTo(previous[j])*METRES*hz);
  }
  previous=feet;
 }
 const ms=k=>k===null?null:round(1000*k/hz);
 return {
  responsePlanned:!!correction,plannedLandings,samples:n,
  minDynamicMargin_cm:round(min),meanDeficit_cm:round(deficit/n),
  negativeSamples:negatives,negative_pct:round(100*negatives/n),
  firstNegative_ms:ms(firstNegative),firstRecovery_ms:ms(firstRun),
  peakHorizontalCOM_m_s:round(peakCOM),peakAnkle_m_s:round(peakAnkle)
 };
}

function compare(hd){
 const off=setup(hd,false),on=setup(hd,true);
 const results=[];
 for(const [i,e] of off.beats.entries()){
  if(!((e.brawl||e.riposte)&&['ram','elbow'].includes(e.kind)))continue;
  const next=off.beats[i+1];
  if(on.beats[i].at!==e.at||on.beats[i+1].at!==next.at)throw Error('Mismatched clocks');
  results.push({
   event:e.kind==='elbow'?(e.rising?'elbow II':'elbow I'):(e.riposte?'shield counter':'shield ram'),
   defender:off.pair[e.side===1?1:0].color,at_s:round(e.at),next:next.kind,until_s:round(next.at),
   off:measure(off,i),on:measure(on,i)
  });
 }
 if(results.length!==4)throw Error('Expected both rams and both elbows');
 return results;
}

const result={
 move:'a4xf4',distance:5,variant:1,grip:'heavy',hz,runSamples:run,runDuration_ms:round(1000*(run-1)/hz),
 definitions:{
  comparison:'Same build, recovery disabled vs enabled. Defender only. Each interval is [impact, next action).',
  margin:'Signed XCoM distance to the current support boundary. Horizontal COM velocity uses a centered 100 ms window.',
  meanDeficit_cm:'Mean of max(0, -margin) over all samples, including those inside support.',
  firstRecovery_ms:'Start of first 11 consecutive nonnegative samples after a negative one, measured from impact. Null if absent. Later losses remain possible.',
  timing:'Milliseconds from impact. Absolute times in seconds. Planned landings include original and replacement steps.',
  speeds:'Peak horizontal COM speed and peak 3D ankle speed of either foot in m/s. Ankle differences use adjacent samples inside the interval.'
 },
 HD:compare(true),SD:compare(false)
};
console.log(JSON.stringify(result,null,2));
