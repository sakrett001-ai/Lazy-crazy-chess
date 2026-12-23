// The game and the offline recorder share the same clock. A short accent
// on impact preserves the build-up and release on either side of a blow.
// Durations are in seconds. Manual frame stepping stays in simulation time.
const ramps=[
 // Ramp start relative to a five-square entry, new speed, blend duration
 [.37,1.15,.47],[1.132,.71,.07],[1.24,1.07,.16],
 [1.945,.64,.08],[2.12,.96,.21],[2.56,1.24,.31],
 [2.906,.70,.065],[3.03,1.16,.23],
 [3.66,.84,.062],[3.796,1.27,.18],[4.29,.74,.065],
 [4.432,1.12,.2],[5.01,.94,.19],[5.70,.78,.24],
 [6.061,1.19,.30],[6.45,.69,.067],[6.597,1.16,.14],
 [6.987,.79,.15],[7.183,1.25,.10],[7.344,.39,.076],
 [7.484,.98,.23],[8.061,1.0,.22]
];
function rate(u){
 let v=.94;
 for(const [start,next,duration] of ramps){
  if(u<start)break;
  if(u<start+duration){
   const k=(u-start)/duration;
   return v+(next-v)*k*k*(3-2*k);
  }
  v=next;
 }
 return v;
}
export function battleStep(t,dt,finish){
 const steps=Math.max(1,Math.ceil(dt*240)),h=dt/steps;
 for(let i=0;i<steps;i++){
  const u=t-finish+7.405;
  t+=h*rate(u+.5*h*rate(u));
 }
 return t;
}
export function battleTicks(duration,fps){
 // The seek control reserves the last millisecond for exitFight.
 const lastTick=Math.floor((duration-.001)/duration*10000);
 const ticks=[];
 for(let t=0;t<duration-.001;t=battleStep(t,1/fps,duration-1.35)){
  ticks.push(Math.min(lastTick,Math.round(t/duration*10000)));
 }
 return ticks;
}
