// Horizontal inverted-pendulum diagnostic, adapted from Hof, Gazendam &
// Sinke (2005), doi:10.1016/j.jbiomech.2004.03.025. We approximate the
// effective length with the current COM height above the level board.
// This instantaneous construction omits angular momentum and shield loads.
import {Vector3} from 'three';
import {METRES} from './flight.mjs';
import {balance,bodyCenter,stability} from './balance.mjs';

export function extrapolate(center,velocity,hull){
 const horizontal=new Vector3(velocity.x,0,velocity.z);
 const horizon=Math.sqrt(Math.max(0,center.y)*METRES/9.81);
 const point=new Vector3(center.x,0,center.z).addScaledVector(horizontal,horizon);
 const {margin,nearest}=stability(point,hull);
 return {point,velocity:horizontal,speed:horizontal.length()*METRES,margin,nearest};
}

// Average the actual COM velocity over a fixed 100 ms interval in model
// time. Playback speed and the sequence of previous requests are irrelevant.
// Only probe frames skip the expensive full-body floor pass: its displacement
// is vertical and does not affect the XZ difference.
export function inspectMotion(plan,t,A,B){
 const actors=[A,B];
 const rooks=actors.map(f=>f.type==='r');
 if(!rooks.some(Boolean))return [null,null];
 const time=Math.max(0,Math.min(t,plan.duration));
 const lo=Math.max(0,time-.05),hi=Math.min(plan.duration,time+.05);
 function centers(at){
  plan.sample(at,A,B,true);
  return actors.map((f,i)=>rooks[i]?bodyCenter(f):null);
 }
 // Sampling across a release reparents the hammer. Keep the original
 // ordering if the restored hand is once again its owner.
 const order=actors.map(f=>{
  const hammer=f.joints.hammer;
  if(!hammer||hammer.parent!==f.joints.weapon)return null;
  return {hammer,hand:hammer.parent,index:hammer.parent.children.indexOf(hammer)};
 });
 const velocity=[];
 try{
  const start=centers(lo),end=centers(hi);
  for(let i=0;i<2;i++){
   if(!rooks[i])continue;
   const delta=end[i].center.clone().sub(start[i].center);
   if(start[i].armed&&!end[i].armed){
    // COM changes discontinuously when the body's mass set changes.
    // Measure the jump at the release pose itself, where the free hammer
    // is still at its launch point, and remove only that jump. Real motion
    // of the slipping shaft before release remains in the velocity.
    plan.sample(plan.weapons.release,A,B,true);
    const f=actors[i];
    delta.add(bodyCenter(f,true).center).sub(bodyCenter(f,false).center);
   }
   velocity[i]=delta.multiplyScalar(1/(hi-lo));
  }
 }finally{
  plan.sample(time,A,B);
  for(const slot of order){
   if(!slot||slot.hammer.parent!==slot.hand)continue;
   const children=slot.hand.children;
   const current=children.indexOf(slot.hammer);
   if(current!==slot.index)children.splice(slot.index,0,children.splice(current,1)[0]);
  }
 }
 return actors.map((f,i)=>{
  if(!rooks[i])return null;
  const {center,hull}=balance(f);
  return extrapolate(center,velocity[i],hull);
 });
}
