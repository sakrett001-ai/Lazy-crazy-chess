import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {Quaternion, Vector3} from 'three';
import {createFighter} from '../src/cast.mjs';
import {duelPlan, pose, stride} from '../src/action.mjs';
import {dressRook,unpackRooks} from '../src/rooks.mjs';

const v=()=>new Vector3(),deg=180/Math.PI;
const sides=['left','right'];
const pos=j=>j.getWorldPosition(v());
const orient=j=>j.getWorldQuaternion(new Quaternion());
const tilt=(shin,boot)=>{
 const v=pos(shin).sub(pos(boot)).applyQuaternion(orient(boot).invert());
 return deg*Math.atan2(v.z,v.y);
};

test('A planted boot can lift its heel without sliding or penetrating the board',t=>{
 const a=createFighter('r','w'),b=createFighter('r','b');
 const p=duelPlan('r','r',5,1);
 const anchor=new Map();
 let slip=0,rolled=0,flat=0,fallMax=0,airMax=0,plantMax=0;
 for(let frame=0;frame/120<=p.duration;frame++){
  const time=frame/120;
  p.sample(time,a,b);
  for(const f of [a,b])for(const [i,name] of sides.entries()){
   const shin=f.joints[name+'Shin'],foot=f.joints[name+'Foot'];
   const pitch=tilt(shin,foot),support=f.support[i];
   if(f===b&&time>p.finish+.1){
    fallMax=Math.max(fallMax,pitch);continue;
   }
   const up=v().set(0,1,0).applyQuaternion(orient(foot));
   if(support.plant){
    const pivot=f.root.localToWorld(support.pivot.clone());
    if(!anchor.has(foot))anchor.set(foot,pivot);
    slip=Math.max(slip,pivot.distanceTo(anchor.get(foot)));
    // Reconstruct the probes in the actual boot frame so a floating or
    // disconnected rig cannot pass by reporting a stable target alone.
    const heel=foot.localToWorld(v().set(0,-.05,-.047).multiplyScalar(f.scale));
    const toe=foot.localToWorld(v().set(0,-.05,.107).multiplyScalar(f.scale));
    assert.ok(Math.min(heel.y,toe.y)>-1e-7);
    assert.ok(pos(foot).distanceTo(f.root.localToWorld(support.t.clone()))<1e-6);
    if(up.y<.9999)rolled++;
    plantMax=Math.max(plantMax,pitch);flat++;
   }else{
    anchor.delete(foot);
    if(up.y<.9999)rolled++;
    airMax=Math.max(airMax,pitch);
   }
  }
 }
 t.diagnostic('5 cells at 120 Hz, planted / swing / collapse peaks (degrees): '+
   [plantMax,airMax,fallMax].map(x=>x.toFixed(2)).join(' / ')+', anchor drift '+(1700*slip).toFixed(5)+' mm');
 assert.ok(flat>1800&&rolled>400);
 assert.ok(slip<1e-7&&fallMax<30&&airMax<56);
});

test('Walking and running release the free ankle but not the supporting foot',()=>{
 const f=createFighter('r','w');
 for(const mode of ['walk','run']){
  let swingPeak=-Infinity,soleTravel=0;
  for(let i=0;i<240;i++){
   const phase=i/240;
   f.root.position.z=stride(f,mode)*phase;
   pose(f,mode,phase,1,0);
   const side=sides[(phase>=.25&&phase<.75)?0:1];
   const foot=f.joints[side+'Foot'];
   swingPeak=Math.max(swingPeak,tilt(f.joints[side+'Shin'],foot));
   soleTravel=Math.max(soleTravel,Math.abs(v().set(0,0,1).applyQuaternion(orient(foot)).y));
  }
  assert.ok(soleTravel>.22);
  assert.ok(swingPeak<(mode==='walk'?29:40));
 }
});

test('Each moving boot clears the tiles with both game meshes and both skinned suits',t=>{
 const data=gunzipSync(readFileSync(new URL('../assets/rooks.bin.gz',import.meta.url)));
 const suits=unpackRooks(data.buffer.slice(data.byteOffset,data.byteOffset+data.length));
 const point=v();
 for(const hd of [false,true]){
  const actors=['w','b'].map(c=>{
   const f=createFighter('r',c);return hd?dressRook(f,suits[c]):f;
  });
  const boots=actors.flatMap(f=>sides.map((s,i)=>{
   const mesh=hd?f.hd:f.joints[s+'Foot'].children.find(c=>c.isMesh);
   const geo=mesh.geometry.attributes,ids=[];
   for(let k=0;k<geo.position.count;k++)
    if(!hd||geo.skinIndex.getX(k)===(i?20:12))ids.push(k);
   assert.ok(ids.length>=100);
   return {mesh,ids};
  }));
  let low=Infinity;
  for(const pair of [actors,actors.slice().reverse()]){
   const p=duelPlan('r','r',5,1);
   for(let i=0;i<=90;i++){
    p.sample(i/90*p.duration,...pair);
    for(const f of pair)f.root.updateMatrixWorld(true);
    for(const {mesh,ids} of boots)for(const k of ids)
     low=Math.min(low,mesh.getVertexPosition(k,point).applyMatrix4(mesh.matrixWorld).y);
   }
  }
  t.diagnostic((hd?'HD':'SD')+' boot clearance '+(low*1700).toFixed(5)+' mm');
  assert.ok(low>-.00001&&low<.0001,low);
 }
});
