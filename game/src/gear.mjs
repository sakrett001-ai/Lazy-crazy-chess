// The two rigid pieces attach to the existing animated joints. Keep the
// gripping surface, contact patch and free-flight support in workshop units.
import {BufferGeometry, Color, Float32BufferAttribute, Mesh} from 'three';
import {HEEL, RADIUS} from './hammer-shape.mjs';

const tau=2*Math.PI, cache=new Map(), dressed=new WeakSet();
const gilt=0xefad54, light=0xffe0a0, bronze=0x9e5928, line=0x241c2c;
const plate=0x526172, polished=0xb3bfce;

class Stock{
 constructor(){this.pos=[];this.col=[];this.ix=[];this.tint=new Color()}
 vertex(p){
  this.pos.push(...p);this.tint.toArray(this.col,this.col.length);
 }
 band(c,a,b,loop=true){
  const start=this.pos.length/3,n=a.length;
  this.tint.set(c);
  for(let k=0;k<n;k++){this.vertex(a[k]);this.vertex(b[k])}
  for(let k=0;k<(loop?n:n-1);k++){
   const i=start+2*k,j=start+2*((k+1)%n);
   this.ix.push(i,j,i+1,j,j+1,i+1);
  }
 }
 face(c,a){
  // Convex, ordered perimeter.
  const start=this.pos.length/3;
  this.tint.set(c);for(const p of a)this.vertex(p);
  for(let k=2;k<a.length;k++)this.ix.push(start,start+k-1,start+k);
 }
 // Turn a radial section around the local Z axis. Adjacent rings are
 // independent, so steps in the profile retain sharp machined edges.
 turn(map,profile,n=24,cap=true){
  let prev;
  for(const [z,r,c] of profile){
   const row=Array.from({length:n},(_,i)=>map(r*Math.cos(i*tau/n),r*Math.sin(i*tau/n),z));
   if(prev)this.band(c,prev,row);
   prev=row;
  }
  if(cap)this.face(profile.at(-1)[2],prev);
 }
 // Octagonal sections form the forged head, rolled iron edges and lugs.
 block(map,profile){
  let prev;
  for(const [z,w,h,r,c] of profile){
   const row=[[-w+r,-h],[w-r,-h],[w,-h+r],[w,h-r],[w-r,h],[-w+r,h],[-w,h-r],[-w,-h+r]]
    .map(([x,y])=>map(x,y,z));
   if(prev){
    for(let i=0;i<8;i++){
     const k=(i+1)%8;
     this.face(c,[prev[i],prev[k],row[k],row[i]]);
    }
   }else this.face(c,[...row].reverse());
   prev=row;
  }
  this.face(profile.at(-1)[4],prev);
 }
 finish(unit){
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(this.pos,3));
  g.setAttribute('color',new Float32BufferAttribute(this.col,3));
  g.setIndex(this.ix);g.scale(unit,unit,unit);
  g.computeVertexNormals();g.computeBoundingSphere();
  return g;
 }
}
function rivet(m,map,x,y,z,r){
 m.turn((u,v,w)=>map(x+u,y+v,z+w*r),[[-.5,r*1.15],[0,r*1.15,line],[.26,r,bronze],[.59,r*.78,gilt],[.66,r*.51,light]],8);
}
function seal(m,map,white){
 // Relief ends at local Z=0. The central face is the actual strike point.
 const enamel=white?0x078ea9:0xc12820;
 m.turn(map,[[-16,47],[-12,47,bronze],[-11,46,light],[-11,43,gilt],
  [-10,41,plate],[-9,39.5,line],[-8,37.5,gilt],[-7,35,light],[-6,34,enamel]],40);
 for(let i=0;i<12;i++){
  const a=i*tau/12;
  rivet(m,map,42*Math.cos(a),42*Math.sin(a),-10.5,1.95);
 }
 // Tapered keep, foundation, lintel and three merlons.
 const keep=[[-21,-19,17,15],[-18,-15,17,16],[-15,-12,14,12],[-12,8,12,10],[8,12,10,17],[12,16,17,17]];
 for(const [lo,hi,w,t] of keep){
  const shape=[[-w,lo],[w,lo],[t,hi],[-t,hi]];
  const rim=shape.map(([x,y])=>map(x,y,0));
  m.band(bronze,shape.map(([x,y])=>map(x,y,-6.4)),rim);
  m.face(lo===-18||lo===8?gilt:light,rim);
 }
 for(const x of [-13,0,13]){
  const p=[[-4,16],[4,16],[4,21],[-4,21]];
  const face=p.map(([u,v])=>map(x+u,v,0));
  m.band(gilt,p.map(([u,v])=>map(x+u,v,-6.4)),face);m.face(light,face);
 }
}
function hammer(white,unit){
 const m=new Stock(), grip=(x,y,z)=>[x,z,-y];
 const steel=white?0x344b60:0x272637, iron=white?0xbac5d2:0x83767d;
 // Flush brass heel. The same capsule as flight.mjs, including the pole.
 const half=[];
 for(let i=0;i<=7;i++){
  const a=i*Math.PI/14;
  half.push([-HEEL-RADIUS*Math.cos(a),Math.max(.015,RADIUS*Math.sin(a)),gilt]);
 }
 m.turn(grip,[...half,[-101,RADIUS,gilt],[-99,RADIUS,light],[-94,RADIUS,steel],[-90,RADIUS,gilt]],24,false);
 // A continuous helical wrap. Even its raised edge fits under closed fingers.
 const turns=27,segments=20,pitch=350/(turns-1);
 const wrap=(offset,r)=>Array.from({length:segments*turns+1},(_,i)=>{
  const a=i*tau/segments;
  const z=-90-pitch+pitch*i/segments+offset;
  const radius=z<-90||z>260?14.5:r;
  return grip(radius*Math.cos(a),radius*Math.sin(a),z);
 });
 let edge=wrap(0,14.65);
 for(const [dz,r,c] of [[1,15,0x321921],[2.3,15,0x9c532d],[pitch,14.65,white?0x673322:0x502520]]){
  const next=wrap(dz,r);m.band(c,edge,next,false);edge=next;
 }
 m.turn(grip,[[260,15],[264,18,gilt],[267,18,light],[286,18,steel],[288,21,gilt],
  [292,21,light],[296,18,bronze],[301,19,iron],[324,38,iron],[328,38,gilt]],24,false);
 m.block((x,y,z)=>[x,395+y,z],[[-89,59.5,69,7,steel],[89,59.5,69,7,steel]]);
 for(const s of [-1,1]){
  const end=(x,y,z)=>[s*x,395+y,s*z];
  m.block(end,[[89,59.5,69,7,steel],[92,61,70,7,gilt],
   [94,61,70,7,light],[97,60,69,7,steel],[100,63,73,6,iron],
   [108,63,73,6,gilt],[112,65,74,6,light],[115,65,74,6,bronze],
   [119,69,78.5,3,plate],[141,69,78.5,1,iron],[142,68,77.5,1.5,polished]]);
  seal(m,(u,v,d)=>[s*(74+d),395+v,-s*u],white);
 }
 m.turn(grip,[[463,28],[466,28,bronze],[469,23,iron]],24);
 return m.finish(unit);
}
const straight=(x,y,z)=>[x,y,z];
function shield(white,unit){
 const m=new Stock(),rim=white?polished:plate;
 // A stave-built pavise with a shallow convex face. Heights vary across
 // its width to preserve the two silhouettes and both grip anchor points.
 const Z=x=>22*(x/194)**2;
 function point(x,v,z){
  const q=Math.abs(x)/194;
  const top=1-.15*Math.max(0,(q-.75)/.25);
  const bottom=white?1-.13*Math.max(0,(q-.37)/.41)-.18*Math.max(0,(q-.78)/.22):top;
  return [x-14,v*366*(v>=0?top:bottom)-10,z-Z(x)];
 }
 const wood=white?0xead7b0:0xa61d26;
 const slats=8,w=388/slats;
 for(let k=0;k<slats;k++){
  const x=-194+w*k;
  const col=new Color(wood).multiplyScalar([.85,.97,.86,1,.91,.95,.83,.94][k]);
  const back=new Color(0x924a29).multiplyScalar([.97,.71,.93,.86,.98,.87,.73,.91][k]);
  const edge=X=>[-1,-.66,-.33,0,.33,.66,1].map(y=>point(X,y,119));
  m.band(line,edge(x+1.3),edge(x),false);
  m.band(col,edge(x+w),edge(x+1.3),false);
  const l=point(x,-1,88),h=point(x,1,88),r=point(x+w,-1,88),t=point(x+w,1,88);
  m.face(back,[l,h,t,r]);
  // Narrow, tapered grain on the unpainted inner planks.
  for(let j=0;j<9;j++){
   const a=k*13+j,y=.375*Math.sin(52*a),len=.19+.34*Math.sin(7*a)**2;
   const at=i=>point(x+3.5+j*5.1+1.8*Math.sin(3*i+1.2*a),y+(i-2)*len*.5,86.8);
   const ridge=Array.from({length:5},(_,i)=>at(i));
   const offset=ridge.map(([u,v,z],i)=>[u+.25+Math.sin(i*Math.PI/4)*1.3,v,z]);
   m.band(j%3?0x63341f:0xad6437,ridge,offset,false);
  }
 }
 // Sweep the iron binding around the perimeter. The inner and outer
 // returns cover the planks on both sides of the shield.
 const border=(x,y,z)=>{
  const top=Array.from({length:9},(_,i)=>point((194-x)*(i-4)/4,1-y/366,z));
  const foot=Array.from({length:9},(_,i)=>point((194-x)*(4-i)/4,-1+y/366,z));
  return [...top,...foot];
 };
 let prev=border(14,14,85);
 for(const [inset,z,c] of [[2,85,plate],[0,88,rim],[0,119,plate],[3,122,rim],[8,122,rim],[10,122,gilt],[20,122,rim],[23,117,plate]]){
  const next=border(inset,inset,z);m.band(c,prev,next);prev=next;
 }
 for(const s of [-1,1]){
  for(let i=-3;i<=3;i++){
   rivet(m,straight,...point(181*s,i*.25,122),5.3);
   rivet(m,straight,...point(i*44,s*.963,122),5.3);
  }
  const x=-14+s*108.64;
  // Rivets for the two independent leather straps. The ends of the
  // dynamic ribbons from cast.mjs stay embedded in their lug at Z=51.
  for(const y of [-42,104]){
   m.block((u,v,z)=>[x+u,y+v,z],[[50,16,18,4,bronze],[53,18,20,4,gilt],[65,18,20,4,plate],[82,22,23,4,plate]]);
   rivet(m,(u,v,z)=>[x-u,y+v,50-z],0,0,0,7);
  }
  m.block((u,v,z)=>[u,80*s+v,z],[[68,15,14,3,plate],[73,18,15,3,gilt],[90,19,16,4,plate]]);
 }
 // Two-tone heraldic stripe with brass piping and a central raised boss.
 for(const [x,width,c] of [[-38,76,white?0x126067:0x4b1d2a],[-43,5,gilt],[38,5,gilt]]){
  const stripe=u=>[point(u,-.95,119.6),point(u,.95,119.6)];
  const a=stripe(x),b=stripe(x+width);
  if(width>5){m.band(c,b,stripe(0),false);m.band(c,stripe(0),a,false);}
  else m.band(c,b,a,false);
 }
 m.turn((u,v,z)=>[u-14,v+12,z],[[108,99],[121,96,plate],[124,92,gilt],[124,83,rim],[125,81,line],[129,65,rim],[132,58,gilt]],40);
 seal(m,(u,v,d)=>[-14+u*1.3,12+v*1.3,145+d],white);
 for(let i=0;i<12;i++){
  const a=i*tau/12;rivet(m,straight,-14+Math.cos(a)*87,12+Math.sin(a)*87,124,4);
 }
 return m.finish(unit);
}
export function dressGear(f,material){
 if(f.type!=='r'||dressed.has(f))return f;
 const key=f.color+':'+f.scale;
 if(!cache.has(key)){
  const w=f.color==='w',u=.001*f.scale;
  cache.set(key,{hammer:hammer(w,u),shield:shield(w,u)});
 }
 for(const [name,geometry] of Object.entries(cache.get(key))){
  const joint=f.joints[name],original=joint.getObjectByName(name+'-mesh');
  original.visible=false;
  const mesh=new Mesh(geometry,material);
  mesh.name=name+'-forged';mesh.castShadow=mesh.receiveShadow=true;
  mesh.userData.flexible=true;joint.add(mesh);
 }
 dressed.add(f);
 return f;
}
