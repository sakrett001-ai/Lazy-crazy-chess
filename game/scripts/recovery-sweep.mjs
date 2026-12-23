// Broader, lower-cost check of the same deficit measure as recovery-report.mjs.
// Exercise each rook's equipment as attacker and defender, all file lengths.
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {duelPlan} from '../src/action.mjs';
import {createFighter} from '../src/cast.mjs';
import {dressRook,unpackRooks} from '../src/rooks.mjs';
import {inspectMotion} from '../src/dynamic.mjs';
import {METRES} from '../src/flight.mjs';

const raw=gunzipSync(readFileSync(new URL('../assets/rooks.bin.gz',import.meta.url)));
const suits=unpackRooks(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength));
const hz=60,results=[];
function sweep(hd,team,distance){
 const pair=[...team].map(c=>{
  const f=createFighter('r',c);
  return hd?dressRook(f,suits[c]):f;
 });
 const plans=[false,true].map(rec=>duelPlan('r','r',distance,1,'heavy',1,undefined,rec));
 for(const p of plans)p.sample(0,...pair);
 const beats=plans[0].events.filter(e=>e.style);
 for(const [i,e] of beats.entries()){
  if(!((e.brawl||e.riposte)&&['ram','elbow'].includes(e.kind)))continue;
  const defender=e.side>0?1:0;
  const n=Math.ceil((beats[i+1].at-e.at)*hz-1e-9);
  const [off,on]=plans.map(p=>{
   let total=0;
   for(let k=0;k<n;k++){
    const s=inspectMotion(p,e.at+k/hz,...pair)[defender];
    if(!Number.isFinite(s.margin))throw Error('Missing contact at '+e.at+' sample '+k);
    total+=Math.max(-100*METRES*s.margin,0);
   }
   return total/n;
  });
  const response=plans[1].recoveries.some(c=>c.at===e.at);
  results.push({hd,attacker:team[0],distance,beat:i+1,kind:e.kind,response,
   off_cm:+off.toFixed(4),on_cm:+on.toFixed(4),reduction_cm:+(off-on).toFixed(4)});
 }
}
for(const hd of [false,true])for(const team of ['wb','bw'])for(let d=1;d<=7;d++)sweep(hd,team,d);
const reduced=results.filter(r=>r.reduction_cm>0).length;
console.log(JSON.stringify({hz,variant:1,grip:'heavy',metric:'Mean dynamic deficit until next attack',
 count:results.length,reduced,results},null,2));
if(results.length!==112||reduced!==112||results.some(r=>!r.response))process.exitCode=1;
