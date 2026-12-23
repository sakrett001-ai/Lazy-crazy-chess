// Reduced one-dimensional shove. Two fighters lock shields inelastically,
// take a driving step and brake when the defender regains a foothold.
// The forces are gameplay parameters, in SI, not motion capture.
import {METRES} from './flight.mjs';
export function shove({attacker=128,defender=119,entry=2.18,grip=.79,brace=.48,duration=.66}={}){
 const m=attacker+defender,v0=entry*attacker/m;
 const push=9.81*(attacker*grip-defender*brace)/m;
 const cut=.38*duration;
 const brake=(v0+cut*push)/(duration-cut);
 const at=t=>{
  t=Math.min(duration,Math.max(0,t));
  const dt=Math.max(0,t-cut);
  const speed=v0+push*t-(push+brake)*dt;
  const metres=v0*t+.5*(push*t*t-(push+brake)*dt*dt);
  return {speed,metres,cells:metres/METRES};
 };
 return {duration,at,attacker,defender,entry,v0,push,brake,travel:at(duration).cells};
}
export const drive=shove();
export function counter(){
 // Both elbows belong to the same bare arm. Right forearm folded upward
 // on the first hit, rising from a low guard on the second.
 return [
  {side:-1,kind:'ram',style:'ram',period:.95,brawl:true},
  {side:-1,kind:'elbow',style:'elbow',period:.76,brawl:true},
  {side:-1,kind:'elbow',style:'elbow',period:.63,brawl:true,rising:true},
  {side:-1,kind:'drive',style:'drive',period:.78,brawl:true,duration:drive.duration},
  {side:1,kind:'ram',style:'ram',period:drive.duration+.72,riposte:true},
  {side:1,kind:'finish',style:'hammer',period:.90}
 ];
}
// The charge is asymmetric. The defender initially holds ground, then
// staggers under each hit. Keep gaps small between strikes to stay inside
// the arc of the defender's hammer. Pressed shields travel together.
export function insideSteps(path,side,e){
 const a=side===1,at=e.at;
 const put=(t,x1,x2,z1,z2,press=false)=>path.push({t:at+t,x:a?x1:x2,z:a?z1:z2,press});
 if(e.kind==='ram'&&e.brawl){
  put(-.55,-.61,.762,-.04,.02);
  put(-.33,-.50,.616,-.03,.015);
  put(-.018,-.38,.231,-.02,.018);
  put(.104,-.44,.17,-.02,.018);
  put(.315,-.61,.13,-.02,.04);
 }else if(e.kind==='elbow'){
  if(!e.rising){
   put(-.245,-.57,.08,-.02,.065);
   put(-.012,-.49,.037,-.014,.076);
   put(.105,-.523,.017,-.014,.08);
   put(.27,-.605,.015,-.012,.104);
  }else{
   put(-.195,-.59,-.011,.024,.125);
   put(-.012,-.576,-.03,.021,.106);
   put(.105,-.622,-.064,.018,.101);
   put(.335,-.821,.051,-.031,.03);
  }
 }else if(e.kind==='drive'){
  put(-.247,-.82,.235,-.054,.036);
  put(0,-.737,.185,-.051,.031);
  put(e.duration,-.737-drive.travel,.185-drive.travel,-.051,.031,true);
 }else if(e.riposte){
  put(-.45,-1.20,-.23,-.064,.022);
  put(-.22,-.96,-.20,-.091,.076);
  put(-.018,-.77,-.16,-.026,.024);
  put(.103,-.685,-.075,-.026,.024);
  put(.288,-.515,.32,-.021,.031);
 }else return false;
 return true;
}
