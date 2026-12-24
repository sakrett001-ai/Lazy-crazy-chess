import {catchPlan} from './recovery.mjs';
import {extrapolate} from './dynamic.mjs';
import {planSteps,plantLegs,transferProgress} from './footwork.mjs';
import {articulate,watch,prepareGaze} from './axial.mjs';
import {balance} from './balance.mjs';
import {settleArms,minSpan} from './biomechanics.mjs';
import {settleAnkles} from './ankle.mjs';
import {METRES} from './flight.mjs';
import {counter,drive,insideSteps} from "./brawl.mjs";
import {hammerLoad,hammerSequence,resetHammer,hammerExtent} from './weapon.mjs';
// All distances are board squares. The choreography has no reference to game state.
import {Vector3,Quaternion,Euler} from 'three';
import {shieldReaction,setFingers} from './cast.mjs';

const pi=Math.PI, tau=pi*2, {sin,cos,sqrt,hypot}=Math;
const limit=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
const mix=(a,b,t)=>a+(b-a)*t;
function ease(t,a=0,b=1){const u=limit((t-a)/(b-a));return u*u*u*(10+u*(6*u-15));}
const pulse=(t,a,b,c)=>ease(t,a,b)*(1-ease(t,b,c));
const V=(x=0,y=0,z=0)=>new Vector3(x,y,z);
function qrot(x,y=0,z=0){return new Quaternion().setFromEuler(new Euler(x,y,z,'YXZ'));}
function set(j,x=0,y=0,z=0){j?.rotation.set(x,y,z,'YXZ');}
const size={p:.86,b:1.01,r:1.08,n:.72,k:1.06,q:.99};
const armed=k=>'prk'.includes(k);
const key=f=>f.type||f.root.userData.type;
const scale=f=>f.scale||size[key(f)];
const length={p:.716,n:.860,b:.62,r:.395,k:.56,q:.36};
const combat={p:'spear',n:'lance',b:'rapier',r:'hammer',k:'sword',q:'dagger'};
const rig=new WeakMap();
function bind(f){
 if(!rig.has(f)){
  const root=f.root,j=f.joints;
  const horse=key(f)==='n';
  const legs=horse?['horseFL','horseFR','horseBL','horseBR'].map(n=>[j[n],j[n+'Knee'],j[n+'Hoof']]):
    [[j.leftLeg,j.leftShin,j.leftFoot],[j.rightLeg,j.rightShin,j.rightFoot]];
  const under=root.children.filter(x=>[j.torso,j.leftLeg,j.rightLeg,j.horse,...legs.map(l=>l[0])].includes(x));
  const rest=under.map(o=>[o,o.position.y]);
  const feet=legs.map(([leg,knee,foot])=>{
   if(!leg||!knee||!foot)return null;
   return {leg,knee,foot,a:knee.position.length(),b:foot.position.length(),x:leg.position.x,y:leg.position.y,
      base:leg.position.clone().add(knee.position).add(foot.position)};
  });
  rig.set(f,{rest,feet});
 }
 return rig.get(f);
}
export function stride(f,action='walk'){
 const k=typeof f==='string'?f:key(f);
 if(k==='r')return size.r*(action==='run'?1.012:.754);
 return k==='n'?(action==='run'?.894:.736):(action==='run'?.938:.655)*(size[k]||1);
}

// Two-link solve with a forward knee. The supporting sole is level throughout its plant.
function feet(f,phase,action,amp,crouch,marks,direction=0,collapse=0){
 const j=f.joints,S=scale(f),{rest,feet}=bind(f),run=action==='run';
 const horse=key(f)==='n';
 const step=stride(f,action);
 const target=[];
 let lift=horse?-.004:-crouch*S;
 for(let i=0;i<feet.length;i++){
  const b=feet[i];if(!b)continue;
  // On a trot the near foreleg and far hind leg share a support phase.
  const beat=i<2?i:3-i,side=i%2?-1:1;
  const u=((phase+.5*beat+.25)%1+1)%1;
  const arc=u<.5?0:sin(tau*(u-.5))**2;
  // Quicker lift on the longer rook stride supplies toe clearance early,
  // while the height and its first derivative still vanish at heel strike.
  const flight=key(f)==='r'?1-(1-arc)**3:arc;
  const along=step*(.25-u+ease(u,.5,1));
  const off=marks?.[beat]||[sin(direction)*along*amp,(run?.109:.073)*flight*amp*S,cos(direction)*along*amp];
  if(key(f)==='r'){
   b.leg.position.x=b.x;b.leg.position.z=b.base.z;
   // Give ordinary strides separate tracks. Do not widen a lateral crossing.
   off[0]+=side*.035*S*amp*cos(direction)**2;
  }
  const t=V(b.base.x+off[0],b.base.y+off[1],b.base.z+off[2]);
  const max=b.a+b.b-.0001;
  const reach= Math.max(.01,max*max-(t.x-b.x)**2-(t.z-b.leg.position.z)**2);
  lift=Math.min(lift,sqrt(reach)+t.y-b.y);
  target.push({b,t,side,bend:i>=2?-1:1});
 }
 for(const [o,y] of rest)o.position.y=y+lift;
 for(const {b,t,side,bend} of target){
  const axis=t.clone().sub(b.leg.position),d=limit(axis.length(),.001,b.a+b.b-.00001);
  axis.normalize();
  const seg=(d*d+b.a*b.a-b.b*b.b)/(2*d),pole=V(.11*side,0,bend);
  pole.addScaledVector(axis,-pole.dot(axis)).normalize();
  const upper=axis.clone().multiplyScalar(seg).addScaledVector(pole,sqrt(Math.max(0,b.a*b.a-seg*seg)));
  const lower=axis.multiplyScalar(d).sub(upper);
  b.leg.quaternion.setFromUnitVectors(b.knee.position.clone().normalize(),upper.normalize());
  const q=new Quaternion().setFromUnitVectors(b.foot.position.clone().normalize(),lower.normalize());
  b.knee.quaternion.copy(b.leg.quaternion).invert().multiply(q);
  b.foot.quaternion.copy(q).invert();
 }
 if(key(f)==='r')settleAnkles(f,target,collapse);
}

// Absolute joint targets make both scrubbing and repeated previews deterministic.
// Relative to the fighter's own forward axis. The shield leads during
// approach and recovery. Hand the chest back to the strike solver before
// a swing, a block or close contact. Seeking never depends on the last pose.
function guardLead(t,beats,side){
 let ready=1;
 for(const e of beats){
  const d=t-e.at;
  if(d<-.54)break;
  if(e.brawl)return ready*(1-ease(d,-.54,-.31));
  const attack=e.side===side;
  const leave=attack?ease(d,-.51,-.23):ease(d,-.30,-.075);
  if(e.kind==='finish')return ready*(1-leave);
  const reset=ease(d,.148,.455);
  ready*=1-leave*(1-reset);
 }
 return ready;
}
function upper(f,o){
 const j=f.joints,k=key(f),{load=0,hit=0,swing=0,brace=0,recoil=0,duck=0,stun=0,collapse=0,
   gait=0,run=false,guard=0,open=0,turn=0,phase=0,attack=combat[k],shot=false,breath=0,glance=0,tilt=0}=o;
 const horse=k==='n',heavy=k==='r'||k==='k',cross=k==='q'&&((!guard&&!collapse)||shot);
 // Reset the HD attacker's small upper-body reach adjustment on every pose.
 if(k==='r'){j.torso.position.x=0;j.torso.position.z=0;}
 const ram=attack==='ram',cut=k==='r'||['hammer','sword','cut'].includes(attack);
 const moving=sin(phase*tau)*gait,sw=moving*(run?.34:.21),live=1-collapse;
 const pitch=((o.exert||0)+.038+breath*.012+(run?.20:.04)*gait+.105*guard+.20*hit-.49*recoil+.43*duck+.16*stun+.1*load)*live;
 const lead=o.lead||0;
 const natural=(.16*moving-.16*guard-.53*load+(ram?-.37:.56)*hit-.25*brace+.24*duck+turn)*live;
 // A small amount of the stride still travels through the shoulder line.
 const twist=mix(natural,-.475+.23*(natural+.16),lead)+(o.guardAngle||0);
 set(j.torso,pitch,twist,(.058*moving-.12*duck+.12*recoil+.10*swing)*live);
 // Cancel the chest twist so that the victim stays in view during a parry.
 j.head.quaternion.copy(j.torso.quaternion).invert().multiply(qrot(tilt*live,glance*live,0));
 if(j.crossbow)j.crossbow.visible=cross;
 if(j.dagger)j.dagger.visible=!cross;
 const parry=armed(k)?0:brace,block=armed(k)?brace:0;
 let shoulder=-.07+.25*load-.22*guard-.75*hit+.24*recoil+sw;
 let fore=-.08-.47*guard-.55*load+.23*hit+.31*stun-.33*parry+sw*.42;
 let angle=heavy?.48:.27;
 if(k==='r')angle=.26+.09*moving+.47*guard;
 if(k==='p'||k==='n')angle=.24+.1*moving+.36*guard;
 if(cut){
  shoulder-=1.13*load;
  fore-=.86*load;
  angle-=1.00*load;
 }else angle-=.37*load;
 angle+=((cut?1.37:1.53)-(k==='r'?.71:angle))*hit+.33*swing;
 angle+=.66*parry;
 if(cross){
  shoulder=-.63-.4*guard+.23*recoil;
  fore=-.37-.29*guard+.2*recoil;
  angle=2.18-.60*guard-.21*recoil;
 }
 if(ram){
  // Pass the weapon arm behind the shield before a ram. A binary change
  // of pose here used to teleport the fist as the attack style changed.
  const w=o.ramBlend??1;
  shoulder=mix(shoulder,.28+.33*hit,w);fore=mix(fore,.05,w);angle=mix(angle,-.36,w);
 }
 if(horse){shoulder=-.25-.74*hit;fore=-.59+.16*hit;angle=1.12+.53*hit-.38*load;}
 shoulder+=.10*lead;
 // Keep the weapon below the eye line until the striking shoulder opens.
 fore+=.158*lead;
 angle+=.215*lead;
 const openArm=collapse*(horse?-.04:.77);
 set(j.rightArm,shoulder*live+(horse?0:.28)*collapse,(cross?.43:.05)*live,(cross?.12:-.21)-.45*load-.26*stun-openArm);
 set(j.rightFore,(fore-shoulder)*live+(horse?0:.56)*collapse);
 // Set weapon orientation in torso space (positive Z is forward).
 const weapon=j.weapon;
 if(weapon){
  const cant=k==='p'||k==='n'?pi/6:cross?pi/2:0;
  const worldPitch=mix(angle-pitch,horse?.16:-.024,collapse)-cant;
  const facing=.275*lead+(.04-.23*load+.03*hit)*live-.64*collapse;
  weapon.quaternion.copy(j.rightFore.quaternion).invert().multiply(j.rightArm.quaternion.clone().invert())
   .multiply(qrot(worldPitch,facing,-.12*parry-.14*load-.24*collapse));
 }
 let left=-.02-.27*guard+.69*hit-.4*load-sw;
 let elbow=-.08-.38*guard+.2*hit;
 if(armed(k)){left=-.12-.28*guard-.62*block-(ram?.87*hit:0)-sw*.52;elbow=-.20-.35*guard-.08*block;}
 if(cross||horse){left=-.64-.35*guard;elbow=-.53;}
 if(k==='b')left+=.39*hit;
 // Lift the bent arm from the shoulder. Counterturn the strapped shield
 // so its face still covers the sternum as the right side draws back.
 left-=.165*lead;
 elbow-=.18*lead;
 set(j.leftArm,(left+open*.69)*live+(horse?0:.13)*collapse,cross?-.28:-.07,open*.83*live+(cross?-.12:.18)+.19*load+.16*recoil+(horse?-.19:.57)*collapse+(armed(k)?.20*(1-guard):0));
 set(j.leftFore,(elbow-left+.75*open)*live+(horse?0:.56)*collapse);
 if(j.guard){
  if(cross&&live>.1){
   const elbow=world(j.leftFore),support=world(j.weapon,V(0,.012,.082).multiplyScalar(scale(f)));
   rotateTo(j.leftFore,world(j.guard).sub(elbow),support.sub(elbow),live);
  }
  const dir=armed(k)?-.20+.16*block+.38*open*live+(o.waiting?.230:.323)*lead:0;
  j.guard.quaternion.copy(j.leftFore.quaternion).invert().multiply(j.leftArm.quaternion.clone().invert())
   .multiply(qrot(-pitch-.05-.19*block,dir,.12-.3*collapse));
 }
}

export function pose(f,action='idle',phase=0,amount=1,direction=0){
 resetHammer(f);
 const a=action.toLowerCase(),weight=limit(amount),moving=a==='walk'||a==='run';
 const attack=a==='attack',guard=(attack||a==='guard'||a==='hit')?weight:0;
 const hit=attack?pulse(phase,.26,.51,.8)*weight:0,load=attack?pulse(phase,0,.26,.5)*weight:0;
 const fall=a==='fall'?ease(phase):0;
 upper(f,{phase,guard,load,hit,lead:key(f)==='r'&&a==='guard'?weight:0,brace:a==='guard'?.72*weight:0,gait:moving?weight:0,run:a==='run',
   recoil:a==='hit'?weight*sin(pi*limit(phase)):0,collapse:fall,breath:sin(phase*tau)*weight,
   shot:key(f)==='q',tilt:moving?0:.03*sin(phase*tau)*weight});
 feet(f,phase,a,moving?weight:0,.035*guard+.033*hit,null,direction,fall);
 if(key(f)==='r'){
  f.support=null;
  articulate(f,{phase,gait:moving?weight:0,run:a==='run',guard,load,hit,collapse:fall},phase,[],1);
 }
 settleArms(f);
 shieldReaction(f,[],1,0);
 return f;
}

// Beats describe an exchange, not damage rolls. The final blow always belongs
// to the legal mover. Repeating a move alternates which fighter opens.
function script(a,b,variant,distance){
 const exchanges=[],v=variant&1,small=b==='p',block=k=>armed(k)?'shield':'parry';
 const add=(side,kind,style,period=.85)=>exchanges.push({side,kind,style,period});
 const lead=(kind,style=combat[a],period)=>add(1,kind,style,period);
 const reply=(kind,style=combat[b],period)=>add(-1,kind,style,period);
 const close=distance<=1;
 switch(a){
 case 'r':
  if(small){
   if(v&&!close)lead('dodge','hammer');
   reply('shield');
   lead('finish','ram',.80);break;
  }
  if(v)lead(block(b),'hammer');else lead('dodge','hammer');
  reply(v?'shield':'body',combat[b],.83);
  if(!close)lead('feint','hammer',.74);
  reply('shield',b==='r'?'ram':combat[b],.75);
  lead('ram','ram',.78);
  lead('finish','hammer',.94);break;
 case 'b':
  if(v)lead('parry','cut');else lead(block(b));
  if(!small){
   reply(v?'parry':'dodge');
   if(!close)lead('body','cut',.72);
   if(b==='r')reply('ram','ram',.92);else reply('body',combat[b],.81);
  }
  lead('feint','rapier',1.02);
  reply('dodge',combat[b],.69);
  lead('finish','rapier',.78);break;
 case 'n':
  if(v||small)reply(v?'dodge':'parry');
  lead(block(b),'lance',.85);
  if(!small){reply('body');lead('dodge','lance');reply('parry');}
  lead('finish','lance',1.15);break;
 case 'q':
  // Ranged attacks clear the defender's guard. Only a second shot or the
  // stiletto can resolve a full exchange.
  if(!close)lead(armed(b)?'shield':'dodge','bolt',1.05);
  else lead('feint','dagger');
  reply('dodge');
  if(!small){lead('body','dagger');reply('parry',combat[b],.7);}
  if(v&&!small)lead('feint','dagger',.65);
  lead('finish',!close&&v?'bolt':'dagger',v&&!close?1.15:.92);break;
 case 'k':
  reply('shield');
  lead('ram','ram',.81);
  if(!small){lead(block(b),'sword');reply(v?'shield':'body');if(!close)lead('feint','sword');}
  lead('finish','sword',1.03);break;
 default:
  lead(block(b),'spear');
  reply(v?'dodge':'shield');
  if(!small){lead('feint','spear',.73);reply('shield');lead('ram','ram',.8);}
  lead('finish','spear',.89);
 }
 return exchanges;
}
function gap(b,s){
 const k=s===1?b.a:b.b,L=size[k];
 if(b.style==='bolt')return 2.28;
 const opponent=s===1?b.b:b.a;
 if(b.kind==='parry')return (length[k]+.282)*L+(.52*length[opponent]+.24)*size[opponent]-.02;
 if(opponent==='n'&&b.style==='ram')return .50*L+.272;
 const front=b.style==='ram'?.485*L:(length[k]+(k==='n'?.22:.30))*L;
 return front+({shield:.39,parry:.54,dodge:.21,feint:.28}[b.kind]||.082)*size[s===1?b.b:b.a];
}
function track(points,t){
 let i=1;
 while(i<points.length-1&&points[i].t<t)i++;
 const a=points[i-1],b=points[i];
 // Drive the pelvis through the last stride. The generic quintic used to
 // bleed almost all the forward speed before the leading boot arrived.
 const u=a.strides?transferProgress(limit((t-a.t)/(b.t-a.t)),1):b.press?drive.at(t-a.t).cells/drive.travel:ease(t,a.t,b.t);
 return [mix(a.x,b.x,u),mix(a.z,b.z,u)];
}
function stepTargets(path,t,direction,S,speed){
 // Phase-shifted swing windows; a planted foot has a *fixed world anchor*
 // while the hips continue through the step.
 const [x,z]=track(path,t),half=speed;
 const out=[];
 for(let i=0;i<2;i++){
  const side=i?-1:1;
  const u=(t/half+i)*.5,f=(u-Math.floor(u))*2;
  const mark=t+(0.46-f)*half;
  const [x0,z0]=track(path,mark),[x1,z1]=track(path,mark+2*half);
  const k=ease(f,1,2),arc=sin(pi*limit(f-1))**2;
  const sway=side*.024*S;
  const advance=direction*(mix(x0,x1,k)-x)+side*.059*S;
  const lateral=direction*(z-mix(z0,z1,k))+sway;
  out.push([lateral,Math.min(.095*S,.33*hypot(x1-x0,z1-z0))*arc,advance]);
 }
 return out;
}
function placement(side,k,a,b,beats,distance,variant){
 const raw=beats.map((e,i)=>{
  const sign=e.side,near=gap({a,b,...e},sign);
  const shift=(e.kind==='finish'&&e.style==='ram'?.14:.075)*sign;
  const x=-side*near*.5+shift;
  const dodge=e.kind==='dodge'&&side!==sign;
  const lunge=(k==='b'||k==='q')&&side===sign&&(e.kind==='body'||e.kind==='finish');
  const depth=dodge?.36:lunge?.19:e.kind==='parry'?.075:0;
  const z=((i+variant)%2?1:-1)*(depth+.040)*side;
  return {x,z,t:e.at};
 });
 const start=raw[0],first=Math.min(1.72,.82+.13*distance);
 const path=[{x:side===1?-first:Math.max(.69,start.x+.10),z:side*.07,t:0}];
 if(side>0&&beats.some(e=>e.brawl)){
  // Hands stay in their authored guard. Choose the starting foot so the
  // last step puts the shield side forward at every board distance.
  path[0].strides=distance<=3?2:distance<=5?3:4;
 }
 for(let i=0;i<raw.length;i++){
  const p=raw[i],e=beats[i],prior=raw[i-1];
  if(insideSteps(path,side,e)){
   if(e.riposte&&side===-1)path.at(-1).x=.16;
   continue;
  }
  if(prior){
   const own=e.side===side;
   const space=side===1?-.73:.73;
   const x=mix(prior.x,p.x,.44)*.47+space*.53+(own?-.084:-.055)*side;
   // Preserve the 100 ms shield contact, then distribute the defender's
   // long retreat over the recovery instead of sprinting through two keys.
   const retreat=beats[i-1].riposte&&side===-1;
   // The striker steps off the line after the block. The defender
   // follows with a smaller change of line, keeping the next contact.
   const flank=i===1&&beats.some(b=>b.brawl);
   const z=flank?(side===1?-.14:-.02):mix(prior.z,p.z,.32);
   path.push({x:retreat?.58:x,z,t:retreat?prior.t+.53:mix(prior.t,p.t,.44)});
  }
  path.push({...p,t:p.t-.018});
  path.push({...p,t:p.t+.089});
 }
 // After the counter, settle over the planted lead instead of walking
 // into the falling defender.
 if(side>0&&beats.some(e=>e.brawl))return path;
 const end=raw.at(-1),knock=beats.at(-1).style==='ram'?.62:.37;
 path.push({x:end.x+(side===1?.065:knock),z:end.z+side*.07,t:end.t+.52});
 path.push({x:end.x+(side===1?.158:knock+.06),z:end.z+side*.105,t:end.t+1.18});
 return path;
}

// The palm, guard, weapon and target all use the same joint transforms as
// the renderer. No second animation or hidden collision mesh is necessary.
function world(j,offset=V()){return j.localToWorld(offset);}
function point(f,kind){
 const S=scale(f),j=f.joints,k=key(f);
 if(kind==='shield'&&armed(k))return world(j.guard,V(-.014*S,.012*S,.145*S));
 if(kind==='parry')return tip(f,k==='q'?'dagger':combat[k],.52);
 return world(j.torso,V(0,.214*S,.082*S));
}
function localTip(f,style){
 const S=scale(f);
 if(style==='ram')return V(-.014*S,.012*S,.145*S);
 if(style==='bolt')return V(0,.071*S,.420*S);
 const offset=style==='lance'||style==='spear'?pi/6:0;
 return V(0,cos(offset),sin(offset)).multiplyScalar(length[key(f)]*S);
}
const tip=(f,style,ratio=1)=>world(style==='ram'?f.joints.guard:f.joints.weapon,localTip(f,style).multiplyScalar(ratio));
function rotateTo(j,from,to,amount){
 const q=j.getWorldQuaternion(new Quaternion());
 const aim=new Quaternion().setFromUnitVectors(from.normalize(),to.normalize());
 const local=j.parent.getWorldQuaternion(new Quaternion()).invert().multiply(aim).multiply(q);
 j.quaternion.slerp(local,amount);
}
function reach(f,style,target,amount,ratio=1,clearance=0){
 const j=f.joints,ram=style==='ram';
 const upper=ram?j.leftArm:j.rightArm,fore=ram?j.leftFore:j.rightFore,hand=ram?j.guard:j.weapon;
 const a=world(upper),e=world(fore),h=world(hand);
 const d=target.clone().sub(a),r=d.length();
 if(r<.001||amount<=0)return;
 d.normalize();
 const u=e.distanceTo(a),v=h.distanceTo(e),w=localTip(f,style).length()*ratio;
 // Palm lies on the intersection of a shoulder reach sphere and a sphere
 // around the requested contact. Preserve elbow bend where reach permits.
 const arm=u+v-.001;
 // A ram is driven through the palm. Preserving a generic blade bend
 // here would strike with the shield edge instead of its boss.
 const palmPole=ram?target.clone().sub(a).sub(localTip(f,style).applyQuaternion(f.root.getWorldQuaternion(new Quaternion()))):h.clone().sub(a);
 const radius=limit(Math.max(Math.abs(r-w)+.001,ram?palmPole.length():arm*.85),ram&&f.type==='r'?minSpan(u,v)+.016:Math.abs(u-v)+.002,arm);
 const span=limit((r*r+radius*radius-w*w)/(2*r),-radius,radius);
 palmPole.addScaledVector(d,-palmPole.dot(d));
 if(palmPole.lengthSq()<1e-8)palmPole.set(0,-1,0);
 const handDir=d.multiplyScalar(span).addScaledVector(palmPole.normalize(),sqrt(Math.max(0,radius*radius-span*span)));
 const needed=handDir.clone().add(a);
 const ray=handDir.clone().normalize(),elbowPole=e.clone().sub(a);
 if(ram&&f.type==='r'){
  // If the boss is at close range, fold the elbow behind the plate.
  // Its authored position may be on the wrong side of the hand.
  const back=needed.clone().sub(target).normalize();
  const guide=V(.13,-.30,-.05).applyQuaternion(f.root.getWorldQuaternion(new Quaternion()));
  elbowPole.copy(back.add(guide));
 }
 elbowPole.addScaledVector(ray,-elbowPole.dot(ray));
 if(style==='hammer'&&f.type==='r'){
  // Near alignment, a nearly zero pole can reverse on adjacent samples.
  // Ease toward the low guard before normalizing it.
  const guide=V(.48,-.87,.08).applyQuaternion(f.root.getWorldQuaternion(new Quaternion()));
  guide.addScaledVector(ray,-guide.dot(ray));
  if(clearance)elbowPole.addScaledVector(guide,.5*clearance*(1-ease(elbowPole.length(),.01,.11)));
  elbowPole.addScaledVector(guide,.075*(1-ease(elbowPole.length(),.007,.065))*(1-ease(amount,.82,1)));
 }
 if(elbowPole.lengthSq()<1e-8)elbowPole.set(0,-1,0);
 const l=limit((radius*radius+u*u-v*v)/(2*radius),-u,u);
 const delta=ray.multiplyScalar(l).addScaledVector(elbowPole.normalize(),sqrt(Math.max(0,u*u-l*l)));
 rotateTo(upper,e.sub(a),delta,amount);
 const mid=world(fore);
 rotateTo(fore,world(hand).sub(mid),needed.sub(mid),amount);
 const grip=world(hand);
 if(ram){
  const ref=f.root.getWorldQuaternion(new Quaternion());
  const q=new Quaternion().setFromUnitVectors(localTip(f,style).applyQuaternion(ref).normalize(),target.clone().sub(grip).normalize());
  hand.quaternion.slerp(hand.parent.getWorldQuaternion(new Quaternion()).invert().multiply(q).multiply(ref),amount);
 }else rotateTo(hand,tip(f,style).sub(grip),target.clone().sub(grip),amount);
}

// Once opposing contact is gone the hammer follows its own trajectory. Its
// smooth tail still has to pass through the opening fingers. Withdraw the
// palm along that axis, with a two-link elbow solve and no force on the prop.
function clearGrip(f,age,launch,load){
 if(age<0||age>.118)return;
 const {rightArm:arm,rightFore:fore,weapon:hand,hammer}=f.joints;
 const a=world(arm),elbow=world(fore),wrist=world(hand);
 const u=elbow.distanceTo(a),v=wrist.distanceTo(elbow);
 const initial=load.sample(load.releaseTime),t=Math.min(age,.066);
 const withdraw=initial.slip+Math.max(1.6,launch.axisSpeed)*t+28*t*t;
 const target=world(hammer,V(0,-withdraw/METRES,0));
 const weight=1-ease(age,.054,.118);
 const aim=wrist.lerp(target,weight).sub(a);
 const radius=limit(aim.length(),Math.abs(u-v)+.0001,u+v-.0001);
 const ray=aim.normalize(),pole=elbow.clone().sub(a);
 pole.addScaledVector(ray,-pole.dot(ray)).normalize();
 const l=(radius*radius+u*u-v*v)/(2*radius);
 const upper=ray.clone().multiplyScalar(l).addScaledVector(pole,sqrt(Math.max(0,u*u-l*l)));
 const natural=hand.getWorldQuaternion(new Quaternion());
 const alignment=hammer.getWorldQuaternion(new Quaternion()).multiply(qrot(0,-initial.twist,0));
 rotateTo(arm,elbow.sub(a),upper,1);
 const mid=world(fore);
 rotateTo(fore,world(hand).sub(mid),a.addScaledVector(ray,radius).sub(mid),1);
 hand.quaternion.copy(fore.getWorldQuaternion(new Quaternion()).invert().multiply(natural.slerp(alignment,weight)));
}

function elbowMark(f,e,age=0){
 const approach=e.rising?0:.014*pulse(age,-.158,-.070,-.004);
 return world(f.joints.torso,V(.024,e.rising?.188:.249,e.rising?.167:.1775+approach).multiplyScalar(f.scale));
}
function pressPoint(a,b){
 const x=(a.root.position.x+b.root.position.x)*.5-.053;
 return V(x,.64+(a.joints.torso.position.y+b.joints.torso.position.y-.92)*.23,-.006);
}
// Solve the two segments to put the real shield boss on the contact point.
// The local shield transform includes the slide and sag of a damaged strap.
function bracePlate(f,target,side,w,other){
 const j=f.joints,upper=j.leftArm,fore=j.leftFore,hand=j.guard;
 const a=world(upper),e=world(fore),h=world(hand),u=e.distanceTo(a),v=h.distanceTo(e);
 const facing=(other?other.joints.torso.getWorldQuaternion(new Quaternion()).multiply(qrot(0,pi,0)):qrot(0,side*pi/2,0)).multiply(j.shield.quaternion.clone().invert());
 const offset=localTip(f,'ram').applyQuaternion(j.shield.quaternion).add(j.shield.position).applyQuaternion(facing);
 const needed=target.clone().sub(offset),ray=needed.clone().sub(a);
 const r=limit(ray.length(),minSpan(u,v),u+v-.0001);
 ray.normalize();
 const pole=V(-.09*side,-1,-.51*side);
 if(!other)pole.applyAxisAngle(ray,-32*pi/180); // Leave room for a straight grip when braced.
 pole.addScaledVector(ray,-pole.dot(ray)).normalize();
 const l=(r*r+u*u-v*v)/(2*r);
 const elbow=ray.clone().multiplyScalar(l).addScaledVector(pole,sqrt(Math.max(0,u*u-l*l)));
 rotateTo(upper,e.sub(a),elbow,w);
 const mid=world(fore);
 rotateTo(fore,world(hand).sub(mid),needed.sub(mid),w);
 hand.quaternion.slerp(fore.getWorldQuaternion(new Quaternion()).invert().multiply(facing),w);
}
function insideFight(t,A,B,beats,release,finish){
 // Let the waiting rook receive behind the shield with a low hammer.
 // Do not have two identical mirrored weapon poses before the charge.
 // Keep the chin down on entry. A short, delayed head reaction is
 // separate from the shoulder recoil and returns to the tracked gaze.
 const tuck=1-ease(t,beats[0].at-.09,beats[0].at+.18);
 A.joints.head.rotateX(.086*tuck);
 B.joints.head.rotateX(.055*tuck);
 for(const hit of beats){
  const dt=t-hit.at;
  if(dt<-.21||dt>.55)continue;
  const actor=hit.side>0?A:B,victim=hit.side>0?B:A;
  const heavy=hit.kind==='finish',armoured=hit.kind==='shield'||hit.kind==='drive';
  const snap=pulse(dt,.009,heavy?.223:.185,heavy?.54:.404);
  actor.joints.head.rotateX(.083*pulse(dt,-.203,-.034,.132));
  victim.joints.head.rotateX(-(armoured?.042:heavy?.216:.112)*snap);
  victim.joints.head.rotateY((hit.rising?-.068:.053)*snap);
  victim.joints.head.rotateZ((hit.rising?.069:-.047)*snap);
 }
 const ready=1-ease(t,beats[0].at+.07,beats[0].at+.50);
 if(ready){
  const arm=B.joints;
  rotateTo(arm.rightFore,world(arm.weapon).sub(world(arm.rightFore)),V(-.54,-.737,-.407),ready);
  rotateTo(arm.weapon,V(0,1,0).applyQuaternion(arm.weapon.getWorldQuaternion(new Quaternion())),
   V(-.42,.893,-.11),ready);
 }
 if(t<release+.39)return;
 const j=B.joints;
 const ram=beats.find(e=>e.brawl),press=beats.find(e=>e.kind==='drive');
 const fight=ease(t,release+.401,release+.59)*(1-ease(t,finish+.01,finish+.38));
 // The empty hand closes into a fist and tucks against the collar.
 if(fight>0){
  const a=world(j.rightArm),mid=world(j.rightFore);
  rotateTo(j.rightArm,mid.sub(a),V(-.37,-.84,-.32),fight);
  const fore=world(j.rightFore);
  rotateTo(j.rightFore,world(j.weapon).sub(fore),V(-.53,.84,-.078),fight);
  // After loss of the shaft the fist follows the forearm. Retaining the
  // previous weapon bearing caused an arbitrary half turn as the ram ended.
  const fist=new Quaternion().setFromUnitVectors(V(0,0,1),j.weapon.position.clone().normalize());
  j.weapon.quaternion.slerp(fist,fight);
  setFingers(B,[.90,.94,.98,.98,.98].map(n=>n*fight));
 }
 // Keep the other rook's long weapon outside the clinch.
 const guard=ease(t,release+.28,ram.at-.125)*(1-ease(t,finish-.58,finish-.284));
 if(guard){
  const arm=A.joints,axis=world(arm.rightFore);
  // Keep the haft under the cheek line. Draw it back during the
  // shield counter so the cutting edge never hides the eyes.
  const gather=ease(t,press.at+.49,press.at+1.29);
  const carry=ease(t,finish-.812,finish-.336);
  rotateTo(arm.rightFore,world(arm.weapon).sub(axis),V(-.34+.50*carry,-.39+.32*gather+.76*carry,.85-.39*carry),guard);
  const hold=arm.weapon;
  rotateTo(hold,V(0,1,0).applyQuaternion(hold.getWorldQuaternion(new Quaternion())),V(-.823+.47*carry,.44-.07*gather+.62*carry,.19-.46*carry),guard);
 }
 // Let the head of the hammer sink under its weight on the follow-through.
 const spent=ease(t,finish+.105,finish+.74);
 if(spent){
  const arm=A.joints;
  rotateTo(arm.rightFore,world(arm.weapon).sub(world(arm.rightFore)),V(.772,-.57,.055),spent);
  rotateTo(arm.weapon,V(0,1,0).applyQuaternion(arm.weapon.getWorldQuaternion(new Quaternion())),
   V(.91,-.32,.08),spent);
 }
 // The first ram knocks the target's shield wide. Keep it pinned out
 // on that flank between the two short blows instead of resetting to guard.
 const counterTime=press.at+press.duration;
 const flanked=ease(t,counterTime+.105,counterTime+.525)*(1-ease(t,finish+.055,finish+.32));
 // Keep the off-arm elbow drawn back through the pair of strikes. Returning
 // the plate to a frontal guard between them leaves no time to retract it.
 const closeGuard=ease(t,ram.at+.19,ram.at+.68)*(1-ease(t,press.at-.69,press.at-.285));
 if(closeGuard){
  rotateTo(j.leftArm,world(j.leftFore).sub(world(j.leftArm)),V(.47,-.83,.38),closeGuard);
  rotateTo(j.leftFore,world(j.guard).sub(world(j.leftFore)),V(-.42,-.07,.94),closeGuard);
  j.guard.quaternion.slerp(j.leftFore.getWorldQuaternion(new Quaternion()).invert()
   .multiply(qrot(.11,-.54,-.19)),closeGuard);
 }
 if(flanked){
  rotateTo(j.leftArm,world(j.leftFore).sub(world(j.leftArm)),V(.27,-.84,.51),flanked);
  rotateTo(j.leftFore,world(j.guard).sub(world(j.leftFore)),V(.53,-.25,.72),flanked);
  j.guard.quaternion.slerp(j.leftFore.getWorldQuaternion(new Quaternion()).invert()
   .multiply(qrot(.19,.48,-.31)),flanked);
 }
 const fend=ease(t,ram.at-.455,ram.at-.132)*(1-ease(t,press.at-.55,press.at-.18));
 if(fend){
  const left=A.joints;
  rotateTo(left.leftArm,world(left.leftFore).sub(world(left.leftArm)),V(-.62,-.78,-.30),fend);
  rotateTo(left.leftFore,world(left.guard).sub(world(left.leftFore)),V(.12,-.20,-.96),fend);
  left.guard.quaternion.slerp(left.leftFore.getWorldQuaternion(new Quaternion()).invert()
   .multiply(qrot(.10,2.75,.13)),fend);
 }
 for(const e of beats){
  if(!e.brawl)continue;
  const d=t-e.at;
  if(e.kind==='elbow'){
   // Close the angle between upper arm and forearm before leading with
   // the couter. Both swings pivot on the shoulder, not on the fist.
   const w=ease(d,-.222,-.004)*(1-ease(d,.068,.265));
   if(!w)continue;
   const a=world(j.rightArm),pole=elbowMark(A,e,d).sub(a);
   rotateTo(j.rightArm,world(j.rightFore).sub(a),pole,w);
   const p=world(j.rightFore);
   const tuck=e.rising?V(.74,-.43,-.55):V(.58,.69,-.47);
   rotateTo(j.rightFore,world(j.weapon).sub(p),tuck,w);
   j.weapon.quaternion.slerp(qrot(.15,.22,-.45),w);
   if(A.hd&&B.hd){
    // The HD couters and breastplates have different profiles. Stop the
    // attacker's lean at the measured surface, keeping planted feet fixed.
    // Convert the cuirass normal into the attacker's local coordinates.
    const white=A.color==='w';
    const mm=white?(e.rising?56:39):(e.rising?22:3);
    // Take the curved elbow guard around the belly of the cuirass as
    // the arm folds. The correction vanishes before contact.
    const arc=e.rising?(white?14:29)*pulse(d,-.147,-.071,-.009):0;
    const normal=V(0,0,1).applyQuaternion(A.joints.torso.getWorldQuaternion(new Quaternion()));
    normal.applyQuaternion(B.root.getWorldQuaternion(new Quaternion()).invert());
    j.torso.position.addScaledVector(normal,(w*mm+arc)/(1000*METRES));
   }
  }else if(e.kind==='drive'){
   const w=ease(d,-.535,-.194)*(1-ease(d,e.duration+.105,e.duration+.405));
   if(!w)continue;
   const pt=pressPoint(A,B);
   const sep=.125*(1-ease(d,-.193,0)+ease(d,e.duration,e.duration+.165));
   const frontA=pt.clone().add(V(-sep,0,0)),frontB=pt.clone().add(V(sep,0,0));
   bracePlate(A,frontA,1,w);bracePlate(B,frontB,-1,w);
   if(w>.84){
    for(let i=0;i<3;i++){
     shieldReaction(A,beats,1,t);shieldReaction(B,beats,-1,t);
     const keep=ease(w,.84,1);
     bracePlate(A,frontA,1,keep);bracePlate(B,frontB,-1,keep);
    }
   }
  }
 }
}

function mark(actor,victim,e){
 if((e.brawl||e.riposte)&&e.kind==='ram')
  return world(victim.joints.torso,V(0,.214,victim.hd?(victim.color==='w'?.142:.125):.126).multiplyScalar(victim.scale));
 if(e.kind==='parry'){
  const c=world(actor.joints.rightArm),d=world(victim.joints.rightArm);
  const a=(length[key(actor)]+.344)*scale(actor);
  const b=(.52*length[key(victim)]+.344)*scale(victim);
  const p=c.lerp(d,a/(a+b));p.y+=.106;return p;
 }
 if(e.style==='ram'&&key(victim)==='n')return world(victim.root,V(0,.54,.25));
 return point(victim,e.kind);
}
// Timings are relative to the two contacts. The hips and shoulders
// travel on different clocks. Hit poses and the outcome are unchanged.
function fencing(o,beats,defending,t){
 if(defending){
  // Read the entry with the shoulder and present the shield before
  // impact. Both feet hold until the incoming hammer has been absorbed.
  const d=t-beats[0].at;
  const set=pulse(d,-1.08,-.40,-.06),cover=pulse(d,-.76,-.255,-.015);
  o.guardAngle=-.105*set+.03*cover;
  o.dip+=.035*set;
  o.hipYaw=.07*set;
  o.exert+=.08*cover;
  o.brace+=.14*cover;
  const answer=pulse(d,.12,.34,.58);
  o.turn-=.22*answer;
  o.exert+=.08*answer;
  o.dip+=.019*answer;
  o.load+=.17*answer;
 }
 const press=beats.find(b=>b.kind==='drive');
 if(!press)return;
 const u=(t-press.at)/press.duration;
 if(defending){
  // Compress at contact, rise with the push and flex into braking.
  // Keep a little of the rise until the two shields separate.
  const rise=ease(u,.17,.55)*(1-.7*ease(u,.56,.91))*(1-ease(u,1,1.32));
  o.dip+=.012*pulse(u,-.25,.155,.40)-.036*rise;
  o.exert+=.045*rise;
 }else{
  const yieldStep=pulse(u,.06,.39,.78);
  o.dip+=.016*yieldStep;
  o.exert-=.029*yieldStep;
 }
}

function perform(f,path,beats,side,t,final,steps,probe=false){
 const k=key(f),S=scale(f),loss=side<0;
 const correction=steps?.corrections?.find(c=>t>=c.at&&t<c.until);
 const [x,z]=correction?correction.root(t):track(path,t);
 const legClock=.145;
 const t0=t-final;
 const collapsed=loss?ease(t0,.10,.84):0;
 const end=collapsed*(pi/2+({b:.152,k:.144,q:.107,r:.064,p:.03}[k]||0));
 const pos=correction?.root??(s=>track(path,s));
 const [x0,z0]=pos(t-.035),[x1,z1]=pos(t+.035);
 const speed=limit(hypot(x1-x0,z1-z0)/.082),gait=speed*(1-collapsed);
 const guard=1-ease(t0,.28,1.06);
 const step=steps?.(t);
 const sink=correction?.apply(t,step,x,z)??0;
 const o={phase:step?.phase??t/(2*legClock),gait,run:t<beats[0].at,guard,load:0,hit:0,brace:0,swing:0,
   recoil:0,stun:0,duck:0,turn:0,open:0,collapse:collapsed,breath:sin(t*4.7+side),glance:.07*side*sin(3*t),
   tilt:.032+.042*sin(4*t),shot:false};
 for(const beat of beats){
  const d=t-beat.at;
  if(beat.brawl&&(beat.kind==='elbow'||beat.kind==='drive')){
   const driving=beat.kind==='drive';
   const effort=ease(d,-.32,-.01)*(1-ease(d,(beat.duration||.092), (beat.duration||.092)+.27));
   const load=pulse(d,-.41,-.17,.0),shock=pulse(d,.005,.128,.395);
   if(side<0){
    o.duck+=load*(beat.rising?.69:.27);
    o.turn+=driving?.30*effort:(beat.rising?.80:.94)*effort-.31*load;
    o.open+=driving?0:.90*effort;
    o.exert=(o.exert||0)+(driving?.445:beat.rising?.28:.32)*effort;
    o.dip=(o.dip||0)+effort*(driving?.077:beat.rising?.04:.021);
    o.tilt+=.086*effort;
   }else{
    o.open+=driving?0:effort;
    o.turn+=(driving?.24:.40)*effort;
    o.recoil+=(driving?.22:.61)*shock*(beat.transmission??1);
    o.stun+=.49*shock;
    o.tilt-=(driving?.08:.132)*shock;
    o.exert=(o.exert||0)+(driving?.18:-.09)*effort;
    o.dip=(o.dip||0)+effort*(driving?.06:.019);
   }
   continue;
  }
  if(d<-.65||d>.71)continue;
  const own=beat.side===side,kind=beat.kind;
  if(own){
   const fail=kind==='feint',shot=beat.style==='bolt',big=beat.style==='hammer'||beat.style==='ram';
   if(d>=-.48&&d<=.38){
    o.attack=beat.style;
    if(k==='r'&&beat.style==='ram')o.ramBlend=ease(d,-.48,-.235)*(1-ease(d,.125,.38));
   }
   if(shot)o.shot=true;
   o.load+=pulse(d,big?-.56:-.44,-.20,.005)*(fail?.78:1);
   o.hit+=ease(d,-.255,-.01)*(1-ease(d,.114,.36))*(fail?.54:1);
   o.swing+=pulse(d,.045,.17,.36);
   o.turn+=(fail?-.47:.17)*pulse(d,-.27,.0,.31);
   o.glance+=.09*pulse(d,-.42,-.13,.30);
  }else{
   const slip=kind==='dodge'||kind==='feint';
   const defended=kind==='shield'||kind==='parry';
   if(armed(k)&&!slip&&!defended)o.open+=ease(d,-.27,-.045)*(1-ease(d,.14,.54));
   o.brace+=pulse(d,-.31,-.038,.29)*(defended?1:kind==='feint'?.76:0);
   o.duck+=pulse(d,-.27,.02,.32)*(slip?1:0);
   o.recoil+=pulse(d,.015,.19,.58)*(defended?.34:slip?0:1)*(beat.transmission??1);
   o.stun+=pulse(d,.08,.29,.68)*(kind==='ram'||kind==='body'?1:0);
   o.turn-=.32*pulse(d,-.18,.09,.34)*(slip?1:.4);
   o.tilt+=pulse(d,-.07,.16,.45)*(slip?.11:defended?-.052:-.15);
  }
 }
 if(k==='r'&&beats.some(b=>b.brawl)){
  // Stay behind the shield on the run. The loser sinks into a low
  // guard before the first contact. Do not windmill both arms with gait.
  const start=1-ease(t,beats[0].at-.37,beats[0].at-.075);
  o.exert=(o.exert||0)+start*(loss?.124:.056);
  o.dip=(o.dip||0)+start*(loss?.016:.011);
  const wind=1-ease(t,beats[0].at-.48,beats[0].at-.2);
  o.gait*=1-.52*wind;
  if(!loss){
   // Move the rim outside the path of the hammer before the chest turns.
   o.open+=.40*pulse(t,beats[0].at-.38,beats[0].at-.065,beats[0].at+.125);
   if(step?.drive){
    const {yaw,lean,sink}=step.drive;
    o.hipYaw=yaw;
    o.exert+=lean;
    o.dip+=sink;
    o.gait*=.54*(1-ease(t,beats[0].at-.43,beats[0].at-.155));
    o.turn-=.39*yaw;
   }
   const rise=beats.find(e=>e.rising);
   // Recoil into a crouch between attacks, keeping the strike poses.
   if(rise){
    const cover=pulse(t,rise.at-.55,rise.at-.31,rise.at-.095);
    o.dip+=.043*cover;
    o.exert+=.09*cover;
   }
   const rest=ease(t,final+.11,final+.48);
   o.exert+=rest*(.165-.071*ease(t,final+.49,final+1.23));
   o.turn+=.21*rest;
  }
  fencing(o,beats,loss,t);
 }
 if(k==='q')o.shot=beats.some(e=>e.style==='bolt'&&e.side===side&&t>=e.at-.64&&t<e.at+.37);
 if(k==='b'&&!loss&&t0>.24)o.turn+=.12*ease(t0,.24,.82);
 if(path[0].shieldFirst){
  o.lead=guardLead(t,beats,side);
  o.waiting=loss;
 }
 upper(f,o);
 const marks=step?.marks??stepTargets(path,t,side,S,legClock);
 for(let i=0;i<2;i++)for(let j=0;j<3;j++)marks[i][j]*=1-collapsed;
 // Keep some knee travel in reserve during the approach. Without it
 // the IK reach cap abruptly drops the hip whenever a stride extends.
 const crouch=step&&o.run?step.free*gait*.026:0;
 const kneel=sink+(o.dip||0)+.019*guard+Math.max(crouch,.065*o.duck+.046*o.stun+.027*o.hit+.02*o.load);
 if(loss&&collapsed>0&&k!=='n'){
  // Let the far knee buckle first. Offset heels as the back rests on
  // armour and the scabbard, so the boots descend with the shoulders.
  const heel={p:.070,r:.105,q:.171,b:.193,k:.193}[k];
  for(let i=0;i<2;i++){
   const bend=pulse(t0,.10,.42+i*.095,1.03);
   marks[i][0]+=(i?-.073:.042)*S*collapsed;
   marks[i][1]+=(.16*bend+(i?.17:.075)*collapsed)*S;
   marks[i][2]-=heel*S*collapsed;
  }
 }
 if(step){
  plantLegs(f,bind(f),step,kneel*(1-collapsed),collapsed);
  articulate(f,o,t,beats,side);
 }else feet(f,o.phase,'run',gait,kneel*(1-collapsed),marks,0,collapsed);
 // During a knockdown pivot around the pelvis, not about the toes. The
 // base translates as the hips drop, with a small bounce after first contact.
 f.root.position.set(x+side*.26*S*sin(end),0,z);
 if(k==='n')f.root.rotation.set(-.10*end,side*pi/2,-end*.94,'YXZ');
 else f.root.rotation.set(-end,side*pi/2,.075*collapsed,'YXZ');
 if(collapsed>0&&!probe){
  ground(f,beats,side,t,t0);
 }
}

function ground(f,beats,side,t,t0){
  // Use the rendered geometry as floor support, excluding sheathed weapons.
  shieldReaction(f,beats,side,t);
  let low=Infinity;
  f.root.updateWorldMatrix(true,true);
  f.root.traverseVisible(mesh=>{
   if(!mesh.isMesh||mesh.userData.flexible)return;
   if(mesh.isSkinnedMesh){low=Math.min(low,mesh.userData.floor(mesh));return;}
   const m=mesh.matrixWorld.elements,p=mesh.geometry.attributes.position;
   for(let i=0;i<p.count;i++)low=Math.min(low,m[1]*p.getX(i)+m[5]*p.getY(i)+m[9]*p.getZ(i)+m[13]);
  });
  f.root.position.y=-low+.08*pulse(t0,.10,.31,.54)+.018*pulse(t0,.78,.88,1.08);
}

export function duelPlan(a,b,distance=3,variant=0,gripLevel='heavy',squeeze=1,strength,recover=true){
 if(!(a in size)||!(b in size))throw new RangeError('Unknown combatant');
 distance=limit(distance,1,7);
 const beats=script(a,b,variant,distance),events=[],arrows=[];
 // Only actual loss of opposing support replaces the armed exchange.
 if(a==='r'&&b==='r'&&beats[1].kind==='shield'&&hammerLoad(gripLevel,squeeze,strength).releaseTime!==null)
  beats.splice(2,beats.length-2,...counter());
 let clock=.51+.091*distance+(a==='n'?.16:0);
 for(const [i,e] of beats.entries()){
  const style=e.style,side=e.side;
  clock+=i?e.period:style==='bolt'?.39:.21;
  e.at=clock;
  e.power={shield:.7,body:.8,finish:1.25,parry:.72,ram:1.11,elbow:e.rising?1.06:.82,drive:.81,dodge:.14,feint:.07}[e.kind];
  e.x=side*.22;e.y=.69;e.z=0;
  events.push(e);
  const cue={at:clock-.205,side,power:.37,kind:'swing',x:0,y:.82,z:0};
  if(style==='bolt'){
   cue.kind='shot';cue.at=clock-.19;
   arrows.push({start:cue.at,at:clock,from:[-.57,.77,0],to:[.41,.7,0]});
  }
  events.push(cue);
 }
 const weapons=hammerSequence(a,b,beats,gripLevel,squeeze,strength);
 const paths=[placement(1,a,a,b,beats,distance,variant),placement(-1,b,a,b,beats,distance,variant)];
 if(a==='r'&&b==='r')for(const path of paths)path[0].shieldFirst=true;
 const final=clock,duration=clock+1.35;
 const fall={at:clock+.79,kind:'fall',side:1,x:1,y:.025,z:0,power:.59};
 events.push(fall);
 const steps=[a,b].map((type,i)=>type==='r'?planSteps(paths[i],i?-1:1,size.r,beats,track,final):null);
 for(const walk of steps)if(walk?.events)events.push(...walk.events);
 if(!steps[0])for(let at=.17;at<beats[0].at-.185;at+=.22){
  const [x,z]=track(paths[0],at);
  events.push({at,x,y:.02,z,side:1,power:.17,kind:'step'});
 }
 events.sort((x,y)=>x.at-y.at);
 let boundA=null,boundB=null;
 function base(t,A,B,probe=false){
  weapons.grip(t,A,1,beats);weapons.grip(t,B,-1,beats);
  perform(A,paths[0],beats,1,t,final,steps[0],probe);
  perform(B,paths[1],beats,-1,t,final,steps[1],probe);
  watch(A,B,t,final,paths);
 }
 const nominal=beats.map(e=>e.power);
 const recoveries=[];
 const canCatch=recover&&a==='r'&&b==='r'&&!!weapons.loss;
 function planRecovery(A,B){
  // Estimate impending loss from the undisplaced preview. Sample either
  // side of contact before editing any swing. Release precedes the clinch.
  for(let i=0;i<beats.length-1;i++){
   const e=beats[i];
   if(!((e.brawl||e.riposte)&&['ram','elbow'].includes(e.kind)))continue;
   const j=e.side===1?1:0,f=j?B:A,walk=steps[j];
   sample(e.at-.05,A,B,true);
   const lo=balance(f).center;
   sample(e.at+.05,A,B,true);
   const vel=balance(f).center.sub(lo).multiplyScalar(10);
   sample(e.at,A,B,true);
   const {center,hull}=balance(f);
   const estimate=extrapolate(center,vel,hull);
   const planStep=reading=>catchPlan(walk,-e.side,e,beats[i+1],reading,t=>track(paths[j],t));
   let response=planStep(estimate);
   if(!response){
    // At initial contact a feint can still look supported. Check once
    // more when the load has arrived, before either new shoe can lift.
    sample(e.at+.10,A,B,true);
    const loaded=balance(f).center.sub(center).multiplyScalar(10);
    sample(e.at+.05,A,B,true);
    const after=balance(f);
    response=planStep(extrapolate(after.center,loaded,after.hull));
   }
   if(response)recoveries.push(response);
  }
  for(let i=0;i<2;i++)steps[i].corrections=recoveries.filter(c=>c.side===(i?-1:1));
  for(let i=events.length-1;i>=0;i--){
   const e=events[i];
   if(e.kind==='step'&&recoveries.some(c=>e.side===c.side&&e.at>c.at&&e.at<c.until))events.splice(i,1);
  }
  events.push(...recoveries.flatMap(c=>c.events));
  events.sort((a,b)=>a.at-b.at);
 }
 function resolve(A,B){
  if(canCatch){
   recoveries.length=0;
   for(const walk of steps)walk.corrections=[];
   for(let i=events.length-1;i>=0;i--)if(events[i].kind==='step')events.splice(i,1);
   events.push(...steps.flatMap(s=>s.events));
  }
  // Sample the stance upon landing, just before the contact solve. Reset the multipliers on rebinding
  // HD/SD so an edit or a repeated visit cannot accumulate attenuation.
  beats.forEach((e,i)=>{e.power=nominal[i];e.transmission=1;});
  if(a==='r'||b==='r')prepareGaze(paths,final,A,B,time=>{
   perform(A,paths[0],beats,1,time,final,steps[0]);
   perform(B,paths[1],beats,-1,time,final,steps[1]);
  });
  for(const e of beats){
   const actor=e.side===1?A:B,victim=e.side===1?B:A;
   if(actor.type==='r'&&!['feint','dodge'].includes(e.kind)){
    const before=e.at;
    base(before,A,B);
    shieldReaction(actor,beats,e.side,before);
    const armed=!(weapons.loss?.side===e.side&&before>=weapons.release);
    const support=balance(actor,{armed});
    e.braceMargin=support.margin;
    // This scales secondary recoil, sound and the reaction on the straps.
    // Do not feed a static polygon into the grip integrator as an impulse.
    e.transmission=.62+.38*support.power;
    e.power*=e.transmission;
   }
   base(e.at,A,B);
   const p=e.kind==='drive'?pressPoint(A,B):e.kind==='elbow'?elbowMark(A,e):mark(actor,victim,e);
   if(e.kind==='feint'||e.kind==='dodge'){p.y+=.19;p.z=0;}
   e.x=p.x;e.y=p.y;e.z=p.z;
   if(e.style==='bolt'){
    const arrow=arrows.find(x=>x.at===e.at);
    base(arrow.start,A,B);
    const hand=actor.joints.weapon;
    const q=world(hand);rotateTo(hand,tip(actor,'bolt').sub(q),p.clone().sub(q),1);
    arrow.from=tip(actor,'bolt').toArray();arrow.to=p.toArray();
   }
  }
  base(fall.at,A,B);const p=point(B,'body');
  fall.x=p.x;fall.z=p.z;
  if(weapons.loss){
   held(weapons.release,A,B);
   weapons.launchFrom(A,B,weapons.loss.side===1?B:A,events);
  }
  boundA=A;boundB=B;
  if(canCatch)planRecovery(A,B);
 }
 function sample(t,A,B,probe=false){
  t=limit(t,0,duration);
  if(A!==boundA||B!==boundB)resolve(A,B);
  held(t,A,B,probe);weapons.free(t,A,B);
  if(weapons.loss)clearGrip(weapons.loss.side===1?A:B,t-weapons.release,weapons.launch,weapons.loss.load);
  settleArms(A,t,1,beats,weapons.loss);
  settleArms(B,t,-1,beats,weapons.loss);
  if(a==='r')shieldReaction(A,beats,1,t);
  if(b==='r'){
   if(probe||t<=final+.1)shieldReaction(B,beats,-1,t);
   else{
    // Re-ground after the last shield/arm constraints, with the loose hammer
    // independent of the fallen body. Re-establish its world transform.
    B.root.position.y=0;
    ground(B,beats,-1,t,t-final);
    weapons.free(t,A,B);
   }
  }
 }
 function held(t,A,B,probe=false){
  base(t,A,B,probe);
  // Solve against this instant's plate normal, including when rewinding.
  // The pass after IK also reattaches the straps to the posed forearm.
  shieldReaction(A,beats,1,t);
  shieldReaction(B,beats,-1,t);
  if(weapons.loss)insideFight(t,A,B,beats,weapons.release,final);
  for(const e of beats){
   const d=t-e.at;if(d<-.43||d>(e.kind==='ram'?.44:.32)||e.kind==='feint')continue;
   const actor=e.side===1?A:B,victim=e.side===1?B:A;
   if(e.kind==='elbow'||e.kind==='drive')continue;
   if(e.style==='bolt'){
    const hand=actor.joints.weapon,q=world(hand);
    rotateTo(hand,tip(actor,'bolt').sub(q),V(e.x,e.y,e.z).sub(q),pulse(d,-.43,-.19,.22));continue;
   }
   const p=e.kind==='dodge'?V(e.x,e.y,e.z):mark(actor,victim,e);
   if(e.kind==='parry')reach(victim,combat[key(victim)],p,ease(d,-.29,-.01)*(1-ease(d,.102,.29)),.52);
   const end=weapons.loss?.event===e?Math.max(.101,weapons.loss.load.releaseTime):.101;
   const weight=ease(d,-.24,-.011)*(1-ease(d,end,end+.199));
   if(e.kind==='ram'&&(e.riposte||e.brawl)){
    const w=ease(d,-.36,-.066)*(1-ease(d,.111,.433));
    if(w){
     const give=.131*(1-ease(d,-.124,-.002)+ease(d,.102,.31));
     const target=p.add(V(-e.side*give,0,0));
     for(let i=0;i<4;i++){
      if(i)shieldReaction(actor,beats,e.side,t);
      bracePlate(actor,target,e.side,i?ease(w,.87,1):w,victim);
     }
    }
   }else if(e.style==='hammer'&&actor.joints.hammer){
    const j=actor.joints;
    const ratio=1+j.hammer.position.y/(.395*actor.scale);
    if(e.kind==='shield'&&key(victim)==='r'&&weight>0){
     const n=V(0,0,1).applyQuaternion(victim.joints.shield.getWorldQuaternion(new Quaternion()));
     // Keep the approach outside the swept face while the forearm is
     // turning. The contact target is unchanged at and after impact.
     const clearance=weapons.loss&&e===beats[0]?.11*pulse(d,-.235,-.100,-.002):0;
     for(let i=0;i<(weight>.9?6:1);i++){
      reach(actor,e.style,p.clone().addScaledVector(n,hammerExtent(actor,n)+clearance),i?ease(weight,.9,1):weight,ratio,clearance);
     }
     // Contact marker is projected from the centre onto the shield plane.
     const center=world(j.hammer,V(0,.395*actor.scale,0));
     j.weaponTip.position.copy(j.weapon.worldToLocal(center.addScaledVector(n,-hammerExtent(actor,n))));
    }else reach(actor,e.style,p,weight,ratio);
   }else reach(actor,e.style,p,weight);
  }
  shieldReaction(A,beats,1,t);
  shieldReaction(B,beats,-1,t);
 }
 return {duration,events,arrows,sample,finish:clock,weapons,recoveries};
}
