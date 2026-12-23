// Exercise the same two actors, legal capture and handoff used by the viewer.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Vector3,Quaternion} from 'three';
import {createFighter} from '../src/cast.mjs';
import {Game,demo} from '../src/rules.mjs';
import {duelPlan} from '../src/action.mjs';
import {flight,METRES,MASS} from '../src/flight.mjs';

function bout(percent=100,level='heavy'){
 const scene=demo('breach'),game=new Game(scene.fen);
 const move=game.play(scene.from,scene.to),fen=game.fen;
 const a=createFighter(move.piece,move.color),b=createFighter(move.victim.type,move.victim.color);
 const range=Math.max(Math.abs(move.from.charCodeAt(0)-move.to.charCodeAt(0)),Math.abs(move.from[1]-move.to[1]));
 const plan=duelPlan(a.type,b.type,range,1,level,1,Array(5).fill(percent/100));
 const {hammer,weapon}=b.joints;
 const sample=t=>{
  plan.sample(t,a,b);
  return {position:hammer.getWorldPosition(new Vector3()),rotation:hammer.getWorldQuaternion(new Quaternion()),
   attached:hammer.parent===weapon,state:plan.weapons.reading(t)};
 };
 sample(0);
 return {a,b,hammer,plan,sample,game,fen,w:plan.weapons};
}
function close(a,b,tolerance=1e-8){
 assert.ok(Math.abs(a-b)<tolerance,'expected '+a+' ≈ '+b+' ± '+tolerance);
}
function samePose(a,b,tolerance=1e-7){
 assert.ok(a.position.distanceTo(b.position)*METRES<tolerance,'world position discontinuity');
 assert.ok(a.rotation.angleTo(b.rotation)<tolerance,'world rotation discontinuity');
}
function floorHeight(hammer){
 hammer.updateWorldMatrix(true,true);
 let y=Infinity;
 hammer.traverseVisible(o=>{
  if(!o.isMesh)return;
  const p=o.geometry.attributes.position,m=o.matrixWorld.elements;
  for(let i=0;i<p.count;i++){
   y=Math.min(y,m[1]*p.getX(i)+m[5]*p.getY(i)+m[9]*p.getZ(i)+m[13]);
  }
 });
 return y*METRES;
}

test('Legal rook duel: 100% loses the hammer, 120% retains it, same board result',()=>{
 const at100=bout(),at120=bout(120);
 for(const fight of [at100,at120]){
  const {w,plan,sample,game,fen}=fight;
  assert.ok(sample(w.monitored.at-.1).attached);
  assert.equal(sample(w.monitored.at+.05).state.state,'sliding');
  const last=sample(plan.duration),lost=fight===at100;
  assert.equal(last.state.state,lost?'released':'recovered');
  assert.equal(last.attached,!lost);
  assert.equal(w.release!==null,lost);
  assert.equal(plan.events.filter(e=>e.kind==='loose').length,lost?1:0);
  assert.equal(plan.events.filter(e=>e.kind==='clang').length,w.trajectory?.hits.length??0);
  assert.equal(plan.events.find(e=>e.kind==='finish').side,1);
  assert.equal(game.fen,fen);
  assert.equal(game.history.length,1);
 }
 assert.equal(at100.fen,at120.fen);
 assert.equal(at100.w.monitored.impact.impulse,at120.w.monitored.impact.impulse);
 for(const [level,state] of [['light','held'],['medium','recovered']]){
  const {plan,sample}=bout(100,level),last=sample(plan.duration);
  assert.ok(last.attached);assert.equal(last.state.state,state);
 }
});

test('Scrubbing across release and impact reproduces the same pose and contact state',()=>{
 for(const strength of [100,120]){
  const {plan,w,sample}=bout(strength),t=w.monitored.at;
  const times=[0,t-.1,t,t+.043,t+.108,t+.12,t+.22,t+.59,plan.finish+.4,plan.duration];
  const frames=times.map(sample);
  const events=structuredClone(plan.events);
  for(const i of [3,9,2,8,4,1,7,0,5,6,2,9]){
   const f=sample(times[i]);
   samePose(f,frames[i]);assert.equal(f.attached,frames[i].attached);
   assert.deepEqual(f.state,frames[i].state);
  }
  assert.deepEqual(plan.events,events);
 }
});

test('Hammer leaves the real animated hand without a teleport or orientation jump',()=>{
 const {w,sample}=bout(),t=w.release;
 assert.ok(t>w.monitored.at+.100);
 const before=sample(t-1e-7),at=sample(t),after=sample(t+1e-7);
 assert.ok(before.attached&&!at.attached&&!after.attached);
 samePose(before,at,.00005);samePose(at,after,.00005);samePose(at,w.launch);
 assert.equal(at.state.state,'released');assert.ok(at.state.airborne);
 assert.ok(at.state.forces.every(n=>n===0));
 assert.ok(sample(t+.4).state.curls.every(x=>x<.01));
 assert.ok(sample(t-.01).attached);
});

test('Actual hammer vertices clear the board and stay in world space as the owner falls',t=>{
 const {w,sample,plan,b,hammer}=bout(),body=w.trajectory;
 assert.ok(body.settled);
 const end=body.samples.at(-1).t;
 assert.ok(w.release+end<plan.finish);
 let low=Infinity;
 for(let i=0;i<=Math.ceil((plan.duration-w.release)*120);i++){
  const time=Math.min(plan.duration,w.release+i/120);
  const pose=sample(time);
  assert.ok(!pose.attached);
  samePose(pose,body.sample(time-w.release));
  low=Math.min(low,floorHeight(hammer));
 }
 const standing=sample(plan.finish),up=b.joints.head.getWorldPosition(new Vector3());
 const fallen=sample(plan.duration),down=b.joints.head.getWorldPosition(new Vector3());
 assert.ok(up.y-down.y>.42,'control: fighter must really fall');
 samePose(standing,fallen);
 t.diagnostic('minimum rendered height over 120 Hz trace: '+(low*1000).toFixed(4)+' mm');
 assert.ok(Number.isFinite(low)&&low>-.0001);
 assert.ok(floorHeight(hammer)<.003);
});

test('Free flight obeys gravity and conserves energy. Halving dt preserves first landing',t=>{
 const {w}=bout(),body=w.trajectory,first=body.samples[0];
 const impact=body.hits[0].time;
 assert.ok(impact>0&&body.hits[0].impulse>0);
 let err=0;
 for(const f of body.samples){
  if(f.t>=impact)break;
  const predicted=first.center.clone().addScaledVector(first.velocity,f.t);
  predicted.y-=.5*9.81*f.t*f.t;
  close(f.center.distanceTo(predicted),0);
  close(f.velocity.y,first.velocity.y-9.81*f.t);
  const axis=new Vector3(0,1,0).applyQuaternion(f.quaternion);
  const axial=f.omega.dot(axis)**2;
  const kinetic=.5*MASS*f.velocity.lengthSq()+
   .5*(body.along*axial+body.across*(f.omega.lengthSq()-axial));
  close(kinetic+MASS*9.81*f.center.y,f.energy);
  err=Math.max(err,Math.abs(f.energy-first.energy));
 }
 assert.ok(err<1e-7);
 assert.ok(body.samples.every(s=>s.energy<=first.energy+1e-7));
 const fine=flight({...w.launch,dt:body.dt/2});
 const difference=Math.abs(fine.hits[0].time-impact);
 assert.ok(difference<=body.dt+1e-9);
 assert.ok(body.penetration<.01&&fine.penetration<.005);
 t.diagnostic('free energy error '+err.toExponential(2)+' J, first landing '+impact.toFixed(6)+
  ' s, refinement shift '+(1000*difference).toFixed(3)+' ms');
});

test('The opening palm and all five digits clear the shaft through the last millisecond of contact',t=>{
 let minimum=Infinity,probes=0;
 const v=new Vector3();
 // The last cases straddle the boundary where a very slow loss of support
 // turns into recovery. The slider UI also allows unequal finger strengths.
 for(const percent of [85,95,100,103,105,105.5,105.7,106]){
  const {w,sample,hammer,b}=bout(percent);
  if(percent===106){assert.equal(w.release,null);continue}
  assert.ok(w.release!==null);
  const unit=.001*b.scale;
  for(let ms=-18;ms<=120;ms++){
   sample(w.release+ms/1000);
   b.root.updateMatrixWorld(true);
   const inv=hammer.matrixWorld.clone().invert();
   b.joints.weapon.traverseVisible(o=>{
    if(!o.isMesh||o.parent===hammer)return;
    const ps=o.geometry.attributes.position,m=inv.clone().multiply(o.matrixWorld);
    for(let i=0;i<ps.count;i++){
     v.fromBufferAttribute(ps,i).applyMatrix4(m).divideScalar(unit);
     // Capsule including tolerance for the thin accent rings.
     const gap=Math.hypot(v.x,v.z,Math.min(0,v.y+107))-15.05;
     minimum=Math.min(minimum,gap*unit*METRES);probes++;
    }
   });
  }
 }
 assert.ok(probes>1e6&&minimum>=0);
 t.diagnostic('hand vertex samples '+probes+', minimum clearance '+(minimum*1000).toFixed(3)+' mm');
});
