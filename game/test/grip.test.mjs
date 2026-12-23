import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {simulateGrip} from '../src/grip.mjs';
const hits=JSON.parse(readFileSync(new URL('../src/impact.json',import.meta.url)));
const run=(name,options={})=>simulateGrip({impulse:hits[name].impulse,...options});
const close=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b);
const sum=x=>x.reduce((a,b)=>a+b,0);

test('Five finger preload, static equilibrium and a missing initial grip',()=>{
 const rest=run('rest');
 assert.equal(rest.releaseTime,null);assert.equal(rest.firstSlipTime,null);
 assert.ok(rest.peakSlip<1e-10);
 const f=rest.sample(0);
 [64,38,48,41,25].forEach((n,i)=>close(f.forces[i],n));
 close(f.palmForce,88);close(f.resistance,-2.7*6.28);
 const open=run('heavy',{squeeze:0});
 assert.equal(open.releaseTime,null);
 assert.equal(open.sample(1).state,'no_contact');
 assert.equal(sum(open.sample(1).forces),0);
});

test('The measured impulses separate elastic return, retained slip and release',t=>{
 const light=run('light'),medium=run('medium'),heavy=run('heavy');
 assert.equal(light.sample(2).state,'held');
 assert.equal(light.plasticPath,0);
 assert.ok(light.peakSlip>.0005&&light.peakSlip<.002);
 close(light.sample(2).slip,0);
 assert.equal(medium.sample(.05).state,'sliding');
 assert.equal(medium.sample(2).state,'recovered');
 assert.ok(medium.sample(2).slip>.005&&medium.sample(2).slip<.015);
 assert.ok(medium.firstSlipTime<medium.recoveryTime&&medium.plasticWork>0);
 assert.equal(medium.releaseTime,null);
 const r=heavy.releaseTime,launch=heavy.sample(r);
 assert.ok(r>=.10&&r<.18);
 assert.equal(launch.state,'released');
 assert.equal(sum(launch.forces)+launch.palmForce,0);
 assert.ok(launch.velocity>1&&launch.omega>1);
 assert.ok(launch.slip>=heavy.parameters.handle+.043&&launch.slip<.24);
 assert.equal(heavy.recoveryTime,null);
 const late=heavy.sample(2);
 for(const k of ['slip','twist','velocity','omega'])close(late[k],launch[k]);
 assert.ok(launch.curls[1]>.5&&late.curls.every(v=>v<.01));
 t.diagnostic('axial travel, mm (light peak / medium residual / launch): '+
  [light.peakSlip,medium.sample(2).slip,launch.slip].map(x=>(x*1000).toFixed(3)).join(' / ')+
  ', release '+(r*1000).toFixed(2)+' ms');
});

test('Every finger can unload independently. Contact leaves the little finger first',()=>{
 const strong=run('heavy');
 for(let i=0;i<5;i++){
  const fingerStrength=Array(5).fill(1);fingerStrength[i]=.85;
  const f=run('heavy',{fingerStrength}).sample(.04);
  assert.ok(f.forces[i]<strong.sample(.04).forces[i]);
  assert.ok(f.curls[i]<strong.sample(.04).curls[i]);
 }
 const times=Array(5).fill(null);
 for(let j=0;j<400;j++){
  const f=strong.sample(j*strong.dt);
  f.forces.forEach((v,i)=>{if(v===0)times[i]??=j*strong.dt});
 }
 assert.ok(times[4]<times[3]&&times[3]<times[2]&&times[2]<times[1]);
 assert.equal(times[0],strong.releaseTime);
 assert.equal(times[1],strong.releaseTime);
 assert.ok(run('heavy',{fingerStrength:Array(5).fill(.85)}).releaseTime>.1);
 assert.equal(run('heavy',{fingerStrength:Array(5).fill(1.5)}).releaseTime,null);
});

test('Full-rate balances, shared friction budget and non-negative dissipation',()=>{
 for(const key of ['light','medium','heavy']){
  const g=run(key),{mass,inertia,radius,mu,arm,gravity,axial}=g.parameters;
  let impulse=0;
  for(let j=0;j<1/g.dt;j++){
   const dt=g.dt,a=g.sample(j*dt),b=g.sample((j+1)*dt);
   if(a.state==='released')break;
   assert.ok(a.forces.every(n=>n>=0)&&a.curls.every(x=>x>=0&&x<=1));
   close(a.forces[0]+a.palmForce,sum(a.forces.slice(1)));
   const capacity=mu*(a.palmForce+sum(a.forces));
   assert.ok(Math.hypot(a.resistance,a.torque/radius)<=capacity+1e-8);
   close(mass*(b.velocity-a.velocity),dt*(a.impact*axial+mass*gravity-a.resistance));
   close(inertia*(b.omega-a.omega),dt*(a.impact*arm-a.torque));
   close(b.slip-a.slip,dt*b.velocity);
   close(b.twist-a.twist,dt*b.omega);
   impulse+=dt*a.impact;
  }
  close(impulse,hits[key].impulse);
  assert.ok(g.maxViolation<1e-9&&g.plasticWork>=0);
 }
 const response=x=>simulateGrip({impulse:7.5,...x}).firstSlipTime;
 assert.equal(response({arm:0}),null);assert.equal(response({axial:0}),null);
 assert.ok(response({})>0);
});

test('Shaft length and pressure affect retention, with 232 load/preload pairs',()=>{
 const full=simulateGrip({impulse:18}),short=simulateGrip({impulse:18,handle:.08});
 assert.deepEqual(full.sample(0).forces,short.sample(0).forces);
 assert.equal(full.releaseTime,null);assert.ok(short.releaseTime>0);
 const rank={held:0,recovered:1,released:2};
 const prev=Array(29).fill(2);
 for(const squeeze of [.4,.6,.8,1,1.2,1.4,1.6,1.7]){
  let last=0;
  for(let impulse=0;impulse<=28;impulse++){
   const g=simulateGrip({impulse,squeeze}),r=rank[g.sample(2).state];
   assert.ok(r>=last&&r<=prev[impulse]);
   last=prev[impulse]=r;
  }
 }
});

test('Time-step refinement, random access, bounds and input validation',()=>{
 for(const key of ['light','medium','heavy']){
  const reference=run(key,{dt:.000125});
  for(const dt of [.001,.0005,.00025]){
   const g=run(key,{dt});
   const late=g.sample(2),saved=g.sample(.05);g.sample(-1);g.sample(10);
   assert.deepEqual(g.sample(.05),saved);
   saved.forces[0]=-1;assert.ok(g.sample(.05).forces[0]>=0);
   assert.equal(late.state,reference.sample(2).state);
   close(g.peakSlip,reference.peakSlip,.001);
   if(reference.releaseTime!==null){
    close(g.releaseTime,reference.releaseTime,.001);
    close(late.velocity,reference.sample(2).velocity,.015);
    close(late.omega,reference.sample(2).omega,.003);
   }
  }
 }
 for(const bad of [{impulse:NaN},{impulse:-1},{squeeze:Infinity},{mu:-1},{dt:0},
  {fingerStrength:[1,2]},{fingerStrength:[1,NaN,1,1,1]}]){
  assert.throws(()=>simulateGrip({impulse:5,...bad}),RangeError);
 }
});
