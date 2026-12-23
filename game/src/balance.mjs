// Gravity projection on the level board. Distances in squares, masses in kg.
// This is a static diagnostic, not a dynamic margin of stability or a CoP.
// https://pmc.ncbi.nlm.nih.gov/articles/PMC10842449/
import {Vector3} from 'three';
import {MASS,METRES} from './flight.mjs';
import {HEEL,TOP} from './hammer-shape.mjs';

const V=(...a)=>new Vector3(...a);
const world=o=>o.getWorldPosition(V());
const mix=(a,b,u)=>a.clone().lerp(b,u);
const flat=v=>V(v.x,0,v.z);
const turn=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
const clamp=x=>Math.max(0,Math.min(1,x));

// Fractions of body mass and proximal-to-distal arm/leg centre distances,
// table 1, de Leva model as reported in doi:10.3390/s17010075.
// https://pmc.ncbi.nlm.nih.gov/articles/PMC5298648/
// Neck, trunk, grips and shoes use landmarks on the game model. Armour is
// distributed over the corresponding segments. Its masses and the shield
// are design parameters. In the demo the shove is 128 kg vs 119 kg.
export function bodyCenter(f,armed=f.joints.hammer.parent===f.joints.weapon){
 const j=f.joints,S=f.scale,body=f.color==='w'?80.3:92,a=f.axial;
 const center=V();
 let mass=0;
 function add(p,percent,kit=0){
  const m=percent*.01*body+kit;
  center.addScaledVector(p,m);
  mass+=m;
 }
 const hip=mix(world(j.leftLeg),world(j.rightLeg),.5);
 add(j.head.localToWorld(V(0,.061,.012).multiplyScalar(S)),6.94);
 add(j.torso.localToWorld(V(0,.253*S,0)),15.96,8);
 // Lumbar flexion carries the midsection, while the lower anchor follows
 // the hip midpoint and the rotating belt, even during a weight transfer.
 add(a?a.lumbar.localToWorld(V(0,.057*S,0)):j.torso.localToWorld(V(0,.132*S,0)),16.33,4);
 add(mix(hip,(a?.pelvis||j.torso).localToWorld(V(0,.05*S,0)),.5),11.17,3);
 for(const s of ['left','right']){
  const arm=world(j[s+'Arm']),elbow=world(j[s+'Fore']);
  const grip=world(s==='left'?j.guard:j.weapon);
  const thigh=world(j[s+'Leg']),knee=world(j[s+'Shin']),foot=j[s+'Foot'];
  add(mix(arm,elbow,.5772),2.71,1.35);
  // The hand node is a grip, beyond the anatomical wrist.
  const forearm=grip.distanceTo(elbow);
  add(mix(elbow,grip,.4574*(1-.027*S/Math.max(forearm,.027*S))),1.62,.9);
  add(grip,.61,.45);
  add(mix(thigh,knee,.4095),14.16,1.55);
  add(mix(knee,world(foot),.4395),4.33,1.15);
  add(foot.localToWorld(V(0,-.023,.022).multiplyScalar(S)),1.37,.6);
 }
 add(j.shield.localToWorld(V(-.014,-.010,.098).multiplyScalar(S)),0,9);
 // Same three masses and locations as shape() in flight.mjs. A sliding
 // shaft still contributes. A free hammer is no longer part of the body.
 if(armed){
  const y=(2.10*395+.48*(TOP-HEEL)/2-.12*HEEL)*.001*S/MASS;
  add(j.hammer.localToWorld(V(0,y,0)),0,MASS);
 }
 return {center:center.divideScalar(mass),mass,armed};
}

// Monotone chain in XZ, duplicate and collinear points removed.
export function supportHull(points){
 const a=points.map(flat).sort((u,v)=>u.x-v.x||u.z-v.z);
 const p=a.filter((v,i)=>!i||!v.equals(a[i-1]));
 if(p.length<3)return p;
 function half(list){
  const h=[];
  for(const q of list){
   while(h.length>1&&turn(h.at(-2),h.at(-1),q)<=1e-12)h.pop();
   h.push(q);
  }
  h.pop();
  return h;
 }
 return half(p).concat(half(p.reverse()));
}

export function stability(center,hull){
 const ground=flat(center);
 if(!hull.length)return {ground,nearest:null,margin:null,power:0};
 let inside=hull.length>=3,d2=Infinity,nearest=null;
 for(let k=0;k<hull.length;k++){
  const a=hull[k],b=hull[(k+1)%hull.length],edge=b.clone().sub(a);
  if(turn(a,b,ground)<0)inside=false;
  const t=clamp(ground.clone().sub(a).dot(edge)/(edge.lengthSq()||1));
  const q=mix(a,b,t),dist=q.distanceToSquared(ground);
  if(dist<d2){d2=dist;nearest=q;}
 }
 const margin=(inside?1:-1)*Math.sqrt(d2);
 // Optional game response, ramp across an 8 cm band around the edge.
 const u=hull.length<3?0:clamp(.5+margin*METRES/.08);
 return {ground,nearest,margin,power:u*u*(3-2*u)};
}

function soles(f){
 const S=f.scale;
 return ['left','right'].map((s,i)=>{
  const info=f.support?.[i],boot=f.joints[s+'Foot'];
  const sample=(name,z)=>info?f.root.localToWorld(info[name].clone()):
      boot.localToWorld(V(0,-.05,z).multiplyScalar(S));
  const heel=sample('heel',-.047),toe=sample('toe',.107);
  const half=(info?.width??.07*S)*.5;
  const across=V(half,0,0).transformDirection((info?f.root:boot).matrixWorld).multiplyScalar(half);
  const points=[];
  // Heel-off and toe-off cannot claim the support of the entire boot.
  if(info?.plant!==false)for(const p of [heel,toe]){
   if(Math.abs(p.y)*METRES>.004)continue;
   for(const sign of [-1,1])points.push(flat(p.clone().addScaledVector(across,sign)));
  }
  return {heel,toe,points,plant:points.length>0,load:points.length?(info?.load??null):0};
 });
}

export function balance(f,{armed}={}){
 const body=bodyCenter(f,armed),feet=soles(f);
 const hull=supportHull(feet.flatMap(x=>x.points));
 return {...body,feet,hull,...stability(body.center,hull)};
}
