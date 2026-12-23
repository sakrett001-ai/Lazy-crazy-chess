// Dynamic Grip's Kelvin–Coulomb contacts in the hammer frame. SI units.
// Two coordinates while held: translation along +Y toward the hammer head
// and twist around +Y. The free body solver takes over at releaseTime.
// This is an actuator model for a game, not a measurement of a human hand.
const M=2.7, I=.047, R=.02754, PULSE=.08, END=2, CAP=1.7;
// Effective synthetic loads in the hand frame. The shield impulse is
// distributed over the contact and recoil. Gravity projects against +Y.
const AXIAL=.70, ARM=.0055, G=-6.28;
const clamp=x=>Math.max(0,Math.min(1,x));
// Centre along shaft, width, normal stiffness, preload (m), relief
// under transverse shock (1/N), response time (s). The thumb and palm
// oppose the four flexors. The nominal summed load is 152 N on each side.
// Contact centres match the articulated gauntlet at a 1.70 m board scale.
const pads=[
 [ .058,.024,20000,.0032,.00074,.026], // thumb
 [ .033,.020,15200,.0025,.00099,.019], // index
 [ .011,.022,16000,.0030,.00080,.025], // middle
 [-.011,.021,16400,.0025,.00108,.020], // ring
 [-.033,.018,12500,.0020,.00142,.016], // little
 [-.012,.071,27500,.0032,.00060,.032]  // palm
];
const N=pads.length;
const labels=['held','sliding','recovered','released','no_contact'];
// Analytical CDF of a normalised sin² pulse: the impulse is independent
// of integration step, including a partial last step.
function cdf(t){
 if(t>=PULSE)return 1;
 const x=t/PULSE;
 return x-Math.sin(2*Math.PI*x)/(2*Math.PI);
}
export function simulateGrip({impulse,squeeze=1,dt=.0005,mu=.52,handle=.196,
 axial=AXIAL,arm=ARM,gravity=G,fingerStrength=[1,1,1,1,1]}={}){
 if(!Array.isArray(fingerStrength)||fingerStrength.length!==5||
    ![...fingerStrength].every(x=>Number.isFinite(x)&&x>=0&&x<=2))
  throw RangeError('Expected five finite finger strengths in [0,2]');
 for(const [v,lo,hi] of [[impulse,0,200],[squeeze,0,2],[dt,.00005,.001],
  [mu,0,1.5],[handle,.05,.5],[axial,0,1],[arm,-.10,.10],[gravity,-9.81,9.81]])
  if(!Number.isFinite(v)||v<lo||v>hi)throw RangeError('Invalid hammer grip parameter');
 // The load-bearing grip ends 196 mm below the palm centre. The smooth
 // tail beyond this patch slides through the opening hand. The wrist IK
 // clears it after separation. There is no hook or soft-tissue model.
 const steps=Math.ceil(END/dt);dt=END/steps;
 const frameSize=19,frames=new Float64Array((steps+1)*frameSize);
 const zero=()=>new Float64Array(N);
 const normal=zero(),overlap=zero(),relief=zero(),ez=zero(),ec=zero(),path=zero();
 const preload=[...fingerStrength,1].map(x=>Math.min(CAP,squeeze*x));
 const curl=preload.map(x=>x?1:0),nominal=pads.map(p=>p[2]*p[3]);
 const decay=pads.map(p=>1-Math.exp(-dt/p[5]));
 const bend=pads.map(p=>1-Math.exp(-dt/(p[5]*1.1)));
 let z=0,theta=0,v=0,w=0,peakSlip=0,maxViolation=0,plasticWork=0;
 let firstSlipTime=null,releaseTime=null,recoveryTime=null,lossIndex=-1;
 let lastSlide=-Infinity;
 for(let k=0;k<=steps;k++){
  const t=k*dt,j=k*frameSize;
  const impact=impulse*(cdf(t+dt)-cdf(t))/dt;
  let flexors=0,opposition=0;
  for(let i=0;i<N;i++){
   const [pos,width]=pads[i];
   const lo=Math.max(pos-width*.5,z-handle),hi=Math.min(pos+width*.5,z+.58);
   overlap[i]=clamp((hi-lo)/width);
   normal[i]=nominal[i]*Math.max(0,preload[i]-relief[i])*overlap[i];
   if(i===0||i===5)opposition+=normal[i];else flexors+=normal[i];
  }
  // No artificial clamp when either side has run out of contact area.
  const supported=Math.min(flexors,opposition);
  if(supported<=1e-10&&lossIndex<0){
   lossIndex=k;if(k>0)releaseTime=t;
  }
  const lost=lossIndex>=0;
  let resistance=0,torque=0,sliding=false;
  for(let i=0;i<N;i++){
   const unload=pads[i][4];
   // First-order yield of the spring preload from the shock at the head.
   relief[i]+=(impact*unload-relief[i])*decay[i];
   const n=lost?0:normal[i]*supported/(i===0||i===5?opposition:flexors);
   frames[j+5+i]=n;
   if(i<5){
    // The articulated glove compresses padding from .82 to 1. Before
    // contact is lost, relief must not make the fingers leave the shaft.
    const target=n ? .82+.18*clamp(n/nominal[i]) : 0;
    if(k)curl[i]+=(target-curl[i])*bend[i];else curl[i]=target;
    frames[j+11+i]=curl[i];
   }
   if(!n){ez[i]=ec[i]=0;continue}
   const cap=mu*n,scale=nominal[i]*overlap[i],stiff=290*scale,damping=1.28*scale;
   // Equilibrate the initial elastic preload against axial weight, only
   // up to available static support. Do not count that strain as slip.
   if(!k)ez[i]=Math.max(-cap,Math.min(cap,M*gravity*n/(2*supported)))/stiff;
   const trialZ=ez[i]+dt*v,trialC=ec[i]+dt*R*w;
   const fz=stiff*trialZ+damping*v,fc=stiff*trialC+damping*R*w;
   const len=Math.hypot(fz,fc),factor=len>cap?cap/len:1;
   const axialForce=factor*fz,tangentialForce=factor*fc;
   if(len>cap+1e-8)sliding=true;
   // A shared friction disk. Damping sees elastic rate only.
   const dz=(fz-axialForce)/(stiff+damping/dt);
   const dc=(fc-tangentialForce)/(stiff+damping/dt);
   ez[i]=trialZ-dz;ec[i]=trialC-dc;
   path[i]+=Math.hypot(dz,dc);
   plasticWork+=axialForce*dz+tangentialForce*dc;
   resistance+=axialForce;torque+=R*tangentialForce;
   maxViolation=Math.max(maxViolation,Math.hypot(axialForce,tangentialForce)-cap);
  }
  if(sliding){firstSlipTime??=t;lastSlide=t;recoveryTime=null}
  if(!lost&&firstSlipTime!==null&&t-lastSlide>=.05)recoveryTime??=t;
  frames[j]=z;frames[j+1]=theta;frames[j+2]=v;frames[j+3]=w;
  frames[j+4]=lost?(lossIndex?3:4):recoveryTime!==null?2:firstSlipTime!==null?1:0;
  frames[j+16]=resistance;frames[j+17]=torque;frames[j+18]=impact;
  peakSlip=Math.max(peakSlip,Math.abs(z));
  if(!lost&&k<steps){
   v+=dt*((impact*axial-resistance)/M+gravity);
   w+=dt*(impact*arm-torque)/I;
   z+=dt*v;theta+=dt*w;
  }
 }
 // Fixed-step history allows deterministic seek, pause, slow motion and
 // replay. After separation positions and velocities are the launch state.
 function sample(t){
  if(!Number.isFinite(t))throw RangeError('Expected finite sample time');
  const u=Math.min(steps,Math.max(0,t/dt)),a=Math.floor(u+1e-10),b=Math.min(steps,a+1);
  const j=a*frameSize,k=b*frameSize,s=Math.max(0,u-a);
  const at=i=>frames[j+i]*(1-s)+frames[k+i]*s;
  return {slip:at(0),twist:at(1),velocity:at(2),omega:at(3),state:labels[frames[j+4]],
   forces:[at(5),at(6),at(7),at(8),at(9)],palmForce:at(10),
   curls:[at(11),at(12),at(13),at(14),at(15)],
   resistance:at(16),torque:at(17),impact:at(18)};
 }
 return {sample,releaseTime,firstSlipTime,recoveryTime,peakSlip,plasticPath:Math.max(...path),
  maxViolation,plasticWork,dt,parameters:{impulse,squeeze,mu,handle,axial,arm,gravity,
   fingerStrength:[...fingerStrength],duration:END,
   radius:R,mass:M,inertia:I,pulse:PULSE,physiology_validated:false}};
}
