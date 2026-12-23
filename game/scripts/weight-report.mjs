// Supply game directories for other versions to compare identical landmarks.
// Each checkout needs node_modules and its own HD suits. No network requests.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {Vector3} from 'three';
const hz=120;
async function measure(dir){
 const root=resolve(dir);
 const src=async name=>import(pathToFileURL(resolve(root,'src',name+'.mjs')).href);
 const {createFighter}=await src('cast'),{duelPlan}=await src('action');
 const {dressRook,unpackRooks}=await src('rooks');
 const raw=gunzipSync(readFileSync(resolve(root,'assets/rooks.bin.gz')));
 const suits=unpackRooks(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength));
 const actors=['w','b'].map(c=>dressRook(createFighter('r',c),suits[c]));
 const plan=duelPlan('r','r',5,1);
 plan.sample(0,...actors);
 const hits=plan.events.filter(e=>e.style),rams=hits.filter(e=>e.kind==='ram');
 const elbows=hits.filter(e=>e.kind==='elbow');
 if(hits.length!==8||rams.length!==2||elbows.length!==2)throw Error('Unexpected shot list');
 const pos=j=>j.getWorldPosition(new Vector3()).multiplyScalar(1.70);
 const path=[0,0],vy=[0,0],peak=[0,0],prev=[];
 let guardTravel=0,lastShield;
 for(let k=0;k<=hz*plan.finish;k++){
  const time=k/hz;
  plan.sample(time,...actors);
  for(const [i,f] of actors.entries()){
   const j=f.joints,hips=pos(j.leftLeg).lerp(pos(j.rightLeg),.5),shield=pos(j.shield);
   if(k){
    path[i]+=Math.abs(hips.z-prev[i].hips.z);
    if(i===0?time<hits[0].at:time>=hits[1].at&&time<rams[0].at){
     vy[i]=Math.max(vy[i],hz*Math.abs(hips.y-prev[i].hips.y));
    }
    if((k-1)/hz>=rams[1-i].at&&time<=rams[1-i].at+.425)
     peak[i]=Math.max(peak[i],hz*shield.distanceTo(prev[i].shield));
   }
   if(i===1&&time>=elbows[0].at&&time<=elbows[1].at){
    if(lastShield)guardTravel+=shield.distanceTo(lastShield);
    lastShield=shield;
   }
   prev[i]={hips,shield};
  }
 }
 const version=JSON.parse(readFileSync(resolve(root,'package.json'))).version;
 return {version,lateralPath_m:path,peakVerticalSpeed_m_s:vy,peakShieldSpeedAfterRam_m_s:peak,
  blackShieldPathBetweenElbows_m:guardTravel};
}
const dirs=process.argv.slice(2),versions=[];
for(const dir of dirs.length?dirs:['.'])versions.push(await measure(dir));
console.log(JSON.stringify({hz,scene:'HD a4xf4, white first. Simulation time, default grip, variant 1.',
 columns:['white','black'],measurements:{
 lateralPath_m:'Sum of absolute board Z displacements of the midpoint of the hips, from start to final contact.',
 peakVerticalSpeed_m_s:'Same landmark. White before first hit. Black from the second hit to the first ram.',
 peakShieldSpeedAfterRam_m_s:'World speed of shield node, first 425 ms after own shield strike.',
 blackShieldPathBetweenElbows_m:'World path of shield node between the two elbow contacts.'
 },versions},(_,v)=>typeof v==='number'?+v.toFixed(5):v,2));
