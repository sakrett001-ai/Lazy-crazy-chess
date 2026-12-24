// Run from game/. Optionally add --frames and one or more checkout directories.
// Data are taken from the very same visible joints and support targets as WebGL.
import {readFileSync} from 'node:fs';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {Vector3} from 'three';

const span=values=>Math.max(...values)-Math.min(...values);
const mid=(a,b)=>a.clone().lerp(b,.5);
const world=node=>node.getWorldPosition(new Vector3());
const flat=p=>[p.x,p.z];
export async function measure(dir='.',includeFrames=false){
 const root=resolve(dir),load=name=>import(pathToFileURL(resolve(root,'src',name+'.mjs')).href);
 const {createFighter}=await load('cast'),{duelPlan}=await load('action');
 const {dressRook,unpackRooks}=await load('rooks'),{METRES}=await load('flight');
 const {battleTicks}=await load('combat-clock');
 const cm=METRES*100;
 const raw=gunzipSync(readFileSync(resolve(root,'assets/rooks.bin.gz')));
 const suits=unpackRooks(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length));
 const fighters=['w','b'].map(c=>dressRook(createFighter('r',c),suits[c]));
 const plan=duelPlan('r','r',5,1,'heavy');
 const ticks=battleTicks(plan.duration,30);
 function sample(t){
  plan.sample(t,...fighters);
  return fighters.map((f,i)=>{
   const j=f.joints,s=i?-1:1;
   const hip=mid(world(j.leftLeg),world(j.rightLeg)).multiplyScalar(cm);
   const l=world(j.leftArm).multiplyScalar(cm),r=world(j.rightArm).multiplyScalar(cm);
   const axis=l.clone().sub(r).multiplyScalar(s);
   const shield=x=>j.shield.localToWorld(new Vector3(x,.012,.145).multiplyScalar(f.scale)).multiplyScalar(cm);
   return {hip:flat(hip),height:hip.y,angle:Math.atan2(axis.x,-axis.z)*180/Math.PI,lead:axis.x,
    shoulders:[flat(l),flat(r)],boss:shield(-.014),plate:[flat(shield(-.14)),flat(shield(.14))],
    feet:f.support.map(p=>({pos:flat(f.root.localToWorld(p.pivot.clone()).multiplyScalar(cm)),plant:p.plant}))};
  });
 }
 sample(0);
 const beats=plan.events.filter(e=>e.style),press=beats.find(b=>b.kind==='drive');
 const first=beats[0].at,second=beats[1].at;
 const grid=(a,b)=>Array.from({length:1+Math.floor(120*(b-a)+1e-8)},(_,i)=>sample(a+i/120));
 const entry=grid(0,.86).map(p=>p[1]),angle=grid(first,second).map(p=>p[0]);
 const push=grid(press.at,press.at+press.duration),black=push.map(p=>p[1]);
 const heights=black.map(p=>p.height);
 const extrema=values=>[Math.min(...values),Math.max(...values)];
 const version=JSON.parse(readFileSync(resolve(root,'package.json'))).version;
 const summary={version,firstHit_s:first,release_s:plan.weapons.release,finish_s:plan.finish,
  entry:{shoulderSweep_deg:span(entry.map(f=>f.angle)),minLead_cm:Math.min(...entry.map(f=>f.lead)),
   doubleSupport:entry.every(f=>f.feet.every(foot=>foot.plant)),
   pivotTravel_cm:Math.max(...[0,1].map(i=>Math.max(...entry.map(f=>Math.hypot(...f.feet[i].pos.map((x,j)=>x-entry[0].feet[i].pos[j]))))))},
  afterBlock:{lateralRange_cm:span(angle.map(f=>f.hip[1]))},
  press:{start_s:press.at,samples:push.length,
   travel_cm:black[0].hip[0]-black.at(-1).hip[0],extrema_cm:extrema(heights),range_cm:span(heights),
   peakAt_s:press.at+heights.indexOf(Math.max(...heights))/120,
   brake_cm:Math.max(...heights)-heights.at(-1),
   bossGap_mm:10*Math.max(...push.map(([a,b])=>a.boss.distanceTo(b.boss)))},
  catches:plan.recoveries.map(c=>({at_s:c.at,kind:c.kind,foot:c.moves[0].foot?'R':'L',lift_ms:(c.moves[0].start-c.at)*1000}))};
 if(includeFrames)summary.frames=ticks.map((k,i)=>{
  const t=k*plan.duration/10000;
  return {i,t,poses:sample(t)};
 });
 return summary;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const dirs=process.argv.slice(2).filter(a=>a!=='--frames'),versions=[];
 for(const dir of dirs.length?dirs:['.'])versions.push(await measure(dir,process.argv.includes('--frames')));
 console.log(JSON.stringify({scene:'HD a4xf4, variant 1, heavy, 120 Hz in simulation time, 30 fps for optional video samples',
 definitions:'Entry through 0.86 s. Defender shoulder line in the board plane. Pivots are planned foot anchors. Height and lateral excursion use the midpoint between hip joints. The press ends at the last 120 Hz sample inside contact. Boss gap compares two solved targets, not the entire shield geometry.',versions},
 (_,v)=>typeof v==='number'?+v.toFixed(5):v,2));
}
