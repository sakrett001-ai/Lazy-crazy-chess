// Reconstruct the four comparison shots with the same rig and legal move as the UI.
import {writeFileSync} from 'node:fs';
import {Game,demo} from '../src/rules.mjs';
import {createFighter} from '../src/cast.mjs';
import {duelPlan} from '../src/action.mjs';
import {flight} from '../src/flight.mjs';

const fmt=(n,k=3)=>n===null?null:+n.toFixed(k);
const ms=t=>t===null?null:fmt(1000*t);
const s=demo('breach'),g=new Game(s.fen),m=g.play(s.from,s.to);
const distance=Math.max(Math.abs(m.from[1]-m.to[1]),Math.abs(m.from.charCodeAt(0)-m.to.charCodeAt(0)));
const trials=[];
for(const [level,percent] of [['light',100],['medium',100],['heavy',120],['heavy',100]]){
 const p=duelPlan(m.piece,m.victim.type,distance,1,level,1,Array(5).fill(percent/100));
 p.sample(0,createFighter(m.piece,m.color),createFighter(m.victim.type,m.victim.color));
 const w=p.weapons,{at,impact,load}=w.monitored,flightBody=w.trajectory;
 const result=load.sample(2);
 const row={level,percent,impulse_Ns:impact.impulse,impactAt_ms:ms(at),slipAt_ms:ms(load.firstSlipTime),
  peak_mm:fmt(load.peakSlip*1000),recovery_ms:ms(load.recoveryTime),release_ms:ms(load.releaseTime),
  finalState:result.state,residual_mm:w.loss?null:fmt(1000*result.slip),
  trace:[0,.04,.08,.10,.115,.125,.127,.15,.2,.5].map(t=>{
   const r=load.sample(t);
   return {ms:ms(t),state:r.state,mm:fmt(1000*r.slip),normal_N:r.forces.map(n=>fmt(n,2)),palm_N:fmt(r.palmForce,2),curl:r.curls.map(c=>fmt(c))};
  })};
 if(flightBody){
  const target=flightBody.hits[0],fine=flight({...w.launch,dt:flightBody.dt/2});
  const loss=load.sample(load.releaseTime);
  row.flight={axial_m_s:fmt(loss.velocity),spin_rad_s:fmt(loss.omega),step_s:flightBody.dt,
   firstContact_ms:ms(target.time),halfStepChange_ms:ms(Math.abs(fine.hits[0].time-target.time)),
   boardImpulse_Ns:fmt(target.impulse),rest_ms:flightBody.settled?ms(flightBody.samples.at(-1).t):null};
 }
 trials.push(row);
}
const report={synthetic:true,move:m.from+'x'+m.to,before:s.fen,after:g.fen,
 fingers:['thumb','index','middle','ring','little'],
 timing:'impactAt is from the scene start. Grip times are from impact. Flight times are from release.',trials};
writeFileSync(new URL('../review/grip-report.json',import.meta.url),JSON.stringify(report,null,2)+'\n');
