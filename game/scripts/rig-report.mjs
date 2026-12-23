// node scripts/rig-report.mjs [--baseline PATH_TO_GAME] > review/rig-report.json
// Both versions are evaluated by this checkout's geometric readout.
// Counts are limb observations on a uniform grid. Event poses are sampled
// separately, so neither counts nor adjacent-frame rotations are biased.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {Quaternion, Vector3} from 'three';
import {readRig} from '../src/biomechanics.mjs';

const hz=120, sides=['left','right'];
const args=process.argv.slice(2);
if(args.length && (args.length!==2 || args[0]!=='--baseline'))
 throw Error('Usage: node scripts/rig-report.mjs [--baseline PATH_TO_GAME]');
const round=(x,n=2)=>{
 if(!Number.isFinite(x))throw Error('Invalid measurement');
 return +x.toFixed(n);
};
const format=row=>Object.fromEntries(Object.entries(row).map(([k,v])=>[k,round(v)]));

async function measure(dir){
 const file=path=>new URL(path,dir);
 const [{createFighter},{duelPlan},{dressRook,unpackRooks},{METRES}]=await Promise.all(
  ['cast','action','rooks','flight'].map(name=>import(file('src/'+name+'.mjs'))));
 const bytes=gunzipSync(readFileSync(file('assets/rooks.bin.gz')));
 const suits=unpackRooks(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
 const pair=['w','b'].map(c=>dressRook(createFighter('r',c),suits[c]));
 const plan=duelPlan('r','r',5,1,'heavy',1,Array(5).fill(1));
 const seek=t=>plan.sample(t,...pair);
 const peaks={elbow:0,wrist:0,knee:0,ankle:0,elevation:0};
 const previous=new Map(),step={w:0,b:0};
 let wristOver60=0,elbowOver140=0,plant=0,swing=0,fall=0;
 const frames=Math.floor(plan.duration*hz)+1;
 for(let i=0;i<frames;i++){
  const t=i/hz;
  seek(t);
  for(const f of pair){
   const r=readRig(f);
   for(const side of sides){
    const sample=r[side],hand=f.joints[side==='left'?'guard':'weapon'];
    for(const key of Object.keys(peaks))peaks[key]=Math.max(peaks[key],sample[key]);
    if(sample.wrist>60)wristOver60++;
    if(sample.elbow>140)elbowOver140++;
    const q=hand.getWorldQuaternion(new Quaternion()).normalize();
    if(previous.has(hand))step[f.color]=Math.max(step[f.color],q.angleTo(previous.get(hand))*180/Math.PI);
    previous.set(hand,q);
    // Older releases used fixed 145 ms intervals. Now read actual contacts.
    if(f===pair[1]&&t>plan.finish+.1)fall=Math.max(fall,sample.ankle);
    else if(f.support?.[sides.indexOf(side)]?.plant??(side===sides[Math.floor(t/.145)%2]))plant=Math.max(plant,sample.ankle);
    else swing=Math.max(swing,sample.ankle);
   }
  }
 }
 const release=plan.weapons.release;
 if(release===null)throw Error('No hammer release');
 seek(release);
 const releasePose={time_s:round(release,6),blackRightWrist_deg:round(readRig(pair[1]).right.wrist)};
 const blows=plan.events.filter(e=>e.kind==='elbow');
 if(blows.length!==2)throw Error('Expected two elbow contacts');
 const elbowImpacts=blows.map(e=>{
  seek(e.at);
  const actor=e.side===1?pair[0]:pair[1],arm=readRig(actor).right;
  const xyz=actor.joints.rightFore.getWorldPosition(new Vector3()).multiplyScalar(METRES);
  return {time_s:round(e.at,6),actor:actor.color,rightElbow_deg:round(arm.elbow),
   rightWrist_deg:round(arm.wrist),rightElbowWorld_m:xyz.toArray().map(x=>round(x,4))};
 });
 seek(6.5);
 const pose={};
 for(const f of pair){
  const r=readRig(f);
  for(const side of sides)pose[f.color+'_'+side]=format(r[side]);
 }
 return {version:JSON.parse(readFileSync(file('package.json'),'utf8')).version,frames,
  observationsPerJoint:4*frames,peaks_deg:format(peaks),wristOver60,elbowOver140,
  anklePositivePeaks_deg:format({plant,swing,blackFall:fall}),maxHandWorldStep_deg:format(step),
  release:releasePose,elbowImpacts,poseAt6_50s_deg:pose};
}
const report={move:'a4xf4',actors:['Ivory','Onyx'],variant:1,impact:'heavy',hz,
 units:'Geometric angles in degrees. Counts are individual limb samples. World rotation is per 1/120 s.'};
if(args.length)report.baseline=await measure(pathToFileURL(resolve(args[1])+'/'));
report.current=await measure(new URL('../',import.meta.url));
console.log(JSON.stringify(report,null,2));
