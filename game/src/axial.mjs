// Reversible axial pose. The chest remains the contact reference for the
// breastplate and weapon solvers. Below it, the belt and back counterrotate.
import {BufferAttribute,BufferGeometry,Group,Vector3,Quaternion,Euler} from 'three';
const V=(...v)=>new Vector3(...v),Q=()=>new Quaternion();
const sat=x=>Math.max(0,Math.min(x,1));
const ramp=(x,a,b)=>{const u=sat((x-a)/(b-a));return u*u*(3-2*u)};
const rot=(x,y,z)=>Q().setFromEuler(new Euler(x,y,z,'YXZ'));
const slices=new WeakMap();
function splitShell(mesh,S){
 // SD has a single indexed garment. Split only disconnected islands at
 // seams, never a triangle. Reuse the resulting geometry for all instances.
 const src=mesh.geometry;
 if(slices.has(src))return slices.get(src);
 const v=src.attributes.position,I=src.index.array;
 const p=Int32Array.from({length:v.count},(_,i)=>i);
 const root=i=>p[i]===i?i:p[i]=root(p[i]);
 for(let k=0;k<I.length;k+=3){
  p[root(I[k+1])]=root(I[k]);
  p[root(I[k+2])]=root(I[k]);
 }
 // Flat caps duplicate positions to obtain different normals. Weld
 // these in the connectivity map only, so they move with their walls.
 const points=new Map();
 for(let i=0;i<v.count;i++){
  const key=[v.getX(i),v.getY(i),v.getZ(i)].join(',');
  if(points.has(key))p[root(i)]=root(points.get(key));else points.set(key,i);
 }
 const top=new Map(),groups=[[],[],[]];
 for(let i=0;i<v.count;i++){
  const id=root(i);top.set(id,Math.max(top.get(id)??-Infinity,v.getY(i)/S));
 }
 for(let k=0;k<I.length;k+=3){
  const y=top.get(root(I[k]));
  groups[y<.06?0:y<.17?1:2].push(I[k],I[k+1],I[k+2]);
 }
 const result=groups.map(indices=>{
  // Keep bounds and floor queries restricted to this part.
  const g=new BufferGeometry(),refs=[...new Set(indices)];
  const local=new Map(refs.map((id,i)=>[id,i]));
  for(const [name,a] of Object.entries(src.attributes)){
   const values=new a.array.constructor(a.itemSize*refs.length);
   for(let i=0;i<refs.length;i++){
    const start=refs[i]*a.itemSize;
    values.set(a.array.subarray(start,start+a.itemSize),i*a.itemSize);
   }
   g.setAttribute(name,new BufferAttribute(values,a.itemSize,a.normalized));
  }
  g.setIndex(indices.map(i=>local.get(i)));return g;
 });
 slices.set(src,result);return result;
}
function initialize(f){
 const j=f.joints,S=f.scale,a={};
 function point(name,parent,x=0,y=0,z=0){
  const v=new Group();v.name=name;v.position.set(x*S,y*S,z*S);
  parent.add(v);a[name]=v;return v;
 }
 const pelvis=point('pelvis',j.torso),lumbar=point('lumbar',j.torso,0,.075);
 point('chest',j.torso,0,.25);
 point('leftScapula',j.torso,.068,.32,-.018);
 point('rightScapula',j.torso,-.068,.32,-.018);
 // Face meshes have fixed pupils. Use the midpoint of the eyes and
 // the head's local forward ray, not separate ocular rotations.
 const eyeY=f.hd?.116:.106,eyeZ=f.hd?.060:.074;
 point('eye',j.head,0,eyeY,eyeZ);
 point('look',j.head,0,eyeY,eyeZ+.221);
 if(f.hd){
  const bones=f.hd.skeleton.bones;
  for(const [id,pivot] of [[0,pelvis],[1,lumbar],[5,a.leftScapula],[13,a.rightScapula]]){
   const bone=bones[id];bone.position.sub(pivot.position);pivot.add(bone);
  }
 }else{
  const mesh=j.torso.children.find(o=>o.isMesh);
  const [belt,waist,chest]=splitShell(mesh,S);
  mesh.geometry=chest;
  for(const [p,g] of [[pelvis,belt],[lumbar,waist]]){
   const part=mesh.clone();part.geometry=g;part.name=p.name+'-shell';
   part.position.copy(p.position).negate();p.add(part);
  }
 }
 return f.axial=a;
}

// Unit-inertia angular impulse. Solve q'' + 2*zeta*w*q' + w²*q = 0
// analytically for each blow. Greater co-contraction increases stiffness
// and damping. Absolute time makes pause, seeks and frame skips equivalent.
export function response(age,impulse,activation){
 if(age<=0)return {angle:0,speed:0,torque:0};
 const u=sat(activation),w=13+12*u,d=(.52+.29*u)*w,k=Math.sqrt(w*w-d*d);
 const e=impulse*Math.exp(-d*age);
 const angle=e*Math.sin(k*age)/k,speed=e*Math.cos(k*age)-d*angle;
 return {angle,speed,torque:-w*w*angle-2*d*speed};
}
export function articulate(f,o,t,beats,side){
 if(f.type!=='r')return;
 const a=f.axial||initialize(f),j=f.joints,S=f.scale;
 const {phase=0,gait=0,load=0,guard=0,hit=0,brace=0,collapse=0,exert=0}=o;
 const swing=Math.sin(2*Math.PI*phase)*gait;
 const live=1-collapse;
 let give=0,torque=0,activation=.12+.16*guard+.12*gait+.23*load+.28*hit+.29*brace+.5*exert;
 let contact=0;
 for(const e of beats){
  const d=t-e.at;if(d<-.43||d>1.05||e.kind==='feint'||e.kind==='dodge')continue;
  const own=e.side===side,braced=!own&&(e.kind==='shield'||e.kind==='parry');
  const strength=e.kind==='drive'?.94:own?.77:braced?.86:.29;
  const u=ramp(d,-.34,-.035)*(1-ramp(d,e.duration||.1,(e.duration||.1)+.24));
  activation=Math.max(activation,strength*u);
  const lead=e.kind==='drive'?-.36:-.22;
  const hold=e.kind==='finish'?.24:e.style==='ram'?.15:(e.duration||.104);
  contact=Math.max(contact,ramp(d,lead,e.kind==='drive'?-.29:-.075)*(1-ramp(d,hold,hold+.18)));
  const r=response(d,(e.power||.6)*(own?.84:1.96),strength);
  give+=r.angle;torque+=r.torque;
 }
 a.activation=sat(activation)*live;
 a.torque=torque*live;
 // The chest yields under load. Leave the cuirass frame intact while in
 // contact; the remaining travel is taken by the lumbar joint and belt.
 const pitch=j.torso.rotation.x,yaw=j.torso.rotation.y,roll=j.torso.rotation.z;
 j.torso.rotation.x-=give*(1-contact)*live;
 const bend=(.55*pitch+give)*live,twist=(.66*yaw+.095*swing-(o.hipYaw||0))*live;
 a.pelvis.quaternion.copy(rot(-bend,-twist,-.65*roll*live));
 a.lumbar.quaternion.copy(rot(-.46*bend,-.44*twist,-.36*roll*live));
 a.lumbar.position.set(.008*roll,.075,-.016*bend).multiplyScalar(S);
 for(const [s,sign] of [['left',1],['right',-1]]){
  const arm=j[s+'Arm'],blade=a[s+'Scapula'];
  const reach=V(0,-1,0).applyQuaternion(arm.quaternion);
  const protract=(reach.z*.024+.005*guard-.007*load)*live;
  const rise=(.019*(1+reach.y)+.007*brace+.005*exert)*live;
  const slide=1-contact;
  blade.position.set(sign*(.068+protract*.26),.32+rise*.61,-.018+protract*.59).multiplyScalar(S);
  blade.rotation.set(0,-sign*protract*4,sign*rise*6);
  arm.position.set(sign*(.167-.13*protract*slide),.310+rise*slide,protract*slide).multiplyScalar(S);
 }
}
const tracks=new WeakMap();
// The head landmarks do not depend on the neck rotations. Bake those
// landmarks once at <=12 Hz before the first sample of the duel. Stop
// before fall support calculations and never invoke the full duel solver.
export function prepareGaze(paths,final,A,B,perform){
 if(tracks.has(paths))return;
 const n=Math.max(1,Math.floor(final*12)),raw=[];
 for(let i=0;i<=n;i++){
  perform(i*final/n);
  const d=B.joints.head.getWorldPosition(V()).sub(A.joints.head.getWorldPosition(V()));
  const x=Math.max(.26,d.x),dist=Math.hypot(x,d.z);
  const yaw=Math.atan2(-d.z,x),pitch=Math.atan2(-d.y,dist);
  raw.push([yaw,pitch]);
 }
 // Low pass at the sample rate followed by a cubic B-spline. A sharp
 // change of guard or direction cannot introduce one-frame neck snaps.
 const clamp=i=>Math.max(0,Math.min(n,i));
 const samples=raw.map((_,i)=>[0,1].map(k=>{
  const val=j=>raw[clamp(i+j)][k];
  return (val(-2)+4*val(-1)+8*val(0)+4*val(1)+val(2))/18;
 }));
 tracks.set(paths,t=>{
  const u=Math.min(n,Math.max(0,t*n/final)),i=Math.floor(u),v=u-i,h=1-v;
  return [0,1].map(k=>{
   const val=j=>samples[clamp(i+j)][k];
   return (val(-1)*h**3+val(0)*(4-6*v*v+3*v**3)+
    val(1)*(4-6*h*h+3*h**3)+val(2)*v**3)/6;
  });
 });
}
export function watch(A,B,t,final,paths){
 const aim=tracks.get(paths);
 if(!aim)return;
 const [yaw,pitch]=aim(t);
 for(const f of [A,B]){
  if(!f.axial)continue;
  const j=f.joints;
  const fade=ramp(t-final,.005,.70),down=f===A?.51*fade:0;
  const q=rot((1-fade)*(f===A?pitch:-pitch)+down,(1-fade)*yaw,0);
  j.head.quaternion.copy(j.torso.quaternion).invert().multiply(q);
 }
}
