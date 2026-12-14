import test from 'node:test';
import assert from 'node:assert/strict';
import {pace,turnSteps,WALK} from '../src/choreography.mjs';

// The planted positions of each foot over a turn on the spot.
function plants(y0,y1,rest){
 const seq={L:[],R:[]};
 for(let i=0;i<=800;i++){const s=turnSteps(y0,y1,i/800,rest),c=Math.cos(s.yaw),n=Math.sin(s.yaw);
  for(const f of ['L','R']){const o=s.feet[f].offset,x=rest[f][0]+o[0],z=rest[f][2]+o[2];
   if(o[1]>1e-4)continue;const p=[x*c+z*n,-x*n+z*c,s.yaw+s.feet[f].yaw],last=seq[f].at(-1);
   if(!last||Math.hypot(last[0]-p[0],last[1]-p[1])>.002)seq[f].push(p);}}
 return seq;
}

test('разворот на месте: обе стопы шагают поровну, не больше 90° за шаг', ()=>{
 const rest={L:[.12,0,0],R:[-.12,0,0]};
 for(const turn of [Math.PI,-Math.PI/2,.3,2.5]){
  const seq=plants(0,turn,rest),steps=f=>seq[f].slice(1).map((p,i)=>p[2]-seq[f][i][2]);
  assert.equal(steps('L').length,steps('R').length,`шагов поровну, поворот ${turn}`);
  for(const f of ['L','R']){
   assert.ok(Math.abs(steps(f).reduce((a,b)=>a+b,0)-turn)<1e-6,`стопа ${f} повернулась на весь угол`);
   for(const d of steps(f))assert.ok(Math.abs(d)<=Math.PI/2+1e-9&&Math.abs(d-steps(f)[0])<1e-6,`стопа ${f}: шаги ровные и не больше 90°`);}
 }
});

test('разворот на месте: стопа стоит, пока не шагает', ()=>{
 const rest={L:[.12,0,0],R:[-.12,0,0]};
 // Between its steps each foot stands at least a fifth of the turn.
 for(const turn of [Math.PI,1]){let up=0,runs={L:[],R:[]},run={L:0,R:0};
  for(let i=0;i<=1000;i++){const s=turnSteps(0,turn,i/1000,rest);
   for(const f of ['L','R']){if(s.feet[f].offset[1]>1e-4){if(run[f])runs[f].push(run[f]);run[f]=0;up++;}else run[f]++;}}
  for(const f of ['L','R'])for(const r of runs[f].slice(1))assert.ok(r/1000>=.2,`стопа ${f} стоит между шагами`);
  assert.ok(up>0);}
});

test('ход: разгон и торможение плавные, скорость не выше шага', ()=>{
 for(const D of [2.6,5.2,18.2,.4]){const {T}=pace(D,0);let prev=pace(D,0),max=0;
  assert.equal(pace(D,T).s,D);assert.equal(pace(D,0).s,0);
  for(let i=1;i<=2000;i++){const t=T*i/2000,m=pace(D,t);
   assert.ok(m.s>=prev.s-1e-9,'не пятится');max=Math.max(max,m.speed);
   // Speed is the derivative of the path; acceleration starts and ends at 0.
   assert.ok(Math.abs((m.s-prev.s)/(T/2000)-(m.speed+prev.speed)/2)<.02,'скорость — производная пути');prev=m;}
  assert.ok(max<=WALK+1e-9,`не быстрее ${WALK} м/с`);
  assert.ok(Math.abs(pace(D,1e-6).accel)<1e-3&&Math.abs(pace(D,T-1e-6).accel)<1e-3,'ускорение начинается и кончается нулём');}
});
