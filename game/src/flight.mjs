import {HEEL,RADIUS,TOP} from './hammer-shape.mjs';
// Free hammer in world SI coordinates. The renderer uses board squares.
// The head, shaft and pommel share a centre of mass. The inertia tensor uses
// the mean of the two transverse moments for an exact free symmetric-top step.
import {Vector3,Quaternion} from 'three';
export const METRES=1.7, MASS=2.7;
const V=(...a)=>new Vector3(...a),Q=()=>new Quaternion();
const Y=V(0,1,0),G=9.81;
function shape(scale){
 const u=METRES*scale*.001;
 const head=2.10,stem=.48,cap=.12;
 const cm=(head*395+stem*(TOP-HEEL)/2-cap*HEEL)*u/MASS;
 const w=138*u,h=157*u,d=284*u,r=RADIUS*u;
 const along=head*(w*w+d*d)/12+stem*r*r/2+.4*cap*r**2;
 const across=head*((w*w+2*h*h+d*d)/24+(395*u-cm)**2)
   +stem*(((TOP+HEEL)*u)**2/12+((TOP-HEEL)*u/2-cm)**2+r*r/4)
   +cap*(.4*r**2+(-HEEL*u-cm)**2);
 const corners=[];
 for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1])
  corners.push(V(x*w/2,395*u-cm+y*h/2,z*d/2));
 // Raised crowns and circular bosses on both cheeks of the hammer.
 for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1]){
  corners.push(V(x*74*u,(395.25+y*21.25)*u-cm,z*18.5*u));
  corners.push(V(x*70*u,(395+y*37)*u-cm,z*37*u));
 }
 // The rounded pommel is supported by a bounding sphere. The shaft is
 // entirely within the convex envelope of the head and this sphere.
 return {cm,along,across,corners,end:V(0,-HEEL*u-cm,0),radius:r};
}
export function flight({position,rotation,axisSpeed,spin,impulse,normal,scale,dt=1/1440,seconds=5}){
 const {cm,along,across,corners,end,radius}=shape(scale);
 const q=rotation.clone().normalize(),axis=Y.clone().applyQuaternion(q);
 const c=position.clone().multiplyScalar(METRES).addScaledVector(axis,cm);
 // Synthetic oblique rebound. The forearm and shield absorb the rest of the
 // collision impulse. The slip and twist velocities come from the grip solver.
 const n=normal.clone().normalize();
 const dir=V(.40,.76,.29).addScaledVector(n,.23).normalize();
 const v=dir.clone().multiplyScalar(.455*impulse/MASS).addScaledVector(axis,axisSpeed);
 const L=axis.clone().multiplyScalar(along*spin)
   .add(V().crossVectors(axis,dir).multiplyScalar(.071*impulse));
 const samples=[],hits=[];
 const invI=x=>x.clone().multiplyScalar(1/across).addScaledVector(axis,x.dot(axis)*(1/along-1/across));
 const speedAt=r=>v.clone().add(invI(L).cross(r));
 const effective=(r,d)=>1/MASS+invI(V().crossVectors(r,d)).cross(r).dot(d);
 const apply=(r,j)=>{v.addScaledVector(j,1/MASS);L.add(V().crossVectors(r,j))};
 function support(){
  const arm=end.clone().applyQuaternion(q);arm.y-=radius;
  for(const a of corners){
   const b=a.clone().applyQuaternion(q);if(b.y<arm.y)arm.copy(b);
  }
  return arm;
 }
 function pack(t){
  samples.push({t,center:c.clone(),quaternion:q.clone(),velocity:v.clone(),omega:invI(L),
   energy:MASS*(.5*v.lengthSq()+G*c.y)+.5*L.dot(invI(L))});
 }
 const first=support();if(c.y+first.y<0)throw Error('Release below floor');
 let quiet=0,settled=false,penetration=0;
 pack(0);
 for(let i=1;i<=Math.ceil(seconds/dt);i++){
  const t=i*dt;
  c.addScaledVector(v,dt);c.y-=.5*G*dt*dt;v.y-=G*dt;
  // Exact free precession around world angular momentum and local axial spin.
  const turn=L.length(),axial=L.dot(axis)*(1/along-1/across);
  if(turn>1e-10)q.premultiply(Q().setFromAxisAngle(L.clone().divideScalar(turn),turn*dt/across));
  q.multiply(Q().setFromAxisAngle(Y,axial*dt)).normalize();axis.copy(Y).applyQuaternion(q);
  const arm=support(),gap=c.y+arm.y;
  if(gap<=0){
   penetration=Math.max(penetration,-gap);c.y-=gap;
   const speed=-speedAt(arm).y;
   if(speed>0){
    // Impulse through the contact point, followed by a Coulomb-limited
    // tangent impulse. Rotational effective mass matters at a corner.
    const j=speed*(speed>.53?1.28:1)/effective(arm,Y);
    apply(arm,V(0,j,0));
    const tangent=speedAt(arm);tangent.y=0;
    const ts=tangent.length();
    if(ts>1e-8){
     tangent.divideScalar(ts);
     apply(arm,tangent.multiplyScalar(-Math.min(.54*j,ts/effective(arm,tangent))));
    }
    if(speed>.68&&(!hits.length||t-hits.at(-1).time>.063)){
     const point=c.clone().add(arm).multiplyScalar(1/METRES);
     hits.push({time:t,x:point.x,y:0,z:point.z,speed,impulse:j});
    }
   }
  }
  if(gap<.0005&&v.length()<.065&&invI(L).length()<.27)quiet++;else quiet=0;
  if(quiet*dt>.073){settled=true;v.setScalar(0);L.setScalar(0);pack(t);break}
  pack(t);
 }
 function sample(t){
  const u=Math.min(samples.length-1,Math.max(0,t/dt)),i=Math.floor(u);
  const a=samples[i],b=samples[Math.min(samples.length-1,i+1)];
  const center=a.center.clone().lerp(b.center,u-i),rotation=a.quaternion.clone().slerp(b.quaternion,u-i);
  const origin=center.clone().addScaledVector(Y.clone().applyQuaternion(rotation),-cm).divideScalar(METRES);
  return {position:origin,rotation,center,velocity:a.velocity.clone(),omega:a.omega.clone()};
 }
 return {sample,hits,settled,penetration,cm,along,across,samples,dt};
}
