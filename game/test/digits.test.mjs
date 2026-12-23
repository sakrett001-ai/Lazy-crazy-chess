import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {createFighter,setFingers} from '../src/cast.mjs';

const steelGrip = [1,1,1,1,1];
const scaleMM = 1700;
const edge = (a,b) => a.x*b.z-a.z*b.x;
function radiusAtEdge(a,b){
 const dx=b.x-a.x,dz=b.z-a.z;
 const u=Math.min(1,Math.max(0,-(a.x*dx+a.z*dz)/(dx*dx+dz*dz||1)));
 return Math.hypot(a.x+dx*u,a.z+dz*u);
}

// Measure the actual pads and plates (all projected triangle interiors
// and edges), not the joint pivots. The vertical handle is a 20-sided
// cylinder and each link stays within the straight part of the shaft.
function surfaceClearance(mesh,shaft,radius){
 const matrix=shaft.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
 const g=mesh.geometry;
 const p=Array.from({length:g.attributes.position.count},(_,i)=>
  new Vector3().fromBufferAttribute(g.attributes.position,i).applyMatrix4(matrix).multiplyScalar(scaleMM));
 let shortest=Infinity;
 const tri=g.index.array;
 for(let i=0;i<tri.length;i+=3){
  const a=p[tri[i]],b=p[tri[i+1]],c=p[tri[i+2]];
  const x=edge(a,b),y=edge(b,c),z=edge(c,a);
  if(Math.min(x,y,z)>1e-9||Math.max(x,y,z)<-1e-9)return -radius;
  shortest=Math.min(shortest,radiusAtEdge(a,b),radiusAtEdge(b,c),radiusAtEdge(c,a));
 }
 return shortest-radius;
}
test('five plated digits wrap both cylindrical handles and uncurl without cutting the shaft',t=>{
 let maxClosed=0,minOpen=Infinity,minAny=Infinity,total=0;
 for(const color of ['w','b']){
  const f=createFighter('r',color);
  f.root.rotation.set(.6,-.3,.2);
  f.root.position.set(.38,.7,-1);
  for(const side of ['weapon','guard']){
   const h=f.joints[side],handle=side==='weapon'?f.joints.hammer:h;
   const radius=(side==='weapon'?15:13)*f.scale*scaleMM*.001;
   const chord=radius*(1-Math.cos(Math.PI/20));
   const chains=f.digits[side];
   assert.equal(chains.length,5);
   for(const u of [1,.98,.92,.80,.66,.5,.25,.1,0]){
    setFingers(f,steelGrip.map(()=>u),side);
    f.root.updateMatrixWorld(true);
    chains.forEach((chain,index)=>{
     assert.equal(chain.length,3);
     for(const [k,bone] of chain.entries()){
      const mesh=bone.children.find(child=>child.isMesh);
      const gap=surfaceClearance(mesh,handle,radius);
      minAny=Math.min(minAny,gap);
      // The flush wrapping on the hammer adds at most 0.092 mm to its radius.
      assert.ok(gap>=.092,bone.name+' crossed the gripping surface at '+u);
      if(u>=.8)assert.ok(gap+chord<1.8);
      if(u===1){
       total++;
       maxClosed=Math.max(maxClosed,gap+chord);
       const center=handle.worldToLocal(bone.getWorldPosition(new Vector3()));
       assert.ok(Math.abs(center.y*scaleMM-[58,33,11,-11,-33][index])<1e-6);
      }
      if(u===0&&k===2)minOpen=Math.min(minOpen,gap);
     }
    });
   }
  }
 }
 t.diagnostic(total+' phalanges, full grasp clearance ≤ '+maxClosed.toFixed(3)+' mm, min open distal gap '+minOpen.toFixed(2)+' mm, min sampled radial gap '+minAny.toFixed(3)+' mm');
 assert.equal(total,60);
 assert.ok(maxClosed<.52&&minOpen>24);
});

test('each hand and finger responds independently and resets on replay',()=>{
 const f=createFighter('r','w'),other=createFighter('r','w');
 const signature=actor=>Object.values(actor.digits).flatMap(hand=>
  hand.map(chain=>chain.flatMap(bone=>bone.quaternion.toArray())));
 const closed=signature(f);
 for(const [offset,side] of ['weapon','guard'].entries()){
  for(let i=0;i<5;i++){
   const mask=steelGrip.slice();mask[i]=0;
   setFingers(f,mask,side);
   const live=signature(f);
   for(let j=0;j<10;j++){
    if(j===5*offset+i)assert.notDeepEqual(live[j],closed[j]);
    else assert.deepEqual(live[j],closed[j]);
   }
   assert.deepEqual(signature(other),closed);
   setFingers(f,steelGrip,side);
   assert.deepEqual(signature(f),closed);
  }
 }
 assert.equal(f.joints.hammer.parent,f.joints.weapon);
 assert.equal(f.joints.hammer.position.length(),0);
 assert.equal(f.joints.hammer.quaternion.w,1);
 assert.deepEqual(f.joints.hammer.scale.toArray(),[1,1,1]);
 assert.notEqual(f.joints.hammer,other.joints.hammer);
});

test('the heel and ferrule can pass through the palm during axial slip',()=>{
 const f=createFighter('r','b');
 const vertices=f.joints.hammer.children[0].geometry.attributes.position;
 const unit=.001*f.scale;
 let lower=0,maxRadius=0,tipVertices=0;
 for(let i=0;i<vertices.count;i++){
  const y=vertices.getY(i)/unit;
  lower=Math.min(lower,y);
  const r=Math.hypot(vertices.getX(i),vertices.getZ(i))/unit;
  if(y<0)maxRadius=Math.max(maxRadius,r);
  if(y< -107.01){
   assert.ok(Math.abs(Math.hypot(r,y+107)-15)<.001);
   tipVertices++;
  }
 }
 assert.ok(tipVertices>=100);
 assert.ok(Math.abs(lower+122)<.001);
 assert.ok(maxRadius<15.051);
 const grip=f.joints.weapon;
 f.root.updateMatrixWorld(true);
 const palm=grip.children.find(x=>x.isMesh);
 assert.ok(surfaceClearance(palm,f.joints.hammer,15.05*unit*scaleMM)>0);
});
