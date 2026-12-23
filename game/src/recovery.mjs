// A catch step retargets the existing foot tracks. Kinematic preview is
// evaluated once, on the uncorrected motion. No integration depends on FPS.
import {Vector3} from 'three';
import {transferProgress} from './footwork.mjs';
import {METRES} from './flight.mjs';
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const blend=(x,y,t)=>x+(y-x)*t;
const smooth=t=>{t=clamp(t);return t*t*(3-2*t)};
const at=(t,a,b)=>smooth((t-a)/(b-a));
const V=(x,z)=>new Vector3(x,0,z);
const PI=Math.PI;


// A predicted loss during ordinary travel is not a fall. Consider the
// defender only in the gap after a close-range blow, with a known next guard.
export function catchPlan(walk,side,beat,next,reading,track){
 const atHit=beat.at,span=next.at-atHit;
 if(reading.margin==null||reading.margin>=-.005||span<.57)return null;
 const retreatSpeed=-side*reading.velocity.x;
 if(retreatSpeed<=.02)return null;
 const footOffset=i=>i?-walk.hipOffset:walk.hipOffset;
 const contact=(node,i)=>V(side*node.z,-side*(node.x+footOffset(i)));
 const start=walk.legs.map((leg,i)=>contact(leg.findLast(k=>k.b<=atHit),i));
 const end=walk.legs.map((leg,i)=>contact(leg.findLast(k=>k.b<=next.at),i));
 const startX=track(atHit)[0],endX=track(next.at)[0];
 const travel=(startX-endX)*side;
 if(travel<=0)return null;
 const long=travel>.38;
 const need=clamp(-reading.margin*METRES/.5);
 // Short catches skim the tile. Save the full lift for a long retreat.
 const clearance=clamp(travel/.25,.35,1);
 const moves=[];
 function add(foot,a,b,from,to){
  moves.push({foot,start:atHit+a,land:atHit+b,from,to});
 }
 // Retreat on two rails. The trailing boot first bears the weight.
 // The leading boot recovers underneath the body, then the other brakes.
 // Advance the landings as the dynamic margin deteriorates. Both end
 // anchors are shared with the next guard, so no planted foot is dragged.
 const rear=1,front=0;
 if(long){
  const landing=.248-.047*need;
  add(front,.05,landing,start[front],end[front]);
  add(rear,landing+.008,landing+.210,start[rear],end[rear]);
 }else{
  const landing=.194-.057*need;
  add(front,.05,landing,start[front],end[front]);
  add(rear,landing+.025,.339-.041*need,start[rear],end[rear]);
 }
 const until=next.at-.022;
 const events=moves.map(m=>({at:m.land,x:m.to.x,y:.01,z:m.to.z,kind:'step',power:.15+.065*need,side,recovery:true}));
 const origin=track(atHit+.103),goal=track(next.at-.018);
 // Spread the knockback over the available interval and lower the
 // pelvis to absorb the shock. End in the exact next contact pose.
 function root(t){
  const d=t-atHit;
  if(d<=.103||t>=until)return track(t);
  const [x,z]=track(t);
  const u=at(d,.103,long?.483:.333);
  const brake=-side*(long?.007+need*.015:.003+need*.012)*Math.sin(PI*u);
  const v=at(d,.103,.189)*(1-at(d,span-.093,span-.022));
  return [blend(x,blend(origin[0],goal[0],u)+brake,v),blend(z,blend(origin[1],goal[1],u),v)];
 }
 function apply(t,step,x,z){
  const d=t-atHit;
  if(d<0||t>=until)return;
  for(let i=0;i<2;i++){
   let p=start[i],arc=0,roll=0;
   for(const m of moves){
    if(m.foot!==i||t<m.start)continue;
    if(t>=m.land){p=m.to;continue}
    const u=clamp((t-m.start)/(m.land-m.start));
    arc=Math.sin(PI*u)**2;
    roll=-.18*Math.sin(2*PI*u)*arc;
    p=m.from.clone().lerp(m.to,transferProgress(u,1));
   }
   step.marks[i]=[side*(z-p.z)-footOffset(i),arc*(.043+.009*need)*clearance,side*(p.x-x)];
   step.swing[i]=arc;
   step.toeOff[i]=roll*clearance;
  }
  step.shift=.40*(step.swing[1]-step.swing[0]);
  const weight=(long?at(d,.006,.074):at(d,.018,.175))*(1-at(d,span-.34,span-.06));
  return weight*(.014+.021*need);
 }
 function marker(t,margin){
  if(t<atHit||t>=until)return null;
  const m=moves.find(m=>t<m.land)??moves.at(-1);
  const phase=t<m.start?(m===moves[0]||margin!=null&&margin>=0?'brace':'miss'):t<m.land?'step':margin!=null&&margin>=0?'catch':'miss';
  return {phase,target:m.to.clone(),foot:m.foot};
 }
 return {side,at:atHit,until,kind:beat.kind,margin:reading.margin,moves,events,root,apply,marker};
}
