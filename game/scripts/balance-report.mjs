// From game: node scripts/balance-report.mjs [--baseline path/to/v08/game]
// Both releases use the same HD actors and motion clock. In 0.8, inspect
// the alternating swing windows instead of counting asynchronous dust FX.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {Vector3} from 'three';
import {METRES} from '../src/flight.mjs';
import {balance} from '../src/balance.mjs';
import {readRig} from '../src/biomechanics.mjs';
import {response} from '../src/axial.mjs';
const args=process.argv.slice(2);
if(args.length&&!(args.length===2&&args[0]==='--baseline'))throw Error('Pass --baseline followed by a game directory');
const pos=j=>j.getWorldPosition(new Vector3()),cm=100*METRES;
const round=x=>{if(!Number.isFinite(x))throw Error('Nonfinite data');return +x.toFixed(3)};
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const samples=120;
const width=([l,r])=>round(Math.abs(l.x-r.x)*cm),depth=([l,r])=>round(Math.abs(l.z-r.z)*cm);
const feet=f=>['left','right'].map(s=>f.root.worldToLocal(pos(f.joints[s+'Foot'])));
function activationPeak(strength){
 let peak=0;
 for(let i=0;i<samples;i++)peak=Math.max(peak,Math.abs(response(i/samples,1.65,strength).angle));
 return round(peak*180/Math.PI);
}
async function audit(dir){
 const file=path=>new URL(path,dir);
 const [{duelPlan},{createFighter},{dressRook,unpackRooks}]=await Promise.all(
  ['action','cast','rooks'].map(n=>import(file('src/'+n+'.mjs'))));
 const raw=gunzipSync(readFileSync(file('assets/rooks.bin.gz')));
 const data=unpackRooks(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length));
 const pair=['w','b'].map(c=>dressRook(createFighter('r',c),data[c]));
 const plan=duelPlan('r','r',5,1),hits=plan.events.filter(e=>e.style);
 const seek=t=>plan.sample(t,...pair);
 seek(0);
 const first=feet(pair[0]),current=!!pair[0].support;
 const out={version:JSON.parse(readFileSync(file('package.json'))).version,
  openingWidth_cm:width(first),openingStagger_cm:depth(first)};
 const gaze=[],hipX=[],previous=new Map(),trips=[];
 let minWidth=Infinity,shin=0,two=0,count=0,fast=0,fastAt,tripDistance=0;
 const start=hits[0].at,frames=Math.floor(plan.finish*samples)+1;
 for(let k=0;k<frames;k++){
  const t=k/samples;
  seek(t);
  for(const f of pair){
   const r=readRig(f);
   const bootPositions=feet(f);
   minWidth=Math.min(minWidth,width(bootPositions));
   const hips=f.joints.leftLeg.position.clone().lerp(f.joints.rightLeg.position,.5);
   hipX.push(hips.x*cm);
   const b=balance(f);
   if(b.feet.every(foot=>foot.plant))two++;
   count++;
   if(current){
    const eye=pos(f.axial.eye),aim=pos(f.axial.look).sub(eye);
    const other=f===pair[0]?pair[1]:pair[0];
    gaze.push(aim.angleTo(pos(other.axial.eye).sub(eye))*180/Math.PI);
   }
   for(const [i,s] of ['left','right'].entries()){
    const foot=f.joints[s+'Foot'],q=pos(foot);
    const plant=current?f.support[i].plant:i===Math.floor(t/.145)%2;
    if(plant)shin=Math.max(shin,r[s].ankle);
    const prev=previous.get(foot);
    if(prev){
     const speed=prev.q.distanceTo(q)*METRES*samples;
     if(speed>fast){fast=speed;fastAt=[f.color,s,round(t)]}
    }
    // A transfer begins with actual lift-off. Ignore toe roll that keeps
    // part of a sole in contact. Exclude a not-yet-completed last transfer.
    const lifted=current?!plant:q.y>.05*f.scale+.00001;
    const from=lifted?(prev?.from??prev?.q??q):null;
    if(t<=start&&f===pair[0]&&!lifted&&prev?.from){
     const horizontal=Math.hypot(q.x-prev.from.x,q.z-prev.from.z)*cm;
     trips.push(round(horizontal));tripDistance+=horizontal;
    }
    previous.set(foot,{q,from});
   }
  }
 }
 Object.assign(out,{framesPerActor:frames,minimumWidth_cm:minWidth,approachSwings:trips.length,
  approachFootTravel_cm:trips,meanSwingDisplacement_cm:round(tripDistance/trips.length),
  hipExcursion_cm:round(Math.max(...hipX)-Math.min(...hipX)),
  peakStanceShin_deg:round(shin),peakAnkleSpeed_m_s:round(fast),peakAt:fastAt});
 if(current){
  Object.assign(out,{doubleSupport_pct:round(100*two/count),gazeMean_deg:round(mean(gaze)),gazePeak_deg:round(Math.max(...gaze))});
  out.impacts=hits.map(e=>{
   seek(e.at);
   const f=pair[e.side===1?0:1],q=balance(f),foot=feet(f);
   return {at_s:round(e.at),kind:e.kind,attacker:f.color,mass_kg:round(q.mass),feet:q.feet.map(z=>z.points.length),
    width_cm:width(foot),stagger_cm:depth(foot),staticMargin_cm:round(q.margin*cm),
    beforeArmIK_cm:round(e.braceMargin*cm),transmission:round(e.transmission)};
  });
 }
 return out;
}
const report={move:'a4xf4',variant:1,detail:'HD',hz:samples,until:'finish strike',
 note:'Ankle centre distances. Horizontal travel per complete swing, not step length between consecutive footfalls. Foot counts are contact corners. Margins are static.',
 responsePeak_deg:{activation10:activationPeak(.10),activation90:activationPeak(.90)}};
if(args.length)report.baseline=await audit(pathToFileURL(resolve(args[1])+'/'));
report.current=await audit(new URL('../',import.meta.url));
console.log(JSON.stringify(report,null,2));
