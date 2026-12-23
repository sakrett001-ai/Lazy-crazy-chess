import {combatCamera} from './combat-camera.mjs';
import {balance} from './balance.mjs';
import {inspectMotion} from './dynamic.mjs';
import {paintSkeleton} from './skeleton-overlay.mjs';
import {readRig} from './biomechanics.mjs';
import {dressRook} from './rooks.mjs';
import {arenaMaterial} from './cel.mjs';
import {heading} from './travel.mjs';
import {ink} from './ink.mjs';
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {createFighter} from './cast.mjs';
import {pose,duelPlan,stride} from './action.mjs';
const V=(...a)=>new T.Vector3(...a),pi=Math.PI;
const coord=s=>V(s.charCodeAt(0)-100.5,0,4.5-s[1]);
const mat=(color,metalness=.08)=>new T.MeshStandardMaterial({color,metalness,roughness:.69});
const mesh=(parent,geometry,material,x=0,y=0,z=0)=>{
 const m=new T.Mesh(geometry,material);m.position.set(x,y,z);parent.add(m);return m;
};
const smooth=u=>u*u*(3-2*u);
const bound=x=>Math.max(0,Math.min(1,x));
function shade(){
 const c=document.createElement('canvas');c.width=c.height=96;
 const g=c.getContext('2d'),a=g.createRadialGradient(48,48,1,48,48,47);
 a.addColorStop(0,'#190f20df');a.addColorStop(.36,'#1b1025ab');a.addColorStop(1,'#10091400');
 g.fillStyle=a;g.fillRect(0,0,96,96);
 return new T.MeshBasicMaterial({map:new T.CanvasTexture(c),transparent:true,depthWrite:false});
}
const shadow=new T.PlaneGeometry(1,1).rotateX(-pi/2);
function tiles(parent,n,unit,light,dark){
 const geo=new T.BoxGeometry(unit-.009,.08,unit-.009);
 for(let i=0;i<2;i++){
  const set=new T.InstancedMesh(geo,mat(i?dark:light),n*n/2);
  let c=0;
  for(let x=0;x<n;x++)for(let z=0;z<n;z++)if((x+z)%2===i)
   set.setMatrixAt(c++,new T.Matrix4().makeTranslation((x-(n-1)*.5)*unit,-.04,(z-(n-1)*.5)*unit));
  set.receiveShadow=true;parent.add(set);
 }
}
function scenery(game,cast,stage){
 const gold=mat(0xc79d65,.38),obsidian=mat(0x262231),trim=mat(0x553239);
 tiles(game,8,1,0xdcbf9f,0x544653);
 for(const [w,h,y,m] of [[8.06,.083,-.046,gold],[8.51,.125,-.081,obsidian],[8.55,.052,-.152,gold],[8.49,.22,-.26,trim],[8.62,.06,-.39,obsidian]])
  mesh(game,new T.BoxGeometry(w,h,w),m,0,y);
 for(const [rad,h,y,m] of [[.81,.07,-.037,obsidian],[.82,.016,-.077,gold],[.80,.15,-.159,trim],[.86,.02,-.24,gold],[.91,.34,-.42,obsidian]]){
  mesh(cast,new T.CylinderGeometry(rad,rad,h,64),m,0,y).receiveShadow=true;
 }
 for(const r of [.66,.745])mesh(cast,new T.RingGeometry(r,r+.005,80).rotateX(-pi/2),gold,0,.001);
 tiles(stage,8,1.28,0xa88878,0x4b3e50);
 mesh(stage,new T.BoxGeometry(10.26,.24,10.26),obsidian,0,-.14);
}
function lighting(scene){
 const sky=new T.HemisphereLight(0xfff1e1,0x9c91ac,1.75);scene.add(sky);
 function light(x,y,z,c,k){
  const l=new T.DirectionalLight(c,k);l.position.set(x,y,z);scene.add(l);return l;
 }
 const key=light(-3,5,3,0xffe1bf,2.25);
 light(3,1,2,0xbad5ff,1.05);light(0,2,-4,0xffb16e,3.05);
 key.castShadow=true;key.shadow.mapSize.set(1024,1024);
 Object.assign(key.shadow.camera,{left:-2.7,right:2.7,top:2.7,bottom:-2.7,near:1,far:14});
 key.shadow.normalBias=.007;key.shadow.bias=-.00035;
 return key;
}
function closeCombat(plan,A,B){
 const elbows=plan.events.filter(e=>e.kind==='elbow');
 const ram=plan.events.find(e=>e.kind==='ram'&&e.brawl);
 const drive=plan.events.find(e=>e.kind==='drive');
 if(!elbows.length||!drive)return null;
 const dust=[],duration=drive.duration??.66;
 // Cache releases of grit at the actual loaded soles. Particles stay in
 // world space when the foot steps away, including after a seek or replay.
 for(const e of [ram,drive]){
  if(!e)continue;
  const times=e===drive?[.02,.18,.37,Math.min(.56,duration-.01)]:[.038];
  for(const age of times){
   const at=e.at+age;
   plan.sample(at,A,B);
   for(const [f,side] of [[A,1],[B,-1]]){
    const foot=balance(f).feet.filter(x=>x.plant).sort((a,b)=>b.load-a.load)[0];
    if(!foot)continue;
    const p=foot.points.reduce((q,v)=>q.add(v),V()).multiplyScalar(1/foot.points.length);
    dust.push({at,x:p.x,z:p.z,side});
   }
  }
 }
 plan.sample(0,A,B);
 return {dust,ram:ram?.at,cut:elbows[0].at-.34,back:elbows.at(-1).at+.38,
  drive:drive.at,end:drive.at+duration};
}
function effects(stage){
 const flash=new T.PointLight(0xffcc68,0,1.38,1.7);stage.add(flash);
 const sparks=new T.InstancedMesh(new T.OctahedronGeometry(1),new T.MeshBasicMaterial({color:0xffdb89}),60);
 sparks.frustumCulled=false;stage.add(sparks);
 const tmp=new T.Object3D(),bolt=new T.Group();stage.add(bolt);
 mesh(bolt,new T.CylinderGeometry(.006,.007,.32,6).rotateX(pi/2),mat(0x643e2b));
 mesh(bolt,new T.ConeGeometry(.022,.065,5).rotateX(pi/2),mat(0xffe1ab),0,0,.18);
 for(const i of [-1,1])mesh(bolt,new T.BoxGeometry(.002,.02,.055),mat(0xd44836),0,i*.009,-.14);
 const finite=new Set(['ram','body','parry','shield','finish','fall','step','clang','elbow','drive']);
 const dirt=[new T.Color(0xa36c55),new T.Color(0xe1b08d)];
 return (t,plan,brawl)=>{
  bolt.visible=false;
  for(const a of plan.arrows)if(t>=a.start&&t<a.at){
   bolt.visible=true;const u=(t-a.start)/(a.at-a.start);
   bolt.position.fromArray(a.from).lerp(V(...a.to),u);bolt.position.y+=.11*u*(1-u);
   bolt.lookAt(V(...a.to));
  }
  flash.intensity=0;let count=0,kick=0;
  for(const e of plan.events){
   const d=t-e.at;if(d<0||d>.52||!finite.has(e.kind))continue;
   const elbow=e.kind==='elbow',ram=e.kind==='ram'&&e.brawl;
   const k=e.power??1,dust=e.kind==='fall'||e.kind==='step';
   if(e.kind==='drive'){
    kick=Math.max(kick,k*.56*bound(1-d/.15));continue;
   }
   const life=elbow?.072:ram?.155:.13;
   if(!dust&&d<life){
    flash.position.set(e.x,e.y,e.z+(elbow?-.095:.12));
    flash.intensity=(1-d/life)*k*(elbow?.42:ram?.97:1.74);
    kick=Math.max(kick,k*(1-d/life)*(elbow?.72:ram?1.29:1));
   }
   if(elbow)continue;
   const N=dust?9:Math.ceil(k*29);
   for(let i=0;i<N&&count<60;i++){
    const a=i*2.399+e.at,v=(.4+(i*7%19)*.08)*(dust?.65:k),r=d*v;
    const vy=Math.sin(a)*v+(dust?.44:.48),vx=Math.cos(a)*v;
    tmp.position.set(e.x+vx*d,e.y+vy*d-2.43*d*d,e.z+.07+r*Math.cos(i*14));
    if(tmp.position.y<0)continue;
    const s=(1-d/.52)*(dust?.018:.009);
    tmp.scale.set(s*(dust?1.3:5),s,s);tmp.rotation.z=Math.atan2(vy-4.86*d,vx);tmp.updateMatrix();
    sparks.setColorAt(count,new T.Color(dust?0xb89076:i%3===0?0xfff7d6:0xffab34));
    sparks.setMatrixAt(count++,tmp.matrix);
   }
  }
  if(brawl)for(const p of brawl.dust){
   const d=t-p.at;
   if(d<0||d>.30)continue;
   for(let i=0;i<8&&count<60;i++){
    const seed=i*2.399+p.at*5,vy=.41+.27*Math.sin(seed);
    const y=.011+vy*d-2.89*d*d;
    if(y<0)continue;
    const vx=-p.side*(.89+.45*Math.cos(seed)),s=.012*(1-d/.30);
    tmp.position.set(p.x+d*vx,y,p.z+.12*Math.cos(2*seed)+.44*d*Math.sin(4*seed));
    tmp.scale.set(s*1.65,s*.72,s);tmp.rotation.z=seed+d*8;tmp.updateMatrix();
    sparks.setColorAt(count,dirt[i%2]);sparks.setMatrixAt(count++,tmp.matrix);
   }
  }
  sparks.count=count;sparks.instanceMatrix.needsUpdate=true;
  if(sparks.instanceColor)sparks.instanceColor.needsUpdate=true;
  return kick;
 };
}
// Only one static geometry per army and role. Rigged actors replace individual
// instances during a move, so an idle board needs no frame loop or video decode.
function standing(f){
 pose(f,'idle');f.root.updateMatrixWorld(true);
 const parts=[];
 f.root.traverseVisible(o=>{if(o.isMesh)parts.push(o.geometry.clone().applyMatrix4(o.matrixWorld))});
 const merged=mergeGeometries(parts);
 for(const g of parts)g.dispose();
 return merged;
}
export function stage(element){
 const canvas=document.createElement('canvas'),gl=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'high-performance'});
 if(!gl)return null;
 const renderer=new T.WebGLRenderer({canvas,context:gl,alpha:true,antialias:true});
 element.replaceChildren(canvas);renderer.shadowMap.type=T.PCFShadowMap;
 const scene=new T.Scene(),game=new T.Group(),cast=new T.Group(),fight=new T.Group();
 scene.add(game,cast,fight);lighting(scene);scenery(game,cast,fight);
 const ortho=new T.OrthographicCamera(-5,5,5,-5,.1,60),camera=new T.PerspectiveCamera(32,1,.015,80);
 const shadeMat=shade(),pool=new Map(),actors=new Map(),feet=new T.InstancedMesh(shadow,shadeMat,32);
 game.add(feet);feet.frustumCulled=false;
 const tmp=new T.Object3D(),stillMat=new T.MeshStandardMaterial({vertexColors:true,metalness:.10,roughness:.7,side:T.DoubleSide});
 const floor=fight.children.filter(o=>o.isInstancedMesh).map(o=>[o,o.material]);
 const polished=arenaMaterial();
 let suits=null,detailed=true,usingHD=false;
 const fx=effects(fight);let finish;
 const weaponShade=mesh(fight,shadow,shadeMat);weaponShade.scale.set(.58,.38,1);
 const wristCamera={offset:V(-.212,-.078,-.320)};

 function cinematic(){
  usingHD=!!(mode==='fight'?(A.hd||B.hd):hero.hd);
  for(const [o,old] of floor)o.material=usingHD?polished:old;
  (finish??=ink(renderer))(scene,camera);
 }
 let width,height,aspect,mode,plan,A,B,hero,brawl,poseTime=0;
 function enter(m){
  mode=m;game.visible=m==='board';cast.visible=m==='cast';fight.visible=m==='fight';
  renderer.shadowMap.enabled=m!=='board';resize();
 }
 function resize(){
  const w=Math.max(1,element.clientWidth),h=Math.max(1,element.clientHeight);
  if(w===width&&h===height)return;
  width=w;height=h;aspect=width/height;
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.65,Math.sqrt(2050000/(width*height))));
  renderer.setSize(w,h);camera.aspect=aspect;camera.updateProjectionMatrix();
 }
 function actor(t,c){
  const high=mode!=='board'&&suits&&t==='r'&&detailed;
  const id=t+c+(high?'-hd':'');
  if(!actors.has(id)){
   const f=createFighter(t,c);if(high)dressRook(f,suits[c]);f.shade=mesh(f.root,shadow,shadeMat);
   f.root.remove(f.shade);f.shade.scale.set(.91, t==='n'?1.46:.65,1);
   actors.set(id,f);
  }
  return actors.get(id);
 }
 function detach(f){if(f){f.root.removeFromParent();f.shade.removeFromParent()}}
 function attach(f,group){group.add(f.root,f.shade);f.root.position.set(0,0,0);f.root.rotation.set(0,0,0)}
 function layout(flip,top){
  const dir=flip?-1:1,angle=top?1.569:1.005;
  const half=Math.max(4.51/aspect,top?4.79:4.32),u=height/(2*half);
  const offset=Math.min(19,height*.045);
  // Pan the projection instead of lifting the camera above its far plane
  // when the player looks straight down.
  const cy=top?0:.31,pan=offset*.55/u;
  Object.assign(ortho,{left:-half*aspect,right:half*aspect,top:half+pan,bottom:-half+pan});
  ortho.position.set(0,cy+17*Math.sin(angle),dir*17*Math.cos(angle));ortho.lookAt(0,cy,0);
  ortho.updateProjectionMatrix();ortho.updateMatrixWorld();
  return {x:width/2,y:height/2+u*(cy*Math.cos(angle)+pan),w:u,h:u*Math.sin(angle),dir};
 }
 function board(pieces,flip,top,moving=[]){
  if(mode!=='board'){detach(A);detach(B);detach(hero);enter('board')}else resize();
  const grid=layout(flip,top);
  for(const batch of pool.values())batch.count=0;
  for(const f of actors.values())if(f.root.parent===game)detach(f);
  feet.count=0;
  for(const p of pieces){
   const key=p.color+p.type,anim=moving.find(x=>x.id===p.id);
   if(!pool.has(key)){
    const batch=new T.InstancedMesh(standing(createFighter(p.type,p.color)),stillMat,10);
    batch.frustumCulled=false;batch.count=0;game.add(batch);pool.set(key,batch);
   }
   const pos=coord(p.square),yaw=p.color==='w'?pi:0;
   if(anim){
    const f=actor(p.type,p.color);attach(f,game);game.remove(f.shade);
    const end=coord(anim.to),dist=end.distanceTo(pos),delta=end.clone().sub(pos);
    const u=smooth(anim.u),amt=anim.charge?u*Math.max(.23,1-.77/dist):u;
    const gait=anim.charge||dist>2?'run':'walk',weight=Math.min(1,Math.sin(pi*anim.u)*3);
    const head=heading(delta.x,delta.z,p.color,anim.u);
    pose(f,gait,amt*dist/stride(f,gait),weight,head.step);pos.lerp(end,amt);
    f.root.position.copy(pos);
    if(p.type==='n')f.root.position.y=.63*Math.sin(pi*u);
    if(anim.castle)f.root.position.z+=(p.color==='w'?1:-1)*.77*Math.sin(pi*u);
    f.root.rotation.y=head.yaw;
   }else{
    const batch=pool.get(key);
    tmp.position.copy(pos);tmp.rotation.set(0,yaw,0);tmp.scale.setScalar(1);tmp.updateMatrix();
    batch.setMatrixAt(batch.count++,tmp.matrix);
   }
   tmp.position.set(pos.x,.006,pos.z);tmp.rotation.set(0,0,0);tmp.scale.set(.74,p.type==='n'?1.05:.58,1);
   tmp.updateMatrix();feet.setMatrixAt(feet.count++,tmp.matrix);
  }
  for(const batch of pool.values())batch.instanceMatrix.needsUpdate=true;
  feet.instanceMatrix.needsUpdate=true;renderer.render(scene,ortho);return grid;
 }
 function inspect(type,team,yaw,focus,stance,t){
  if(mode!=='cast'){detach(A);detach(B);enter('cast')}else resize();
  const next=actor(type,team);
  if(hero!==next||next.root.parent!==cast){detach(hero);hero=next;attach(hero,cast)}
  hero.root.rotation.y=yaw;hero.shade.position.y=.005;
  pose(hero,stance,t);hero.root.updateMatrixWorld(true);
  const head=hero.joints.head.getWorldPosition(V()),hand=hero.joints.weapon.getWorldPosition(V());
  let aim=V(0,head.y*.52,0),distance=Math.max((head.y+.56)*2.26,2.64/aspect),lift=.16;
  if(focus==='face'){aim=head.add(V(0,.112*hero.scale,0));distance=Math.max(.808,.77/aspect)*hero.scale;lift=.035}
  if(focus==='face'&&hero.hd){aim.y-=.064;distance*=.84}
  if(focus==='grip'||focus==='guard'){
   aim=focus==='grip'?hand:hero.joints.guard.getWorldPosition(V());
   distance=Math.max(.57,.54/aspect)*hero.scale;lift=.15;
  }
  camera.position.copy(aim).add(V(0,distance*lift,distance));
  camera.lookAt(aim);cinematic();
 }
 function start(m,variant,setting){
  detach(hero);detach(A);detach(B);enter('fight');
  A=actor(m.piece,m.color);B=actor(m.victim.type,m.victim.color);
  attach(A,fight);attach(B,fight);
  const d=coord(m.to).sub(coord(m.from));
  plan=duelPlan(A.type,B.type,Math.max(Math.abs(d.x),Math.abs(d.z)),variant,setting?.level,1,setting?.strength,setting?.recover??true);
  plan.directed=!!plan.weapons.loss&&A.type==='r'&&B.type==='r'&&(!setting||!!setting.directed);
  poseTime=0;
  plan.sample(0,A,B);brawl=closeCombat(plan,A,B);return plan;
 }
 function frame(t,macro=false,orbit=null,overhead=false,analysis=false){
  function orbitAround(aim){
   if(!orbit||!(orbit.yaw||orbit.zoom))return;
   const delta=camera.position.clone().sub(aim);
   delta.applyAxisAngle(V(0,1,0),orbit.yaw).multiplyScalar(Math.exp(orbit.zoom));
   camera.position.copy(aim).add(delta);camera.lookAt(aim);
  }
  resize();
  for(const f of [A,B]){
   const next=actor(f.type,f.color);
   if(next===f)continue;
   detach(f);attach(next,fight);
   if(A===f)A=next;else B=next;
  }
  poseTime=t;
  plan.sample(t,A,B);
  for(const f of [A,B]){
   f.shade.position.set(f.root.position.x,.006,f.root.position.z);
   f.shade.rotation.y=pi/2;
  }
  const bump=fx(t,plan,brawl),progress=t/plan.duration,df=t-plan.finish;
  const w=plan.weapons;
  weaponShade.visible=false;
  let air=0;
  if(w.trajectory&&t>=w.release){
   const age=t-w.release,body=w.trajectory.sample(age);
   const h=body.center.multiplyScalar(1/1.7);
   weaponShade.position.set(h.x,.006,h.z);weaponShade.visible=true;
   weaponShade.scale.set(.41+h.y*.33,.26+h.y*.21,1);
   air=smooth(bound(age/.42))*(1-smooth(bound((age-1.1)/.38)));
  }
  if(macro){
   const aim=B.joints.weapon.getWorldPosition(V());
   camera.position.copy(aim).add(wristCamera.offset);
   camera.lookAt(aim);orbitAround(aim);cinematic();return;
  }
  const fade=smooth(bound((df+.47)/.47))*(1-smooth(bound((df-.08)/.52)));
  const left=A.root.position,right=B.root.position;
  const center=.5*(left.x+right.x),span=Math.abs(left.x-right.x);
  if(overhead){
   // Fixed azimuth across the exchange, to see both footprints during the clinch.
   const distance=Math.max(3.52,(span+1.58)*1.97/aspect);
   const aim=V(center+.055,.46,.5*(left.z+right.z));
   const arc=-.26, pitch=.89, flat=distance*Math.cos(pitch);
   camera.position.copy(aim).add(V(flat*Math.sin(arc),distance*Math.sin(pitch),flat*Math.cos(arc)));
   camera.lookAt(aim);orbitAround(aim);cinematic();return;
  }
  if(plan.directed&&brawl&&!analysis&&aspect>1.18){
   const shot=combatCamera(t,plan,aspect);
   const focus=V(shot.x,shot.y,shot.z);
   camera.position.copy(focus).add(V(Math.sin(shot.yaw),shot.lift,Math.cos(shot.yaw)).multiplyScalar(shot.distance));
   camera.lookAt(focus);
   orbitAround(focus);cinematic();return;
  }
  const s=Math.max(1.6,span+1.67+bound(df*2)*.81);
  let distance=air*1.12+Math.max(s*(aspect<.78?1.64:1.86)/aspect,3.28+(A.type==='n'||B.type==='n'?.45:0)+.34*Math.cos(t*1.6)-.29*fade);
  let arc=.21*Math.sin(4.7*progress-.77)-air*.44;
  let lift=.122+.044*Math.sin(t*2.46)+air*.085;
  const focus=V(center+.07*Math.sin(t*2),.65+.045*Math.cos(t*2.8)-bound(df)*.16,0);
  if(air>0){
   const aim=w.trajectory.sample(t-w.release).center.multiplyScalar(1/1.7);
   focus.lerp(aim,.36*air);
  }
  if(brawl){
   if(t>=brawl.cut&&t<brawl.back){
    // B's right forearm is on the far side of its shield. Cut on the
    // wind-up and stay on that side through both elbows.
    const u=smooth(bound((t-brawl.cut)/(brawl.back-brawl.cut)));
    distance=Math.max(2.89-.12*u,(span+1.34)*1.89/aspect);
    arc=pi-.27-.26*u;lift=.083;
    focus.set(center,.568,.5*(left.z+right.z));
   }else{
    const push=smooth(bound((t-brawl.drive+.43)/.62))*(1-smooth(bound((t-brawl.end)/.46)));
    const charge=brawl.ram==null?0:smooth(bound((t-brawl.ram+.32)/.33))*(1-smooth(bound((t-brawl.ram-.46)/.26)));
    const weight=Math.max(push,.56*charge);
    const near=Math.max(2.98-.095*push,(span+1.50)*1.88/aspect);
    distance+=(near-distance)*weight;
    focus.lerp(V(center,.589,.5*(left.z+right.z)),weight);
    lift+=(.077-lift)*weight;
    arc+=(.015-arc)*charge-.32*push;
   }
  }
  if(brawl&&df>0){
   // Let the camera follow the dropped hammer as well as the collapsed shield.
   const settle=smooth(bound(df/.87));
   focus.x+=.29*settle; focus.y-=.118*settle;
   lift-=.062*settle;distance+=.40*settle;
  }
  camera.position.set(center+distance*Math.sin(arc),focus.y+distance*lift,distance*Math.cos(arc));
  camera.lookAt(focus);camera.rotateZ(.019*Math.sin(2*t)+bump*.017*Math.cos(t*93));
  camera.position.x+=.026*bump*Math.sin(123*t);camera.position.y+=.021*bump*Math.sin(101*t);
  orbitAround(focus);cinematic();
 }
 function joints(canvas,side,overhead=false){
  const people=mode==='fight'?[A,B]:[hero];
  const motion=overhead&&mode==='fight'?inspectMotion(plan,poseTime,A,B):null;
  motion?.forEach((m,i)=>{
   if(!m)return;
   const step=plan.recoveries.find(r=>r.side===(i?-1:1)&&poseTime>=r.at&&poseTime<r.until);
   m.recovery=step?.marker(poseTime,m.margin)??null;
  });
  const readings=people.map(f=>readRig(f));
  const support=people.map(f=>f.type==='r'?balance(f):null);
  paintSkeleton(canvas,people,camera,readings,side,support,overhead,motion);
  const b=support[side],f=people[side];
  const m=motion?.[side],r=m?.recovery;
  const rig={side,color:f.color,readings:readings[side],overhead,
   motion:m?{point:m.point.toArray(),velocity:m.velocity.toArray(),margin:m.margin,speed:m.speed,
    recovery:r?{...r,target:r.target.toArray()}:null}:null};
  if(!b)return rig;
  return {...rig,
   mass:b.mass,center:b.center.toArray(),margin:b.margin,plant:b.feet.map(x=>x.plant),
   activation:f.axial.activation,hull:b.hull.map(p=>p.toArray())};
 }
 return {board,start,frame,inspect,joints,
   models(data){suits=data},detail(value){detailed=value},
   stats:()=>({...renderer.info.render,hd:mode!=='board'&&usingHD,
    skins:mode==='fight'?[A,B].filter(f=>f.hd).map(f=>f.hd.name):mode==='cast'&&hero?.hd?[hero.hd.name]:[]})};
}
