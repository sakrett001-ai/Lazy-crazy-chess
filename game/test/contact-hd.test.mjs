import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {dressRook,unpackRooks} from '../src/rooks.mjs';
import {createFighter} from '../src/cast.mjs';
import {duelPlan} from '../src/action.mjs';
import {METRES} from '../src/flight.mjs';
import {Vector3,Triangle,Ray} from 'three';
const bytes=gunzipSync(readFileSync(new URL('../assets/rooks.bin.gz',import.meta.url)));
const data=unpackRooks(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
// Transform both deformed meshes into the struck torso's frame. Bin only
// cuirass triangles near the front face. Positive separation along Z is
// daylight, negative means the attacker's surface entered the defender.
function contact(A,B,ram){
 A.root.updateMatrixWorld(true);B.root.updateMatrixWorld(true);
 const xf=A.joints.torso.matrixWorld.clone().invert();
 const shield=B.joints.shield.getObjectByName('shield-forged');
 const marker=ram?B.joints.shield.localToWorld(new Vector3(-.014,.012,.145).multiplyScalar(B.scale)):
  B.joints.rightFore.getWorldPosition(new Vector3());
 marker.applyMatrix4(xf);
 const chest=A.hd,geo=chest.geometry,idx=geo.index.array,pts=[],bins=new Map();
 const bin=x=>Math.floor(x*100),key=(x,y)=>x*256+y;
 const local=(mesh,i)=>mesh.getVertexPosition(i,new Vector3()).applyMatrix4(mesh.matrixWorld).applyMatrix4(xf);
 for(let i=0;i<geo.attributes.position.count;i++){
  if(geo.attributes.skinIndex.getX(i)>3)continue;
  const v=local(chest,i);
  if(Math.abs(v.x)<.17&&v.z>.05&&v.y>.05&&v.y<.38)pts[i]=v;
 }
 for(let i=0;i<idx.length;i+=3){
  const a=pts[idx[i]],b=pts[idx[i+1]],c=pts[idx[i+2]];if(!a||!b||!c)continue;
  const tri=new Triangle(a,b,c);
  if(tri.getArea()<1e-12)continue;
  for(let x=bin(Math.min(a.x,b.x,c.x));x<=bin(Math.max(a.x,b.x,c.x));x++)
   for(let y=bin(Math.min(a.y,b.y,c.y));y<=bin(Math.max(a.y,b.y,c.y));y++){
    const k=key(x,y);if(!bins.has(k))bins.set(k,[]);
    bins.get(k).push(tri);
   }
 }
 const attack=ram?shield:B.hd,g=attack.geometry;
 const ray=new Ray(new Vector3(),new Vector3(0,0,-1)),hit=new Vector3();
 let min=Infinity,n=0;
 for(let i=0;i<g.attributes.position.count;i++){
  if(!ram&&![14,15,17].includes(g.attributes.skinIndex.getX(i)))continue;
  const v=local(attack,i);
  if(v.distanceTo(marker)>.08||v.z>marker.z+.04)continue;
  ray.origin.set(v.x,v.y,.5);
  let z=-Infinity;
  for(const t of bins.get(key(bin(v.x),bin(v.y)))??[])
   if(ray.intersectTriangle(t.a,t.b,t.c,false,hit))z=Math.max(z,hit.z);
  if(z>0){n++;min=Math.min(min,v.z-z)}
 }
 return {n,mm:min*METRES*1000};
}
test('HD elbow caps and shield relief touch the actual posed cuirass on both sides',t=>{
 const contacts={elbow:[],ram:[]},approach=[];
 for(const w of ['w','b']){
  const other=w==='w'?'b':'w';
  const a=dressRook(createFighter('r',w),data[w]);
  const b=dressRook(createFighter('r',other),data[other]);
  for(let d=1;d<=7;d++){
   const p=duelPlan('r','r',d,1,'heavy',1,[1,1,1,1,1]);
   p.sample(0,a,b);
   const beats=p.events.filter(e=>(e.brawl||e.riposte)&&['elbow','ram'].includes(e.kind));
   assert.deepEqual(beats.map(e=>e.kind),['ram','elbow','elbow','ram']);
   for(const e of beats){
    const [victim,attacker]=e.side===1?[b,a]:[a,b];
    const label=w+' '+d+' squares, '+e.kind+' at '+e.at;
    const seek=delta=>{
     p.sample(e.at+delta,a,b);
     b.root.updateMatrixWorld(true);
     return [...b.joints.torso.position,...b.joints.rightFore.matrixWorld.elements];
    };
    if(e.rising){
     // A bent arm can clip the armour just before the selected key pose.
     seek(-.06);
     const {n,mm}=contact(victim,attacker,false);
     assert.ok(n>1000&&mm>-10,label+' approach '+mm+' mm');
     approach.push(mm);
    }
    const pose=seek(0);
    const {n,mm}=contact(victim,attacker,e.kind==='ram');
    assert.ok(n>1000,label+' missing probes');
    assert.ok(mm>=-6&&mm<=6,label+' separation '+mm+' mm');
    contacts[e.kind].push(mm);
    // Repeated samples and time reversal must clear offsets on all axes.
    assert.deepEqual(seek(0),pose,label+' repeated');
    seek(.31);
    assert.deepEqual(seek(0),pose,label+' after rewind');
   }
  }
 }
 for(const [kind,series] of Object.entries({...contacts,approach})){
  t.diagnostic(kind+' ('+series.length+') signed clearance in mm: '+
   Math.min(...series).toFixed(3)+' to '+Math.max(...series).toFixed(3));
 }
});
