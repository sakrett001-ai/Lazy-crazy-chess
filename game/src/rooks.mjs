// The board never imports or decodes these meshes at startup. Three uses
// the game joints as parents for the 21 bind-pose transforms of each suit.
import * as T from 'three';
import {celMaterial} from './cel.mjs';
import {dressGear} from './gear.mjs';

export function unpackRooks(buffer){
 const bytes=new Uint8Array(buffer),data=new DataView(buffer);
 let at=4;
 if(String.fromCharCode(...bytes.subarray(0,4))!=='LC07')throw Error('Unknown rig');
 function uint(){const value=data.getUint32(at,true);at+=4;return value}
 function read(rows,cols,Type){
  const stride=Type.BYTES_PER_ELEMENT*cols;
  if(at+rows*stride>bytes.length)throw Error('Missing mesh data');
  const out=new Type(rows*cols),raw=new Uint8Array(out.buffer);
  for(let i=0;i<stride;i++)for(let j=i;j<raw.length;j+=stride)raw[j]=bytes[at++];
  for(let i=cols;i<out.length;i++)out[i]+=out[i-cols];
  return out;
 }
 function actor(n,m){
  if(uint()!==n||uint()!==m)throw Error('Wrong suit revision');
  const pivots=Array.from({length:21},()=>{
   const p=new T.Vector3(...[0,4,8].map(i=>data.getFloat32(at+i,true)));
   if(!(p.length()<3))throw Error('Bad joint');
   at+=12;return p;
  });
  const pos=Float32Array.from(read(n,3,Int16Array),x=>x*.0001);
  const normals=read(n,3,Int8Array),albedo=read(n,4,Uint8Array);
  const rgba=Float32Array.from(albedo,(x,i)=>i%4===3?x/255:(x/255)**2);
  const joints=read(n,4,Uint8Array),weights=read(n,4,Uint8Array);
  const indices=read(m*3,1,Uint32Array);
  for(let i=0;i<indices.length;i++)if(indices[i]>=n)throw Error('Bad triangle');
  for(let i=0;i<joints.length;i+=4){
   let w=0;
   for(let j=i;j<i+4;j++){
    if(joints[j]>=21)throw Error('Unknown joint');
    w+=weights[j];
   }
   if(w!==255)throw Error('Bad skin weights');
  }
  // The two closed palm islands have already been removed. Reuse their
  // otherwise unused palette slots for graduated forearm twist. Preserve
  // imported weights near the elbow, including the rigid elbow cap.
  for(const i of [7,15]){
   const a=pivots[i],d=pivots[i+1].clone().sub(a);
   d.multiplyScalar(1/d.lengthSq());
   for(let k=0;k<n;k++){
    const base=4*k,r=3*k;
    if(joints[base]!==i)continue;
    const u=(pos[r]-a.x)*d.x+(pos[r+1]-a.y)*d.y+(pos[r+2]-a.z)*d.z;
    if(u<=.40)continue;
    let slot=base+3;while(slot>base&&weights[slot])slot--;
    if(slot===base)continue;
    const w=Math.min(1,(u-.40)/.50);
    const amount=Math.round(weights[base]*w*w*(3-2*w));
    joints[slot]=i+1;weights[slot]=amount;weights[base]-=amount;
   }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(pos,3));
  geo.setAttribute('normal',new T.BufferAttribute(normals,3,true));
  geo.setAttribute('color',new T.BufferAttribute(rgba,4));
  geo.setAttribute('skinIndex',new T.BufferAttribute(joints,4));
  geo.setAttribute('skinWeight',new T.BufferAttribute(weights,4,true));
  geo.setIndex(new T.BufferAttribute(indices,1));
  return {geo,pivots};
 }
 const result={w:actor(110492,201388),b:actor(152156,274730)};
 if(at!==bytes.length)throw Error('Unexpected payload');
 return result;
}

export async function loadRooks(){
 const inline=document.getElementById('rook-pack');
 const source=inline?new Blob([Uint8Array.from(atob(inline.textContent),c=>c.charCodeAt(0))]).stream():
   (await fetch('assets/rooks.bin.gz')).body;
 if(!source)throw Error('Missing pack');
 const stream=source.pipeThrough(new DecompressionStream('gzip')).getReader();
 const dest=new Uint8Array(11229548);
 let used=0;
 try{
  for(;;){
   const {done,value}=await stream.read();if(done)break;
   dest.set(value,used);used+=value.length;
  }
 }finally{await stream.cancel()}
 if(used!==dest.length)throw Error('Incomplete pack');
 return unpackRooks(dest.buffer);
}

const V=(...p)=>new T.Vector3(...p);
// Align in the joint frame, avoiding a second IK pass or a second animation
// clock. Both the live fingers and the falling hammer retain their own rigs.
export function dressRook(f,asset){
 if(f.type!=='r'||f.hd)throw Error('Expected a fresh rook');
 const {geo,pivots:p}=asset,j=f.joints,mat=celMaterial();
 const bones=[],inverse=[];
 function bone(i,parent,offset=V(),s=.53){
  const b=new T.Bone();b.name='suit-'+i;
  b.position.copy(offset);b.scale.setScalar(s);
  bones[i]=b;inverse[i]=new T.Matrix4().makeTranslation(-p[i].x,-p[i].y,-p[i].z);
  parent.add(b);return b;
 }
 function limb(i,parent,tip,length,thickness,bind=i){
  const src=p[bind+1].clone().sub(p[bind]),dst=tip.position.clone();
  const b=bone(i,parent,V(),thickness);
  if(bind!==i)inverse[i].copy(inverse[bind]);
  const ratio=(length||dst.length())/(src.length()*thickness);
  // Only stretch the longitudinal component of a sleeve or leg.
  const axis=src.normalize(),r=ratio-1;
  const {x,y,z}=axis;
  const along=new T.Matrix4().set(1+r*x*x,r*x*y,r*x*z,0,r*y*x,1+r*y*y,r*y*z,0,r*z*x,r*z*y,1+r*z*z,0,0,0,0,1);
  b.quaternion.setFromUnitVectors(axis,dst.normalize());
  b.updateMatrix();b.matrix.multiply(along);b.matrixAutoUpdate=false;
 }
 const k=j.head.position.y/(p[3].y-p[0].y);
 for(const i of [0,1,2,3,5,13])bone(i,j.torso,p[i].clone().sub(p[0]).multiplyScalar(k),k);
 bone(4,j.head,p[4].clone().sub(p[3]).multiplyScalar(k),.59);
 for(const [side,base] of [['left',6],['right',14]]){
  const arm=j[side+'Arm'],fore=j[side+'Fore'],hand=base===6?j.guard:j.weapon;
  const leg=j[side+'Leg'],shin=j[side+'Shin'],foot=j[side+'Foot'];
  limb(base,arm,fore,null,.51);
  limb(base+1,fore,hand,hand.position.length()-.027,.48);
  const roll=new T.Group();roll.name=side+'Roll';fore.add(roll);j[roll.name]=roll;
  limb(base+2,roll,hand,hand.position.length()-.027,.48,base+1);
  bone(base+3,arm,p[base+3].clone().sub(p[base]).multiplyScalar(k),k);
  limb(base+4,leg,shin,null,.53);
  limb(base+5,shin,foot,null,.53);
  const boot=bone(base+6,foot,V(),.53);
  boot.scale.y=.05*f.scale/p[base+6].y;
 }
 const body=new T.SkinnedMesh(geo,mat);
 body.name=f.color==='w'?'Ivory':'Onyx';
 body.frustumCulled=false;body.boundingSphere=new T.Sphere(V(0,.5,0),1.1);
 body.receiveShadow=body.castShadow=true;
 body.bind(new T.Skeleton(bones,inverse),new T.Matrix4());
 // The palm meshes, all 30 finger links and both leather straps stay live.
 for(const o of [j.torso,j.head,...['left','right'].flatMap(s=>['Arm','Fore','Leg','Shin','Foot'].map(a=>j[s+a]))])
  o.children.filter(m=>m.isMesh).forEach(m=>m.visible=false);
 const glove=celMaterial(true);
 f.root.traverseVisible(m=>{if(m.isMesh)m.material=glove;});
 dressGear(f,mat);
 f.root.add(body);f.hd=body;body.userData.floor=suitFloor;
 return f;
}

// Exact world-space Y minimum of a posed suit. Avoid bind-pose vertices
// during the fall. Only the scalar height is needed, no GPU readback.
export function suitFloor(body){
 const {position,skinIndex,skinWeight}=body.geometry.attributes;
 const {bones,boneInverses}=body.skeleton;
 const m=new T.Matrix4(),rows=new Float64Array(4*bones.length);
 for(let i=0;i<bones.length;i++){
  const e=m.multiplyMatrices(bones[i].matrixWorld,boneInverses[i]).elements;
  for(let j=0;j<4;j++)rows[4*i+j]=e[4*j+1];
 }
 const v=position.array,b=skinIndex.array,w=skinWeight.array;
 let low=Infinity;
 for(let i=0,k=0;i<v.length;i+=3,k+=4){
  let y=0;
  for(let j=k;j<k+4;j++)if(w[j]){
   const h=b[j]*4;
   y+=w[j]*(rows[h]*v[i]+rows[h+1]*v[i+1]+rows[h+2]*v[i+2]+rows[h+3]);
  }
  low=Math.min(low,y);
 }
 return low/255;
}
