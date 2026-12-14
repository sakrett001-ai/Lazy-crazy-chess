import * as THREE from 'three';
import {clone as cloneSkinned} from 'three/addons/utils/SkeletonUtils.js';
import {createBodyRig} from './motion.mjs';
import {createGrounding} from './grounding.mjs';
import {placement,fader} from './actors.mjs';

// Figures modelled in Blender with their own stance and props (the white
// rook: prototypes/white-rook). The stance is a pose of the shared
// 163-bone skeleton; the props stand on the floor in it, held by the hands.
// A figure at rest leaves its props where they stand and its arms follow
// the body's sway; a figure on the move lifts them clear of the ground
// (carry 1) and steps round instead of turning on its soles. Corrective
// shapes of the clothing are driven by the bone rotations, as in Blender.
const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z),Q=()=>new THREE.Quaternion();
// Height the props are carried at above the ground under them (m).
export const CARRY_CLEAR=.12;
// How far out to its side a carried prop goes (m).
export const CARRY_OUT=.08;
const ARMS={R:['upperarm01R','lowerarm01R','wristR'],L:['upperarm01L','lowerarm01L','wristL']};

export function createFigureFactory({gltf,props,rig,ground=null,kind='figure',type}){
 return function createFigure({id,color,grounded=false}){
  const model=cloneSkinned(gltf.scene),holder=new THREE.Group();
  holder.name=id;holder.add(model);
  const bones={},meshes=[];
  model.traverse(o=>{if(o.isBone)bones[o.name]=o;if(o.isMesh){meshes.push(o);o.castShadow=true;o.receiveShadow=true;o.frustumCulled=false;}});
  const rest=Object.values(bones).map(b=>[b,b.position.clone(),b.quaternion.clone()]);
  const restQ=new Map(rest.map(([b,,q])=>[b,q]));
  const restore=()=>{for(const [b,p,q]of rest){b.position.copy(p);b.quaternion.copy(q);}};
  const stance=Object.entries(rig.stance).map(([n,[x,y,z,w]])=>{const b=bones[n];if(!b)throw Error('В модели нет кости '+n);return[b,restQ.get(b).clone().multiply(new THREE.Quaternion(x,y,z,w))];});
  const applyStance=()=>{for(const [b,q]of stance)b.quaternion.copy(q);};
  // Corrective shapes: weight from the bone's rotation off its rest.
  const correctives=Object.entries(rig.correctives).map(([name,c])=>({bone:bones[c.bone],c:c.c,cc:c.cc,targets:meshes.filter(m=>m.morphTargetDictionary&&name in m.morphTargetDictionary).map(m=>[m,m.morphTargetDictionary[name]])}));
  const q=Q();
  function drive(){
   for(const c of correctives){q.copy(restQ.get(c.bone)).invert().multiply(c.bone.quaternion);if(q.w<0){q.x=-q.x;q.y=-q.y;q.z=-q.z;}
    const w=THREE.MathUtils.clamp((q.x*c.c[0]+q.y*c.c[1]+q.z*c.c[2])/c.cc,0,1);for(const [m,i]of c.targets)m.morphTargetInfluences[i]=w;}
  }
  // The stance on the flat, holder at the origin: the props are fixed to
  // the hands as they stand there.
  holder.updateMatrixWorld(true);restore();applyStance();holder.updateMatrixWorld(true);
  const held=[];
  if(props){
   const groups={hammer:[],shield:[]};
   props.scene.updateMatrixWorld(true);
   props.scene.traverse(o=>{if(!o.isMesh)return;const g=o.name.startsWith('hammer')?'hammer':o.name.startsWith('shield')?'shield':null;if(g)groups[g].push(o);});
   for(const [name,list]of Object.entries(groups)){
    if(!list.length)continue;
    const side=rig.props[name]==='wristR'?'R':'L',hand=bones[rig.props[name]],group=new THREE.Group();group.name=name;
    for(const o of list){const c=o.clone(false);o.matrixWorld.decompose(c.position,c.quaternion,c.scale);group.add(c);}
    group.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;meshes.push(o);}});
    // In the stance the prop's vertices are in the model frame; the lowest
    // of them (within 1 cm) are where it meets the floor.
    const low=[];let min=Infinity;const p=V();
    group.updateMatrixWorld(true);
    group.traverse(o=>{if(!o.isMesh)return;const a=o.geometry.attributes.position;for(let i=0;i<a.count;i++){p.fromBufferAttribute(a,i).applyMatrix4(o.matrixWorld);min=Math.min(min,p.y);}});
    group.traverse(o=>{if(!o.isMesh)return;const a=o.geometry.attributes.position;for(let i=0;i<a.count;i+=2){p.fromBufferAttribute(a,i).applyMatrix4(o.matrixWorld);if(p.y<min+.01)low.push(p.clone());}});
    hand.updateMatrixWorld(true);
    const toHand=hand.matrixWorld.clone().invert();
    group.applyMatrix4(toHand);hand.add(group);
    held.push({name,side,group,low:low.map(v=>v.applyMatrix4(toHand)),floor:min});
   }
  }
  // Each arm's wrist in the stance, in the holder's frame: where it rests
  // on its prop while the figure stands.
  const feetRest=Object.fromEntries(['L','R'].map(s=>[s,bones['foot'+s].getWorldPosition(V()).toArray()]));
  const anchor=Object.fromEntries(['L','R'].map(s=>{const w=bones[ARMS[s][2]];return[s,{p:w.getWorldPosition(V()),q:w.getWorldQuaternion(Q())}];}));
  restore();holder.updateMatrixWorld(true);
  const bodyRig=createBodyRig({bones});
  const field=grounded&&ground?ground:null,grounding=createGrounding({bones,holder});
  const legLength=(bodyRig.legs.L.a+bodyRig.legs.L.b+bodyRig.legs.R.a+bodyRig.legs.R.b)/2;
  const place=placement(holder,field),fade=fader(holder);
  function setWorldQ(b,wq){b.quaternion.copy(b.parent.getWorldQuaternion(Q()).invert().multiply(wq)).normalize();b.updateMatrixWorld(true);}
  // Two-bone arm to a wrist target (world): the elbow stays on the side it
  // bends to, the wrist takes the given world rotation.
  function solveArm(side,target,wq){
   const [u,l,w]=ARMS[side].map(n=>bones[n]),S=u.getWorldPosition(V()),E=l.getWorldPosition(V()),W=w.getWorldPosition(V());
   const a=S.distanceTo(E),b=E.distanceTo(W),d=target.clone().sub(S),dist=THREE.MathUtils.clamp(d.length(),Math.abs(a-b)+.01,a+b-.002);d.normalize();
   const pole=E.clone().sub(S);pole.addScaledVector(d,-pole.dot(d));if(pole.lengthSq()<1e-8)pole.set(0,-1,0).addScaledVector(d,d.y);pole.normalize();
   const along=(a*a-b*b+dist*dist)/(2*dist),h=Math.sqrt(Math.max(0,a*a-along*along));
   const E2=S.clone().addScaledVector(d,along).addScaledVector(pole,h),W2=S.clone().addScaledVector(d,dist);
   setWorldQ(u,Q().setFromUnitVectors(E.clone().sub(S).normalize(),E2.clone().sub(S).normalize()).multiply(u.getWorldQuaternion(Q())));
   const E3=l.getWorldPosition(V());
   setWorldQ(l,Q().setFromUnitVectors(w.getWorldPosition(V()).sub(E3).normalize(),W2.clone().sub(E3).normalize()).multiply(l.getWorldQuaternion(Q())));
   setWorldQ(w,wq);
  }
  // Hands on the props (holder in its board place): carry 0 leaves the
  // wrists where they rest in the stance (the props stand still while the
  // body sways); carry 1 takes them with the body, the props lifted
  // CARRY_CLEAR above the ground under them. Either way no prop goes into
  // the ground.
  const groundAt=(x,z)=>field?field.height(x,z):holder.position.y;
  function hands(carry){
   holder.updateMatrixWorld(true);
   for(const s of ['L','R']){
    const w=bones[ARMS[s][2]],now=w.getWorldPosition(V()),nowQ=w.getWorldQuaternion(Q());
    const fixed=anchor[s].p.clone().applyMatrix4(holder.matrixWorld),fixedQ=holder.getWorldQuaternion(Q()).multiply(anchor[s].q);
    const target=fixed.lerp(now,carry),tq=fixedQ.slerp(nowQ,carry);
    // Carried, each prop goes a little out to its side, clear of the legs
    // swinging past it.
    if(carry>0)target.addScaledVector(V(s==='L'?1:-1,0,0).applyQuaternion(holder.getWorldQuaternion(Q())),carry*CARRY_OUT);
    const prop=held.find(h=>h.side===s);
    if(prop){
     // The prop's floor points with the wrist at the target (the rig's
     // object scale, 0.959 for the rook, is in the wrist's world matrix).
     const m=new THREE.Matrix4().compose(target,tq,w.getWorldScale(V())),gap=Math.min(...prop.low.map(p=>{const v=p.clone().applyMatrix4(m);return v.y-groundAt(v.x,v.z);}));
     target.y+=carry*CARRY_CLEAR-gap;
    }
    solveArm(s,target,tq);
   }
  }
  let pose={action:'stance',time:0},carried=0;
  // pose(action,time,layer,motion): action/time are kept for the board's
  // bookkeeping (the figure has one stance); layer is the body layer of
  // motion.mjs; motion.carry the share the props are carried (0..1).
  function solve(action,time,layer=null,motion=null){
   const saved=place.get();
   holder.position.set(0,0,0);holder.quaternion.identity();holder.updateMatrixWorld(true);
   restore();applyStance();holder.updateMatrixWorld(true);
   bodyRig.apply(layer);
   place.set(saved);
   if(field)grounding.apply(field,{fall:saved.fall});
   carried=motion?.carry??0;
   if(!saved.fall)hands(carried);
   drive();
   pose={action,time,layered:!!layer,carry:carried};
  }
  // Lowest point of each prop above the ground under it (m), current pose.
  function propGaps(){
   holder.updateMatrixWorld(true);
   return Object.fromEntries(held.map(h=>{h.group.updateMatrixWorld(true);let min=Infinity;const p=V();
    h.group.traverse(o=>{if(!o.isMesh)return;const a=o.geometry.attributes.position;for(let i=0;i<a.count;i+=3){p.fromBufferAttribute(a,i).applyMatrix4(o.matrixWorld);min=Math.min(min,p.y-groundAt(p.x,p.z));}});
    return[h.name,min];}));
  }
  const norm=x=>String(x).replace(/[._\-\s]/g,'').toLowerCase(),by=new Map(Object.entries(bones).map(([k,b])=>[norm(k),b]));
  // Closest approach of each prop to the axes of the legs (hip–knee–ankle–
  // toe, m), current pose: a prop carried through a step must pass the legs.
  const legAxes=['L','R'].map(side=>['upperleg01','lowerleg01','foot','toe1-1'].map(n=>by.get(norm(n+side))).filter(Boolean));
  function propLegs(){
   holder.updateMatrixWorld(true);
   const axes=legAxes.flatMap(chain=>chain.slice(1).map((b,i)=>[chain[i].getWorldPosition(V()),b.getWorldPosition(V())]));
   const seg=(p,[a,b])=>{const ab=b.clone().sub(a),t=Math.min(1,Math.max(0,p.clone().sub(a).dot(ab)/ab.lengthSq()));return p.distanceTo(a.clone().addScaledVector(ab,t));};
   return Object.fromEntries(held.map(h=>{h.group.updateMatrixWorld(true);let min=Infinity;const p=V();
    h.group.traverse(o=>{if(!o.isMesh)return;const a=o.geometry.attributes.position;for(let i=0;i<a.count;i+=5){p.fromBufferAttribute(a,i).applyMatrix4(o.matrixWorld);for(const x of axes)min=Math.min(min,seg(p,x));}});
    return[h.name,min];}));
  }
  // Where each prop is: its lowest point in the world, current pose.
  function propAt(){
   holder.updateMatrixWorld(true);
   return Object.fromEntries(held.map(h=>{h.group.updateMatrixWorld(true);let low=null;const p=V();
    h.group.traverse(o=>{if(!o.isMesh)return;const a=o.geometry.attributes.position;for(let i=0;i<a.count;i+=3){p.fromBufferAttribute(a,i).applyMatrix4(o.matrixWorld);if(!low||p.y<low[1])low=p.toArray();}});
    return[h.name,low];}));
  }
  const headQ=()=>{holder.updateMatrixWorld(true);return by.get('head').getWorldQuaternion(new THREE.Quaternion()).toArray();};
  function points(names){holder.updateMatrixWorld(true);const inverse=holder.matrixWorld.clone().invert();return Object.fromEntries(names.map(n=>[n,by.get(norm(n))?by.get(norm(n)).getWorldPosition(V()).applyMatrix4(inverse).toArray().map(v=>+v.toFixed(3)):null]));}
  return{id,kind,type,color,object:holder,legLength,feetRest,pose:solve,props:()=>held.map(h=>h.name),propGaps,propLegs,propAt,headQ,points,rig:bodyRig,
   ground:()=>field?grounding.gaps(field):null,
   weights:()=>Object.fromEntries(Object.entries(rig.correctives).map(([n],i)=>[n,correctives[i].targets[0]?correctives[i].targets[0][0].morphTargetInfluences[correctives[i].targets[0][1]]:null])),
   place:o=>{place.set(o);if(field)grounding.follow(field,{fall:place.get().fall});},placement:place.get,fade,current:()=>({...pose}),dispose(){holder.removeFromParent();}};
 };
}
