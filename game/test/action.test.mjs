import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3,Quaternion,Box3} from 'three';
import {createFighter} from '../src/cast.mjs';
import {duelPlan,pose,stride} from '../src/action.mjs';

const types='prbnqk';
const V=(...args)=>new Vector3(...args);
const blade=f=>f.type==='q'?V(0,.36*f.scale,0):f.joints.weaponTip.position.clone();
const shield=f=>f.joints.shield.localToWorld(V(-.014,.012,.145).multiplyScalar(f.scale));
const chest=f=>f.joints.torso.localToWorld(V(0,.214,.082).multiplyScalar(f.scale));
const cm=170;
function* cases(distances){
 const cast=color=>[...types].map(k=>createFighter(k,color));
 const white=cast('w'),black=cast('b');
 // Include both kings as a geometry test, independent of legal move generation.
 for(const a of white)for(const b of black)for(const d of distances)for(const v of [0,1]){
  const plan=duelPlan(a.type,b.type,d,v);
  plan.sample(0,a,b);
  yield [a,b,plan];
 }
}

test('real spear, blade and shield anchors stay in contact for 100 ms',t=>{
 let count=0,error=0;
 for(const [a,b,plan] of cases([1,2,7])){
  const finish=plan.events.filter(e=>e.kind==='finish');
  assert.equal(finish.length,1);assert.equal(finish[0].side,1);
  assert.ok(plan.events.some(e=>e.side===-1&&e.style));
  for(const e of plan.events){
   if(e.style==='bolt'){
    const arrow=plan.arrows.find(x=>x.at===e.at);
    plan.sample(arrow.start,a,b);
    const tip=a.joints.weapon.localToWorld(V(0,.071,.420).multiplyScalar(a.scale));
    assert.ok(tip.distanceTo(V(...arrow.from))<1e-5);
    if(e.kind!=='dodge'){
     plan.sample(e.at,a,b);
     assert.ok(V(...arrow.to).distanceTo(e.kind==='shield'?shield(b):chest(b))<1e-5);
    }
    continue;
   }
   if(!['shield','parry','body','finish','ram'].includes(e.kind))continue;
   const actor=e.side>0?a:b,target=e.side>0?b:a;
   for(let frame=0;frame<=6;frame++){
    plan.sample(e.at+frame/60,a,b);
    const hit=e.style==='ram'?shield(actor):actor.joints.weapon.localToWorld(blade(actor));
    const mark=e.style==='ram'&&target.type==='n'?target.root.localToWorld(V(0,.54,.25)):
      e.kind==='ram'&&(e.brawl||e.riposte)?target.joints.torso.localToWorld(V(0,.214,.126).multiplyScalar(target.scale)):
      e.kind==='shield'?shield(target):
      e.kind==='parry'?target.joints.weapon.localToWorld(blade(target).multiplyScalar(.52)):
      chest(target);
    error=Math.max(error,hit.distanceTo(mark)*cm);
   }
   count++;
  }
 }
 t.diagnostic(count+' contacts, peak gap '+error.toFixed(4)+' cm');
 assert.ok(error<3);
});

test('world-space head motion and planted boot and hoof drift in duels',t=>{
 let maxSpeed=0,maxAccel=0,maxSlip=0;
 const fps=60,deg=180/Math.PI;
 for(const [a,b,plan] of cases([1,7])){
  const last=new Map();
  for(let i=0;i<=plan.duration*fps;i++){
   const time=i/fps;
   plan.sample(time,a,b);
   for(const f of [a,b]){
    const prev=last.get(f),q=f.joints.head.getWorldQuaternion(new Quaternion());
    const d=prev?q.clone().multiply(prev.q.clone().invert()):null;
    if(d)maxSpeed=Math.max(maxSpeed,d.angleTo(new Quaternion())*deg*fps);
    if(prev?.d)maxAccel=Math.max(maxAccel,d.angleTo(prev.d)*deg*fps**2);
    if(f.type==='r'){
     const pivots=f.support.map(foot=>foot.plant?f.root.localToWorld(foot.pivot.clone()):null);
     pivots.forEach((p,i)=>{
      if(p&&prev?.pivots[i])maxSlip=Math.max(maxSlip,p.distanceTo(prev.pivots[i])*cm);
     });
     last.set(f,{d,q,pivots});
     continue;
    }
    const plant=Math.floor(time/.145);
    const feet=f.type==='n'?(plant%2?['horseFRHoof','horseBLHoof']:['horseFLHoof','horseBRHoof']):
      [plant%2?'rightFoot':'leftFoot'];
    const foot=feet.map(pair=>f.joints[pair].getWorldPosition(V()));
    const anchor=plant===prev?.plant?prev.anchor:foot;
    if(f===a||time<=plan.finish+.1){
     const slip=Math.max(...foot.map((p,i)=>p.distanceTo(anchor[i])))*cm;
     maxSlip=Math.max(maxSlip,slip);
    }
    last.set(f,{d,q,plant,anchor});
   }
  }
 }
 t.diagnostic('head '+maxSpeed.toFixed(2)+' deg/s, '+maxAccel.toFixed(2)+' deg/s². Boot / hoof drift '+maxSlip.toFixed(3)+' cm');
 assert.ok(maxSpeed<348);assert.ok(maxAccel<3232);assert.ok(maxSlip<3);
});

test('walking and running foot locks are independent of frame order',()=>{
 for(const type of types)for(const action of ['walk','run']){
  const f=createFighter(type,'w');
  const plants=type==='n'?[['horseFLHoof',.75],['horseFRHoof',.25],['horseBLHoof',.25],['horseBRHoof',.75]]:
    [['leftFoot',.75],['rightFoot',.25]];
  for(const [joint,start] of plants){
   let anchor;
   for(const offset of [.19,0,.5,.07,.42,.27]){
    const phase=start+offset;
    f.root.position.z=phase*stride(f,action);
    pose(f,action,phase);
    const foot=f.joints[joint].getWorldPosition(V());
    anchor??=foot;
    assert.ok(foot.distanceTo(anchor)*cm<3);
   }
  }
 }
});

test('rewinding restores poses and the queen swaps her crossbow for a dagger',()=>{
 const a=createFighter('q','w'),b=createFighter('r','b'),p=duelPlan('q','r',5,0);
 const frame=time=>{
  p.sample(time,a,b);a.root.updateMatrixWorld();b.root.updateMatrixWorld();
  return [a,b].flatMap(f=>Object.values(f.joints).flatMap(j=>[...j.matrixWorld.elements,j.visible]));
 };
 const first=frame(p.arrows[0].start);
 assert.ok(a.joints.crossbow.visible);
 frame(p.finish);assert.ok(a.joints.dagger.visible);
 frame(p.duration);
 assert.deepEqual(frame(p.arrows[0].start),first);
});

test('the rook leads the ram with the face of the shield and the fallen army settles on the floor',()=>{
 for(const color of ['w','b'])for(const type of types){
  const a=createFighter('r',color==='w'?'b':'w'),b=createFighter(type,color);
  const plan=duelPlan('r',type,3,0);
  const ram=plan.events.find(e=>e.style==='ram'&&e.side===1);
  plan.sample(ram.at,a,b);
  const normal=V(0,0,1).applyQuaternion(a.joints.shield.getWorldQuaternion(new Quaternion()));
  assert.ok(normal.x>.65,'shield face angled away from '+type);
  for(const age of [.23,.39,.51,.66,.83,1.34]){
   plan.sample(plan.finish+age,a,b);
   b.root.updateMatrixWorld(true);
   const box=new Box3();
   b.root.traverseVisible(m=>{
    if(m.isMesh&&!m.userData.flexible)box.union(new Box3().setFromObject(m,true));
   });
   assert.ok(box.min.y>=-1e-5,'underground '+type);
   if(age>1)assert.ok(Math.abs(box.min.y)<1e-5,'hovering '+type);
  }
 }
});
