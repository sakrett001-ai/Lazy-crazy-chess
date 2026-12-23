import {test} from 'node:test';
import assert from 'node:assert/strict';
import {heading,duration} from '../src/travel.mjs';
test('board yaw and acceleration stay bounded, including backsteps and lateral moves',t=>{
 let peak=0,acceleration=0;
 for(const team of ['w','b'])for(let x=-7;x<=7;x++)for(let z=-7;z<=7;z++){
  if(!x&&!z)continue;
  const seconds=.43+.198*Math.hypot(x,z),N=Math.ceil(120*seconds),dt=seconds/N;
  let old=heading(x,z,team,0).yaw,speed=0;
  for(let i=1;i<=N;i++){
   const {yaw,step}=heading(x,z,team,i/N),rate=(yaw-old)/dt;
   peak=Math.max(peak,Math.abs(rate)*180/Math.PI);
   acceleration=Math.max(acceleration,Math.abs(rate-speed)/dt*180/Math.PI);
   assert.ok(Math.abs(Math.sin(yaw+step)-x/Math.hypot(x,z))<1e-7);
   old=yaw;speed=rate;
  }
  assert.ok(Math.abs(old-(team==='w'?Math.PI:0))<1e-7);
 }
 t.diagnostic('board yaw '+peak.toFixed(2)+' deg/s, '+acceleration.toFixed(2)+' deg/s²');
 assert.ok(peak<=348&&acceleration<=3232);
 assert.ok(duration('a1','h8')>duration('h7','h6'));
});
