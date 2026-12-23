import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Vector3} from 'three';
import {createFighter} from '../src/cast.mjs';
import {duelPlan} from '../src/action.mjs';
import {dressRook,unpackRooks} from '../src/rooks.mjs';
import {readRig} from '../src/biomechanics.mjs';
import {METRES} from '../src/flight.mjs';

const pair=()=>['w','b'].map(c=>createFighter('r',c));
const names=['left','right'];

test('Rooks start split, cover distance with longer steps and brace on both feet at each impact',t=>{
 const [a,b]=pair();
 const counts=[];
 let narrowest=Infinity,stagger=Infinity;
 for(const d of [1,5,7]){
  const p=duelPlan('r','r',d,1);
  const hits=p.events.filter(e=>e.style);
  const steps=p.events.filter(e=>e.kind==='step'&&e.side===1&&e.at<hits[0].at);
  counts.push(steps.length);
  for(const e of [{at:0,side:1},...hits]){
   p.sample(e.at,a,b);
   for(const f of [a,b]){
    const [l,r]=f.support;
    assert.ok(l.plant&&r.plant);
    narrowest=Math.min(narrowest,METRES*(l.t.x-r.t.x));
    if(!e.at||(e.side===1?a:b)===f)
     stagger=Math.min(stagger,(!e.at&&f===a&&steps.length%2?-1:1)*METRES*(l.t.z-r.t.z));
   }
  }
 }
 t.diagnostic(JSON.stringify({approachSteps:counts,minimumWidth_m:narrowest,minimumLead_m:stagger}));
 assert.ok(counts[0]<counts[1]&&counts[1]<counts[2]&&counts[1]<=5);
 assert.ok(narrowest>.42&&stagger>.36);
});

test('Neither exchange crosses the feet or breaks the supporting chain before knockdown',t=>{
 const [a,b]=pair();
 let width=Infinity,hipMin=Infinity,hipMax=-Infinity,ankle=0,double=0,samples=0;
 for(const variant of [0,1]){
  const p=duelPlan('r','r',5,variant);
  for(let i=0;i<=120*p.finish;i++){
   p.sample(i/120,a,b);
   for(const f of [a,b]){
    const [l,r]=f.support,rig=readRig(f);
    samples++;
    assert.ok(l.plant||r.plant);
    if(l.plant&&r.plant)double++;
    width=Math.min(width,METRES*(l.t.x-r.t.x));
    const hip=f.joints.leftLeg.position.x;
    hipMin=Math.min(hipMin,hip);
    hipMax=Math.max(hipMax,hip);
    for(const [j,foot] of f.support.entries()){
     const actual=f.joints[names[j]+'Foot'].getWorldPosition(new Vector3());
     const target=f.root.localToWorld(foot.t.clone());
     assert.ok(actual.distanceTo(target)<1e-6);
     if(foot.plant){
      assert.ok(Math.abs(Math.min(foot.toe.y,foot.heel.y))<1e-7);
      ankle=Math.max(ankle,rig[names[j]].ankle);
     }
    }
   }
  }
 }
 const shift=METRES*(hipMax-hipMin);
 t.diagnostic(JSON.stringify({width_m:width,lateralHipTravel_m:shift,peakShin_deg:ankle,doubleSupport:double/samples}));
 assert.ok(shift>.10&&width>.30&&ankle<40&&double/samples>.32);
});

test('Heel, ball and toe predictions agree with the deformed HD boots on the board',t=>{
 const data=gunzipSync(readFileSync(new URL('../assets/rooks.bin.gz',import.meta.url)));
 const suits=unpackRooks(data.buffer.slice(data.byteOffset,data.byteOffset+data.length));
 const [a,b]=pair().map(f=>dressRook(f,suits[f.color]));
 const p=duelPlan('r','r',5,1);
 const vertex=new Vector3(),boots=[];
 for(const f of [a,b])for(const i of [0,1]){
  const {skinIndex}=f.hd.geometry.attributes,ids=[];
  for(let k=0;k<skinIndex.count;k++)if(skinIndex.getX(k)===(i?20:12))ids.push(k);
  assert.ok(ids.length>100);
  boots.push({f,i,ids});
 }
 let worst=0,checked=0,heelUp=0;
 for(let frame=0;frame<=p.finish*12;frame++){
  p.sample(frame/12,a,b);
  for(const f of [a,b])f.root.updateMatrixWorld(true);
  for(const {f,i,ids} of boots){
   const info=f.support[i];
   if(!info.plant)continue;
   checked++;
   if(info.heel.y>.004)heelUp++;
   let low=Infinity;
   for(const k of ids)
    low=Math.min(low,f.hd.getVertexPosition(k,vertex).applyMatrix4(f.hd.matrixWorld).y);
   worst=Math.max(worst,Math.abs(low)*METRES);
  }
 }
 t.diagnostic(JSON.stringify({checked,heelUp,maximumContactError_mm:1000*worst}));
 assert.ok(heelUp>15&&checked>200&&worst<.0001);
});
