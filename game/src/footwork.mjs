// World-space foot placements sampled by absolute time. Forward is local +Z,
// lateral is local +X. All offsets here are board units.
import {Vector3,Quaternion} from 'three';
const v=(...args)=>new Vector3(...args),mix=(a,b,t)=>a+(b-a)*t;
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(x,b));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
const ease=x=>{x=clamp(x);return x*x*x*(10+x*(6*x-15))};
const {sin,cos,hypot,sqrt,PI}=Math;

// Integrate a smooth speed ramp, cruise and its mirrored stop.
// Long swings cross the middle at nearly constant speed, keeping the
// original footprint, landing time and duration of double support.
export function transferProgress(u,rapid){
 const ramp=.15;
 const coast=1-ramp;
 const t=Math.min(u,1-u),x=t/ramp;
 const distance=(t<ramp?t*x*x*(1-.5*x):t-.5*ramp)/coast;
 return mix(ease(u),u>.5?1-distance:distance,rapid);
}

// Slow exchanges use a long double support. Compress a transfer only
// around rapid travel. Force double support on the authored hit frames.
export function planSteps(path,side,S,beats,track,final){
 const cuts=[0],events=[],legs=[[],[]],swings=[[],[]];
 const close=beats.some(b=>b.brawl);
 const strides=path[0].strides||0,impact=beats[0].at;
 // Normalized end of each transfer, including a short two-foot brace.
 const driveCuts=[null,null,[.52,1],[.360,.679,1],[.290,.511,.752,1]][strides];
 const forward=localTime=>track(path,localTime)[0];
 const lead=strides%2?-1:1;
 const local=t=>{const [x,z]=track(path,t);return [-side*z,side*x]};
 const finish=side===1?final+1.20:final+.10;
 for(const end of [...beats.map(b=>b.at),finish]){
  if(strides&&end===impact){
   for(let n=0;n<strides;n++){
    swings[(strides-1-n)%2].push(n);
    cuts.push(impact*driveCuts[n]);
   }
   continue;
  }
  const start=cuts.at(-1),n=Math.ceil((end-start)*120),dt=(end-start)/n;
  const costs=[0];let p=local(start);
  for(let k=1;k<=n;k++){
   const q=local(start+k*dt),distance=hypot(p[0]-q[0],p[1]-q[1]);
   costs.push(costs.at(-1)+Math.max(dt/.36,distance/.275));p=q;
  }
  const early=local(start+.28)[1]-local(start)[1],late=local(end)[1]-local(end-.28)[1];
  // Move the leg about to run out of reach first, and set down the one
  // further into the approaching strike last.
  const first=early>0?1:0,last=late>0?0:1;
  let count=Math.max((end-start)>.25?2:1,Math.min(Math.floor((end-start)/.209),Math.round(costs[n])));
  if(end-start>.59&&(first+count-1)%2!==last)count+=(count-1<2||end-start>(count+1)*.198)?1:-1;
  // The clinch has its own stepping rhythm. Keep the original upper-body
  // clock through the disarm. Each skipped slot holds the last world anchor.
  const incoming=beats.find(b=>b.at===end);
  if(close&&side>0&&(incoming?.kind==='finish'||incoming?.kind==='ram'&&incoming.brawl))count=2;
  for(let j=0;j<count;j++){
   if(close){
    // Brace through the charge and pivot the second elbow on a fixed base.
    if(side<0&&(incoming===beats[0]||incoming?.rising))continue;
    // A single transfer per foot recovers guard before the next attack.
    if(incoming===beats[1]&&j===(side>0?count-1:0))continue;
    if(side<0&&incoming?.kind==='drive'&&j===count-1)continue;
    if(side>0&&end===finish)continue;
   }
   swings[(first+j)%2].push(cuts.length-1+j);
  }
  for(let j=1;j<count;j++){
   const target=j*costs[n]/count;
   const k=costs.findIndex(c=>c>=target);
   cuts.push(clamp(start+dt*(k-1+(target-costs[k-1])/(costs[k]-costs[k-1])),cuts.at(-1)+.18,end-(count-j)*.18));
  }
  cuts.push(end);
 }
 const slot=i=>{
  const a=cuts[i],d=cuts[i+1]-a;
  if(i<strides)return {a:a+(i?.021:.105),b:cuts[i+1]-(i===strides-1?.072:.017)};
  return {a:a+Math.min(.048,d*.15),b:a+d-Math.min(.054,d*.16)};
 };
 // Centre the anchor in the supporting interval. A still foot keeps its
 // position through small recoils instead of taking another miniature step.
 for(let i=0;i<2;i++){
  const sign=i?-1:1,foot=legs[i];
  for(let k=-1;k<swings[i].length;k++){
   const j=swings[i][k]??-1,next=swings[i][k+1];
   const {a,b}=j<0?{a:-1,b:0}:slot(j);
   const end=next===undefined?finish:slot(next).a;
   const centre=local((b+end)*.5),u=local(b),w=local(end);
   const run=clamp(hypot(w[0]-u[0],w[1]-u[1])/.295);
   let x=.5*centre[0]+.25*(u[0]+w[0])+sign*(.068-.028*run)*S;
   let z=.5*centre[1]+.25*(u[1]+w[1])+sign*(.114-.110*run)*S;
   const strike=beats.find(e=>e.at>b&&e.at<end);
   if(j<0||strike){
    const [sx,sz]=local(strike?.at??0);
    x=sx+sign*.066*S;
    z=sz+(sign*.116+(strike?.kind==='elbow'?.033:strike?.side===side?.036:.016))*S;
   }
   if(strides&&j<strides){
    // Aim the intermediate plants between the initial toe and the rear
    // brace. A foot is never dragged forward to keep up with the hips.
    const front=forward(0)+.116*S,brace=forward(impact)-(strides===2?.096:.129)*S;
    if(j===-1)z=forward(0)+sign*lead*.116*S;
    else z=j===strides-1?forward(impact)+.169*S:mix(front,brace,(j+1)/(strides-1));
   }
   const prev=foot.at(-1),distance=prev?hypot(prev.x-x,prev.z-z):0;
   if(prev&&distance<(strike?.071:.110)&&hypot(prev.x-centre[0],prev.z-centre[1])<.203)continue;
   foot.push({a,b,x,z,distance,launch:j>=0&&j<strides,mobility:j<0?.005:strike?.08:1});

  }
 }
 // Project each trajectory into the hip workspace. Correct the world
 // anchors once, leaving the entire contact interval locked on replay.
 for(let i=0;i<2;i++){
  const sign=i?-1:1,foot=legs[i],constraints=[];
  for(let n=0;n<finish*60;n++){
   const t=n/60,[x,z]=local(t);
   let p=foot[0],q=p;
   for(let k=1;k<foot.length&&t>=foot[k].a;k++){
    q=foot[k];if(t>=q.b)p=q;
   }
   const u=p===q?0:clamp((t-q.a)/(q.b-q.a)),k=q.launch?driveFoot(u):ease(u);
   const radius=.218+.087*sin(PI*u)**2;
   const weight=p.mobility*(1-k)**2+q.mobility*k*k;
   constraints.push({p,q,x:x+sign*.082*S,z,k,radius,r:(1-k)*p.mobility/weight,s:k*q.mobility/weight});
  }
  for(let pass=0;pass<8;pass++){
   for(const {p,q,x,z,k,radius,r,s} of constraints){
    const dx=mix(p.x,q.x,k)-x,dz=mix(p.z,q.z,k)-z;
    const d=hypot(dx,dz),push=.75*Math.max(0,d-radius)/(d||1);
    if(!push)continue;
    p.x-=push*dx*r;p.z-=push*dz*r;
    q.x-=push*dx*s;q.z-=push*dz*s;
   }
  }
  }
 // In a lateral dodge, prevent the trailing foot from crossing through
 // the leading one. Transfers do not overlap, so the minimum separation
 // occurs at one of the planted endpoints.
 for(const [l,i] of legs[0].map((p,i)=>[p,i])){
  const endL=legs[0][i+1]?.a??finish;
  for(let j=0;j<legs[1].length;j++){
   const r=legs[1][j],endR=legs[1][j+1]?.a??finish;
   if(l.b>endR||r.b>endL)continue;
   const deficit=Math.max(0,.188-.164*S-l.x+r.x);
   l.x+=.5*deficit;r.x-=.5*deficit;
  }
 }
 for(const foot of legs){
  for(let k=1;k<foot.length;k++){
   const p=foot[k-1],q=foot[k];
   q.distance=hypot(p.x-q.x,p.z-q.z);
   // Use more of the available swing interval on explosive recoveries.
   // Move the start/end symmetrically to keep the midpoint unchanged.
   const rapid=q.launch?0:smooth((q.distance/(q.b-q.a)-1.65)/2.5);
   q.a-=.016*rapid;q.b+=.016*rapid;q.rapid=rapid;
   events.push({kind:'step',side,at:q.b,x:side*q.z,y:.01,z:-side*q.x,power:.11+.1*clamp(q.distance/.45)});
  }
 }
 // Let the thigh lead, folding the lower leg underneath it. Extend
 // the boot only after the knee is travelling past the supporting leg.
 function driveFoot(u){return transferProgress(u-.071*sin(PI*u),.91)}
 function getDrive(t){
  if(!strides||t>=impact)return;
  const weight=1-smooth((t-impact+.21)/.20);
  let turn=lead,settle=0;
  for(let n=0;n<strides;n++){
   const {a,b}=slot(n),s=lead*(n%2?-1:1);
   turn-=2*s*smooth((t-a+.062)/(b-a+.002));
   settle+=sin(PI*clamp((t-b+.084)/.21))**2;
  }
  const load=smooth(t/.164),thrust=load*(1-smooth((t-.154)/.193));
  return {yaw:-.226*turn*weight,weight,lean:(.121*load+.05*thrust)*(1-smooth((t-impact+.48)/.29)),
    sink:(.021*thrust+.012*settle)*weight};
 }
 function sample(t){
  t=Math.min(t,finish);
  const centre=local(t),marks=[],swing=[],toeOff=[];
  const drive=getDrive(t);
  let shift=0;
  let phase=0;
  for(let j=0;j<cuts.length-1;j++){
   if(t<cuts[j])break;
   const offset=j<strides?Number(lead>0):strides%2;
   phase=.5*(j+offset+clamp((t-cuts[j])/(cuts[j+1]-cuts[j])));
  }
  for(const foot of legs){
   let p=foot[0],q=p,heel=0;
   for(let i=1;i<foot.length;i++){
    const next=foot[i];
    if(t<next.a){
     if(next.launch)heel=.31*smooth((t-next.a+.107)/.107);
     break;
    }
    q=next;
    if(t>=next.b)p=next;
   }
   const u=p===q?0:clamp((t-q.a)/(q.b-q.a)),k=q.launch?driveFoot(u):transferProgress(u,q.rapid||0);
   const arc=sin(PI*u)**2;
   // The hip starts to load the supporting leg before the shoe lifts.
   // Reach maximal shift in the first half of a long transfer, unload
   // gradually before touchdown. Brief shuffles use a fraction of the shift.
   for(const anchor of foot){
    if(anchor.a<0||t<anchor.a-.08||t>anchor.b+.055)continue;
    const duration=anchor.b-anchor.a;
    const u=clamp((t-anchor.a+.08)/(duration+.135));
    shift+=(swing.length?1:-1)*sin(PI*u)**2*smooth((duration-.06)/.203);
   }
   swing.push(arc);
   if(p!==q&&q.launch){
    heel=.31*(1-smooth((u-.19)/.51))+.148*sin(PI*clamp(u/.58))**2-.115*sin(PI*clamp((u-.61)/.39))**2;
   }
   toeOff.push(heel+(q.launch?0:(q.z-p.z>0?.22:.11)*sin(2*PI*u)*arc));
   const lift=q.launch?.086*arc:arc*Math.min(.061,.021+q.distance*.085);
   marks.push([mix(p.x,q.x,k)-centre[0],lift,mix(p.z,q.z,k)-centre[1]]);
  }
  // Load the supporting side before the moving shoe clears the ground.
  let free=1;
  for(const beat of beats){
   const d=Math.max(0,beat.at-t,t-beat.at-(beat.duration||0));
   free=Math.min(free,smooth((d-.08)/.21));
  }
  return {phase,marks,swing,toeOff,free,drive,shift:shift*free};
 }
 sample.events=events;
 sample.legs=legs;
 sample.hipOffset=.082*S;
 return sample;
}

// Extreme points of the sole in sagittal section, relative to the ankle.
// Measured from the two skinned suits and the extruded SD outsole. The HD
// toe cap sits slightly above the forefoot until the heel lifts past ~21°.
// Contact is the board plane in root coordinates. During the fall ownership
// of the floor passes to the full posed-mesh support in action.ground.
const pads={
 sd:{back:-.050760,front:.115560,tip:.115560,raise:0},
 w:{back:-.060679,front:.130652,tip:.135422,raise:.001782},
 b:{back:-.060868,front:.131152,tip:.135922,raise:.001821}
};
function probe(b,off,roll,shoe,air){
 const {back,front,tip,raise}=shoe;
 const h=b.base.y,c=cos(roll),s=sin(roll);
 const high=tip-front,extra=high*s-raise*c;
 // When the bevel touches down the cap becomes the new pivot. The
 // difference in height and horizontal advance is zero at the transition.
 const bevel=extra>0,base=roll>=0?front:back;
 const height=h*c+base*s+Math.max(0,extra);
 const travel=base*(1-c)+h*s+(bevel?hypot(high,raise)-high*c-raise*s:0);
 // A loaded foot rolls about the sole. Once unloaded its orientation
 // can change about the ankle. Keep the low point above the tile without
 // adding the entire toe-off displacement on top of the swing arc.
 const release=smooth(off[1]/.032);
 const nominal=h+off[1],minimum=height+.12*off[1];
 // Smooth the clearance branch within 0.005 squares of the crossover.
 const slack=Math.max(0,.005-Math.abs(nominal-minimum));
 const lift=mix(height+off[1],Math.max(nominal,minimum)+slack*slack/.020,release);
 const t=v(b.base.x+off[0],mix(lift,h+off[1],air),off[2]+travel*(1-release)*(1-air));
 const sole=(z,r=0)=>v(t.x,t.y+(r-h)*c-z*s,t.z+(r-h)*s+z*c);
 const toe=bevel?sole(tip,raise):sole(front);
 return {t,toe,heel:sole(back),pivot:v(t.x,off[1],off[2]+front)};
}

function solve(b,t,sign){
 const axis=t.clone().sub(b.leg.position),d=clamp(axis.length(),.001,b.a+b.b-.00001);
 axis.normalize();
 const seg=(d*d+b.a*b.a-b.b*b.b)/(2*d),pole=v(.22*sign,0,1);
 pole.addScaledVector(axis,-pole.dot(axis)).normalize();
 const upper=axis.clone().multiplyScalar(seg).addScaledVector(pole,sqrt(Math.max(0,b.a*b.a-seg*seg)));
 const lower=axis.multiplyScalar(d).sub(upper);
 return {upper,lower,pitch:Math.atan2(-lower.z,-lower.y)};
}
export function plantLegs(f,rig,step,kneel,collapse){
 const {feet,rest}=rig,{marks,swing,toeOff,free}=step,S=f.scale;
 const shoe=pads[f.hd?f.color:'sd'];
 const live=1-collapse;
 const transfer=(swing[1]-swing[0])*live;
 const lateral=.0335*(step.shift??transfer)*live,advance=.029*(marks[0][2]+marks[1][2])*live;
 for(let i=0;i<2;i++){
  const b=feet[i];
  b.leg.position.x=b.x+lateral;
  const follow=.105*(marks[0][2]-marks[1][2]);
  const hip=step.drive?mix(follow,-.135*step.drive.yaw,step.drive.weight):follow;
  b.leg.position.z=advance+(i?-1:1)*hip*live;
 }
 f.joints.torso.position.x=.65*lateral*free;
 f.joints.torso.position.z=advance*free;
 const roll=toeOff.map(x=>x*live);
 const targets=[];
 for(let pass=0;pass<5;pass++){
  let lift=-kneel*S;
  for(let i=0;i<2;i++){
   const b=feet[i],data=probe(b,marks[i],roll[i],shoe,smooth(collapse/.12)),{t}=data;
   const reach=(b.a+b.b-.0001)**2-(t.x-b.leg.position.x)**2-(t.z-b.leg.position.z)**2;
   lift=Math.min(lift,sqrt(Math.max(.003,reach))+t.y-b.y);
   targets[i]=data;
  }
  for(const [o,y] of rest)o.position.y=y+lift;
  for(let i=0;i<2;i++){
   const b=feet[i],data=targets[i],{upper,lower,pitch}=solve(b,data.t,i?-1:1);
   const angle=pitch-roll[i],limit=.646-.17*swing[i]-.26*smooth(collapse/.018);
   if(pass<4){
    roll[i]=clamp(roll[i]+Math.max(0,angle-limit)-Math.max(0,-.70-angle),-.49,.87+.42*smooth(collapse/.08));
    continue;
   }
   b.leg.quaternion.setFromUnitVectors(b.knee.position.clone().normalize(),upper.normalize());
   const q=new Quaternion().setFromUnitVectors(b.foot.position.clone().normalize(),lower.normalize());
   b.knee.quaternion.copy(b.leg.quaternion).invert().multiply(q);
   b.foot.quaternion.copy(q).invert();b.foot.rotateX(roll[i]);
   data.roll=roll[i];data.width=.076*S;data.swing=swing[i];
   data.plant=swing[i]<1e-9&&!collapse;
   data.load=collapse?0:.5+(i?-.5:.5)*transfer;
  }
 }
 f.support=targets;
}
