// Contact loads are from the offline Physika sweep. In the browser the same
// fixed-step grip is sampled irrespective of presentation frame rate.
import {Vector3,Quaternion} from 'three';
import impacts from './impact.json' with {type:'json'};
import {simulateGrip} from './grip.mjs';
import {flight,METRES} from './flight.mjs';
import {setFingers} from './cast.mjs';

const V=(...a)=>new Vector3(...a),Q=()=>new Quaternion();
const tight=[1,1,1,1,1],cache=new Map();
const levelOf=(e,both,setting)=>{
 if(both&&e.side===-1&&e.kind==='shield')return setting;
 return e.kind==='shield'||e.kind==='finish'?'medium':'light';
};
export function hammerLoad(level,squeeze=1,fingerStrength=[1,1,1,1,1]){
 const key=level+'/'+squeeze+'/'+fingerStrength.join(',');
 if(!['light','medium','heavy'].includes(level))throw Error('Unknown collision setting');
 if(!cache.has(key)){
  if(cache.size>16)cache.clear();
  cache.set(key,simulateGrip({impulse:impacts[level].impulse,squeeze,fingerStrength}));
 }
 return cache.get(key);
}
export function resetHammer(f){
 if(!f.joints.hammer)return;
 const {hammer,weapon,weaponTip}=f.joints;
 if(hammer.parent!==weapon)weapon.add(hammer);
 hammer.position.set(0,0,0);hammer.quaternion.identity();
 weaponTip.position.set(0,.395*f.scale,0);
 setFingers(f,tight);setFingers(f,tight,'guard');
}
function affected(events,side,t){
 return events.findLast(b=>b.side===side&&t>=b.at-1e-9);
}
export function hammerSequence(a,b,beats,setting='heavy',squeeze=1,strength){
 const hits=[];
 for(const e of beats){
  if(e.style!=='hammer'||!['shield','body','parry','finish'].includes(e.kind))continue;
  const level=levelOf(e,a==='r'&&b==='r',setting),s=e.side===-1&&a==='r'&&b==='r'?squeeze:1;
  const measured=e.side===-1&&a==='r'&&b==='r'&&e.kind==='shield';
  const load=hammerLoad(level,s,measured?strength:undefined);
  if(measured)e.power=.70*(impacts[level].impulse/impacts.heavy.impulse)**.65;
  const prev=hits.findLast(h=>h.side===e.side);
  const offset=prev?prev.offset+prev.load.sample(e.at-prev.at).slip:0;
  hits.push({at:e.at,side:e.side,load,level,offset,impact:impacts[level],event:e});
 }
 const monitored=hits.find(e=>e.side===-1&&a==='r'&&b==='r'&&e.event.kind==='shield');
 const loss=hits.find(h=>h.load.releaseTime!==null);
 const release=loss?loss.at+loss.load.releaseTime:null;
 let trajectory=null,launch=null;
 function grip(t,f,side,beats){
  if(!f.joints.hammer)return;
  resetHammer(f);
  const current=affected(hits,side,t);
  const reaction=beats.findLast(e=>t>=e.at&&((e.side!==side&&e.kind==='shield')||(e.side===side&&e.style==='ram')));
  if(reaction){
   const delay=t-reaction.at;
   const effort=reaction.power*Math.exp(-delay*7)*Math.sin(delay*23)**2;
   setFingers(f,[.04,.045,.032,.06,.10].map(x=>1-x*effort),'guard');
  }
  if(!current)return;
  const sample=current.load.sample(Math.max(0,t-current.at));
  const {hammer,weaponTip}=f.joints;
  hammer.position.y=(current.offset+sample.slip)/METRES;
  hammer.rotation.y=sample.twist;
  weaponTip.position.y+=hammer.position.y;
  setFingers(f,sample.curls);
 }
 function launchFrom(A,B,other,events){
  if(!loss)return;
  const f=loss.side===1?A:B;
  const hammer=f.joints.hammer,velocity=loss.load.sample(loss.load.releaseTime);
  const normal=V(0,0,1).applyQuaternion(other.joints.shield.getWorldQuaternion(Q()));
  launch={position:hammer.getWorldPosition(V()),rotation:hammer.getWorldQuaternion(Q()),normal,
   impulse:loss.impact.impulse,axisSpeed:velocity.velocity,spin:velocity.omega,scale:f.scale};
  trajectory=flight(launch);
  for(let i=events.length-1;i>=0;i--)if(events[i].generated)events.splice(i,1);
  events.push({kind:'loose',at:release,...launch.position,power:.82,side:loss.side,generated:true});
  for(const hit of trajectory.hits)events.push({kind:'clang',at:release+hit.time,x:hit.x,y:hit.y,z:hit.z,
    side:loss.side,power:Math.min(1.12,hit.speed/5),generated:true});
  events.sort((a,b)=>a.at-b.at);
 }
 function free(t,A,B){
  if(!trajectory||t<release-1e-9)return;
  const f=loss.side===1?A:B,hammer=f.joints.hammer;
  // Remove it from the hand. Convert the world body to the current rig's
  // local frame every time, even if the owner is falling or the clip seeks.
  const {position,rotation}=trajectory.sample(t-release);
  f.root.add(hammer);hammer.position.copy(f.root.worldToLocal(position));
  hammer.quaternion.copy(f.root.getWorldQuaternion(Q()).invert().multiply(rotation));
 }
 function reading(t){
  if(!monitored)return null;
  const {load,impact,at,level}=monitored;
  const r=load.sample(Math.max(0,t-at));
  return {...r,level,at,impulse:impact.impulse,speed:impact.speed,squeeze:load.parameters.squeeze,
   release,airborne:release!==null&&t>=release&&t<release+(trajectory?.hits[0]?.time??Infinity)};
 }
 return {grip,monitored,launchFrom,loss,release,free,reading,hits,
  get trajectory(){return trajectory},get launch(){return launch}};
}
// Projection of a cuboid onto the struck plane. The centre of the head
// remains outside the shield. The wrist can move back along the slipping shaft.
export function hammerExtent(f,n){
 const d=n.clone().applyQuaternion(f.joints.hammer.getWorldQuaternion(Q()).invert());
 const x=Math.abs(d.x),y=Math.abs(d.y),z=Math.abs(d.z);
 return f.scale*Math.max(.069*x+.0785*y+.142*z,.074*x+.0215*y+.0185*z,.070*x+.037*y+.037*z);
}
