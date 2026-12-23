// All angles stay on one side of the line between the two rooks.
// Anchor the camera in board space so neither recoil nor gait drags it.
// Cuts are timed relative to contact, not to the length of the approach.
const sat=x=>Math.max(0,Math.min(1,x));
const S=x=>{const v=sat(x);return v*v*(3-2*v)};
const mix=(x,y,t)=>x+(y-x)*t;
export function combatCamera(t,plan,aspect){
 const u=t-plan.finish+7.405,phase=(a,b)=>S((u-a)/(b-a));
 let x,y,z=0,yaw,distance,lift,shot;
 if(u<1.51){
  const k=phase(-.35,1.18),start=plan.finish-7.405;
  const wide=sat(start/.365);
  // Keep the raised hammer and both soles in frame on the last step.
  const rise=phase(.26,.96);
  x=mix(-.37-.15*wide,.017,k);y=.646+.087*rise;yaw=mix(-.148,-.03,k);lift=.012+.127*(1-phase(.028,.94));
  distance=mix(3.34+.19*wide,3.017,k)+.111*rise;shot='approach';
 }else if(u<2.52){
  const k=phase(1.5,2.73);
  x=mix(.04,-.015,k);y=.796;yaw=mix(.34,.10,k);lift=-.044;
  distance=2.23-.17*k;shot='disarm';
 }else if(u<3.37){
  const k=phase(2.52,3.4);
  x=.06-.23*k;y=.56;yaw=-.38+.25*k;lift=.058;
  distance=2.555;shot='ram';
 }else if(u<4.73){
  const k=phase(3.27,4.8);
  x=-.258-.092*k;y=.724;z=.024;yaw=-.425-.163*k;lift=.56-.13*k;
  distance=1.54-.09*k;shot='elbows';
 }else if(u<6.155){
  const k=phase(5.0,5.94);
  x=-.31-.388*k;y=.505;yaw=.03+.095*k;lift=.009;
  distance=2.452-.059*k;shot='shove';
 }else if(u<6.93){
  const k=phase(6.16,7.00);
  x=-.565+.43*k;y=.637;yaw=-.26-.11*k;lift=-.05;
  distance=2.17+.17*k;shot='riposte';
 }else if(u<7.578){
  const k=phase(6.93,7.57);
  x=.072+.044*k;y=.896-.126*k;z=.01;yaw=-.61+.11*k;lift=-.04;
  distance=2.44-.33*k;shot='finish';
 }else{
  const k=phase(7.58,8.65);
  x=.418+.046*k;y=.553-.088*k;yaw=-.151-.104*k;lift=.043;
  distance=2.843-.064*k;shot='settle';
 }
 // The first shock travels away from the strike then damps, once.
 // Do not lock the view to a vibrating shield or to the free hammer.
 for(const e of plan.events){
  const d=t-e.at;
  if(d<0||d>=.19||(!e.style&&e.kind!=='fall'))continue;
  const w=e.power*(e.kind==='finish'?1.32:e.kind==='elbow'?.54:.92);
  const push=w*S(d/.029)*(1-S((d-.029)/.161));
  x+=e.side*.030*push;y-=.016*push;distance+=.048*push;
 }
 distance*=Math.max(1,1.64/aspect);
 return {shot,x,y,z,yaw,distance,lift};
}
