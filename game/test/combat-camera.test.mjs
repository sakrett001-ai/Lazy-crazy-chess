import {test} from 'node:test';
import assert from 'node:assert/strict';
import {combatCamera} from '../src/combat-camera.mjs';
import {battleStep,battleTicks} from '../src/combat-clock.mjs';
import {duelPlan} from '../src/action.mjs';

import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {PerspectiveCamera,Vector3} from 'three';
import {createFighter} from '../src/cast.mjs';
import {dressRook,unpackRooks} from '../src/rooks.mjs';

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

test('The HD opening leaves headroom for the hammer and keeps the push-off visible',t=>{
 const raw=gunzipSync(readFileSync(new URL('../assets/rooks.bin.gz',import.meta.url)));
 const suits=unpackRooks(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length));
 const actors=['w','b'].map(c=>dressRook(createFighter('r',c),suits[c]));
 const plan=duelPlan('r','r',5,1),aspect=16/9;
 const cam=new PerspectiveCamera(32,aspect,.015,80),point=new Vector3();
 let top=1,bottom=1,vertices=0;
 for(let i=0;i<=1.25*60;i++){
  const time=i/60;
  plan.sample(time,...actors);
  const {x,y,z,yaw,lift,distance}=combatCamera(time,plan,aspect);
  cam.position.set(x+distance*Math.sin(yaw),y+distance*lift,z+distance*Math.cos(yaw));
  cam.lookAt(x,y,z);cam.updateMatrixWorld();
  for(const f of actors){
   f.root.updateMatrixWorld(true);
   f.joints.hammer.traverse(obj=>{
    if(!obj.isMesh)return;
    const positions=obj.geometry.attributes.position;
    for(let k=0;k<positions.count;k++){
     point.fromBufferAttribute(positions,k).applyMatrix4(obj.matrixWorld).project(cam);
     top=Math.min(top,(1-point.y)/2);
     vertices++;
    }
   });
   for(const foot of [f.joints.leftFoot,f.joints.rightFoot])for(const toe of [-.061,.136]){
    point.set(0,-.054,toe).applyMatrix4(foot.matrixWorld).project(cam);
    bottom=Math.min(bottom,(1+point.y)/2);
   }
  }
 }
 t.diagnostic(JSON.stringify({minHammerTop_px:top*720,minSoleBottom_px:bottom*720}));
 assert.ok(vertices>0&&top>.035&&bottom>.04);
});
