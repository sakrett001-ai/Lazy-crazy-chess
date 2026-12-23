// Articulated rook controls. The authored wrist pivot is the grip centre.
// Distal hand +Z points to the knuckles. The boot faces +Z too. All reported
// angles are geometric proxies; do not interpret them as clinical goniometry.
import {Vector3,Quaternion} from 'three';
const rad=Math.PI/180, deg=1/rad;
const V=(...p)=>new Vector3(...p), Q=()=>new Quaternion();
const axis=(j)=>j.position.clone().normalize();
const direction=(j)=>axis(j).applyQuaternion(j.quaternion.clone().invert());
const clamp=n=>Math.min(1,Math.max(0,n));
const ramp=(x,lo,hi)=>{const t=clamp((x-lo)/(hi-lo));return t*t*(3-2*t)};
const grip=(j,s)=>s==='left'?j.guard:j.weapon;
function bend(mid,tip){
 return axis(mid).angleTo(axis(tip).applyQuaternion(mid.quaternion))*deg;
}
// Remove the neutral swing, then project the relative quaternion onto
// the long axis. Fade only near the singular half-turn of a reversed grip.
// This is sleeve roll relative to the authored local pose, not a measurement
// of radioulnar rotation from external anatomical landmarks.
export function forearmRoll(hand){
 const v=axis(hand);
 const q=hand.quaternion.clone().multiply(Q().setFromUnitVectors(v,V(0,0,1)));
 const dot=q.x*v.x+q.y*v.y+q.z*v.z;
 const twist=2*Math.atan2(dot*Math.sign(q.w),Math.abs(q.w))*deg;
 return Math.sign(twist)*softLimit(Math.abs(twist),56,76)*(1-ramp(Math.abs(twist),135,180));
}
export function readRig(f){
 const j=f.joints;
 function side(s){
  const hand=grip(j,s),foot=j[s+'Foot'],boot=direction(foot).negate();
  return {
   elbow:bend(j[s+'Fore'],hand),
   roll:forearmRoll(hand),
   wrist:direction(hand).angleTo(V(0,0,1))*deg,
   knee:bend(j[s+'Shin'],foot),
   ankle:Math.atan2(boot.z,boot.y)*deg,
   elevation:axis(j[s+'Fore']).applyQuaternion(j[s+'Arm'].quaternion).angleTo(V(0,-1,0))*deg
  };
 }
 return {left:side('left'),right:side('right')};
}

// Identity below onset. The slope goes continuously from 1 to 0.
// Increasing effort can approach the stop but never cross it.
export function softLimit(value,onset,stop){
 if(value<=onset)return value;
 const x=(value-onset)/(stop-onset);
 return onset+(stop-onset)*x/Math.sqrt(1+x*x);
}
export const elbowStop=140;
export const minSpan=(a,b)=>Math.sqrt(a*a+b*b+2*a*b*Math.cos(elbowStop*rad));

function limitElbow(mid,hand){
 const u=axis(mid),v=axis(hand).applyQuaternion(mid.quaternion);
 const angle=u.angleTo(v)*deg;
 if(angle<=131)return;
 const perpendicular=v.clone().addScaledVector(u,-u.dot(v));
 if(perpendicular.lengthSq()<1e-10)perpendicular.set(0,0,1).projectOnPlane(u);
 const b=softLimit(angle,131,elbowStop)*rad;
 const goal=u.multiplyScalar(Math.cos(b)).addScaledVector(perpendicular.normalize(),Math.sin(b));
 const keep=mid.quaternion.clone().multiply(hand.quaternion);
 mid.quaternion.premultiply(Q().setFromUnitVectors(v,goal));
 hand.quaternion.copy(mid.quaternion).invert().multiply(keep);
}

// Swing is a 2D vector in the palm plane. Short axis across the thumb,
// long axis in flexion. Preserve independent axial roll and finger curls.
function centreGrip(hand,weight){
 if(weight<=0)return;
 const v=direction(hand),z=V(0,0,1),ang=v.angleTo(z);
 if(ang<.00001)return;
 const azimuth=Math.atan2(v.y,v.x);
 const along=Math.cos(azimuth),across=Math.sin(azimuth);
 const end=rad/Math.hypot(along/52,across/35);
 const target=softLimit(ang,end*.74,end);
 if(target>=ang)return;
 const move=Q().setFromUnitVectors(z,v);
 hand.quaternion.multiply(Q().slerp(move,weight*(1-target/ang)));
}

// Rotate the elbow about shoulder → grip while keeping the world pose of
// the handle unchanged. Two shortest swings avoid a large sleeve twist.
function swivel(upper,mid,hand,angle){
 if(!angle)return;
 const fore=mid.quaternion.clone(),held=fore.clone().multiply(hand.quaternion);
 const u=mid.position.clone(),v=hand.position.clone().applyQuaternion(fore);
 const axis=u.clone().add(v).normalize();
 const rot=Q().setFromAxisAngle(axis,angle);
 const a=Q().setFromUnitVectors(u.normalize(),u.clone().applyQuaternion(rot));
 const b=Q().setFromUnitVectors(v.normalize(),v.clone().applyQuaternion(rot));
 upper.quaternion.multiply(a);
 mid.quaternion.copy(a).invert().multiply(b).multiply(fore);
 hand.quaternion.copy(b.multiply(fore)).invert().multiply(held);
}

// A contact window is absolute, so a replay, slow motion and reverse
// scrubbing use the very same set of priorities as normal playback.
export function settleArms(f,t=0,side=0,beats=[],loss=null){
 if(f.type!=='r')return;
 const j=f.joints;
 let tool=0,plate=0,press=0,turn=0;
 for(const e of beats){
  const d=t-e.at,own=e.side===side;
  if(d<-.52||d>1.35)continue;
  if(e.kind==='drive'){
   press=ramp(d,-.42,-.19)*(1-ramp(d,e.duration+.165,e.duration+.4));
   plate=Math.max(plate,press);
  }else if(own&&e.style==='ram'){
   plate=Math.max(plate,ramp(d,-.121,-.006)*(1-ramp(d,.101,.195)));
  }else if(!own&&e.kind==='shield'){
   plate=Math.max(plate,ramp(d,-.15,-.025)*(1-ramp(d,.148,.31)));
  }
  if((own&&e.style==='hammer')||e.kind==='parry'){
   const release=loss?.event===e?loss.load.releaseTime:.1;
   // Body blows have no shaft withdrawal. Let the palm recover as
   // soon as the 100 ms contact hold ends.
   const finish=e.kind==='body'?ramp(d,.101,.150):ramp(d,release+.036,release+.096);
   tool=Math.max(tool,ramp(d,-.13,-.005)*(1-finish));
   if(own&&e.kind==='shield'){
    turn=Math.max(turn,ramp(d,-.227,.01)*(1-ramp(d,release+.011,release+.151)));
   }
  }
 }
 limitElbow(j.leftFore,j.guard);
 limitElbow(j.rightFore,j.weapon);
 swivel(j.rightArm,j.rightFore,j.weapon,turn*109*rad);
 centreGrip(j.guard,1-plate);
 centreGrip(j.weapon,1-tool);
 for(const s of ['left','right']){
  const roll=j[s+'Roll'],h=grip(j,s);
  if(roll)roll.quaternion.setFromAxisAngle(axis(h),rad*forearmRoll(h));
 }
}
