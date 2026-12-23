import {test} from 'node:test';
import assert from 'node:assert/strict';
import {combatCamera} from '../src/combat-camera.mjs';
import {battleStep,battleTicks} from '../src/combat-clock.mjs';
import {duelPlan} from '../src/action.mjs';

test('Eight shots stay on the same side of the action for each rook approach',()=>{
 for(let d=1;d<=7;d++){
  const plan=duelPlan('r','r',d,1);
  const shots=[];
  for(let i=0;i<=plan.duration*60;i++){
   const t=i/60,cam=combatCamera(t,plan,16/9);
   assert.ok(Math.cos(cam.yaw)>.75&&cam.distance>1.4);
   if(shots.at(-1)!==cam.shot)shots.push(cam.shot);
   const tall=combatCamera(t,plan,4/3);
   assert.ok(tall.distance>=cam.distance&&tall.shot===cam.shot);
  }
  assert.deepEqual(shots,['approach','disarm','ram','elbows','shove','riposte','finish','settle']);
 }
});
test('The clean recording uses the game clock and keeps every strike on screen',()=>{
 const plan=duelPlan('r','r',5,1),ticks=battleTicks(plan.duration,30);
 assert.ok(ticks.at(-1)*plan.duration/10000<=plan.duration-.001);
 assert.ok(ticks.length>255&&ticks.length<300);
 assert.ok(ticks.every((x,i)=>x<10000&&(!i||x>ticks[i-1])));
 for(const e of plan.events.filter(b=>b.style)){
  const times=ticks.map(k=>k*plan.duration/10000);
  assert.ok(times.some(t=>t>=e.at&&t-e.at<.045));
 }
 let t=0;
 for(let i=0;i<ticks.length;i++){
  assert.ok(Math.abs(ticks[i]*plan.duration/10000-t)<.001);
  t=battleStep(t,1/60,plan.finish);
  t=battleStep(t,1/60,plan.finish);
 }
 assert.ok(t>=plan.duration-.001);
});
