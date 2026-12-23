// A quiet step, a charge and a knight's jump share board coordinates. Turning
// is bounded separately from stride. Retreating pieces can take a backstep.
const pi=Math.PI;
export const duration=(from,to)=>.43+.198*Math.hypot(to[1]-from[1],to.charCodeAt(0)-from.charCodeAt(0));
export function heading(dx,dz,color,u){
 const home=color==='w'?pi:0,route=Math.atan2(dx,dz);
 let angle=Math.atan2(Math.sin(route-home),Math.cos(route-home));
 if(Math.abs(angle)>pi/2+1e-5)angle-=Math.sign(angle)*pi;
 const seconds=.43+.198*Math.hypot(dx,dz);
 // sin² has peak derivatives pi and 2*pi² over the normalized move.
 const maxTurn=Math.min(1.48,1.68*seconds,2.45*seconds*seconds);
 const turn=Math.min(maxTurn,Math.max(-maxTurn,angle))*Math.sin(pi*u)**2;
 return {yaw:home+turn,step:route-home-turn};
}
