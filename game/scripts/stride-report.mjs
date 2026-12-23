// Compare the same movement from any two offline game checkouts.
// Usage: node scripts/stride-report.mjs path/to/old/game .
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {Vector3} from 'three';

const hz=120;
export async function measure(dir,distances=[5],orders=['wb']){
 const root=resolve(dir),src=name=>import(pathToFileURL(resolve(root,'src',name+'.mjs')).href);
 const {createFighter}=await src('cast'),{duelPlan}=await src('action');
 const {dressRook,unpackRooks}=await src('rooks'),{METRES}=await src('flight');
 const raw=gunzipSync(readFileSync(resolve(root,'assets/rooks.bin.gz')));
 const suits=unpackRooks(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength));
 const version=JSON.parse(readFileSync(resolve(root,'package.json'))).version;
 const results=[];
 for(const order of orders){
  const actors=[...order].map(c=>dressRook(createFighter('r',c),suits[c]));
  const f=actors[0],side=['left','right'];
  const x=(i,part)=>f.joints[side[i]+part].getWorldPosition(new Vector3()).x*METRES;
  const hip=()=>.5*(x(0,'Leg')+x(1,'Leg'));
  const plant=i=>f.root.localToWorld(f.support[i].pivot.clone()).x*METRES;
  for(const distance of distances){
   const plan=duelPlan('r','r',distance,1);
   plan.sample(0,...actors);
   const impact=plan.events.find(e=>e.style).at,origin=hip(),steps=[];
   let prev=Math.max(plant(0),plant(1)),moving;
   // The pose is evaluated from absolute time. Read both joint tracks in
   // world coordinates. Do not infer the order from planner event times.
   for(let k=0;k<=Math.ceil(hz*impact);k++){
    plan.sample(Math.min(k/hz,impact),...actors);
    const i=f.support.findIndex(s=>!s.plant);
    if(i>=0){
     if(!moving)moving={i};
     if(moving.i!==i||!f.support[1-i].plant)throw Error('Lost the support foot');
     for(const joint of ['Leg','Shin','Foot']){
      if(x(i,joint)>x(1-i,joint))moving[joint]??=k;
     }
    }else if(moving){
     const {i,Leg,Shin,Foot}=moving,pos=plant(i);
     if(![Leg,Shin,Foot].every(Number.isFinite))throw Error('Incomplete crossing');
     steps.push({foot:side[i],advance_m:pos-prev,hipLead_ms:1000*(Foot-Leg)/hz,
       kneeLead_ms:1000*(Foot-Shin)/hz,land_s:k/hz});
     prev=pos;moving=undefined;
    }
   }
   if(moving)throw Error('Unfinished step at impact');
   const approach_m=hip()-origin;
   const at=t=>{plan.sample(t,...actors);return hip()};
   const lateSpeed_m_s=(at(impact-.11)-at(impact-.21))/.1;
   const cues=plan.events.filter(e=>e.kind==='step');
   results.push({version,order,distance,impact,approach_m,lateSpeed_m_s,steps,
     defenderSteps:cues.filter(e=>e.side===-1&&e.at<impact).length,allStepCues:cues.length});
  }
 }
 return results;
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const dirs=process.argv.slice(2),results=[];
 for(const dir of dirs.length?dirs:['.'])results.push(...await measure(dir));
 console.log(JSON.stringify({hz,scene:'HD, rook vs rook, variant 1, default grip. Simulation time.',
  advance_m:'Forward separation of successive planted forefoot anchors, starting from the forward foot.',
  hipLead_ms:'Time from the moving hip passing the other hip to the corresponding ankle passing the other ankle.',
  kneeLead_ms:'Same measure using the knee instead of the hip.',
  lateSpeed_m_s:'Mean forward speed at the midpoint of the hip joints, 210 to 110 ms before first impact.',
  results},(_,v)=>typeof v==='number'?+v.toFixed(4):v,2));
}
