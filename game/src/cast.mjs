import {HEEL,RADIUS,TOP} from './hammer-shape.mjs';
// Living Chess. Millimetres in the workshop, one board square in the scene.
// Batches are rigid joint-local geometry. All actors of one outfit share them.
import * as T from 'three';
import {addHead} from './faces.mjs';
import {createDigits,rookPalm,setFingers} from './digits.mjs';
export {setFingers};

const size={p:.86,r:1.08,b:1.01,k:1.06,q:.99,n:.72};
const reach={p:[0,620,358],n:[0,745,430],b:[0,620,0],k:[0,560,0],q:[0,0,420],r:[0,395,0]};
const colors={
 w:{cloth:0xf1e5c8,deep:0x166468,dye:0x0ca59b,edge:0xf9d188,metal:0xc0d2d7,bright:0xfff4d4,steel:0x647981,hide:0x634439,pad:0xbb935c,gem:0x11e2cc,shoe:0x4c3026},
 b:{cloth:0x343147,deep:0x751e34,dye:0xb1283e,edge:0xe39459,metal:0x464c60,bright:0xe8b77e,steel:0x222439,hide:0x3b2734,pad:0x80513d,gem:0xff434f,shoe:0x251c28}
};
const skin=new T.MeshStandardMaterial({vertexColors:true,metalness:.13,roughness:.64,side:T.DoubleSide});
const palette=new Map(), pool=new Map();
const ringPoints=new Map(), V=(x,y,z)=>new T.Vector3(x,y,z);
function rgb(c){
 if(!palette.has(c)){const t=new T.Color(c);palette.set(c,[t.r,t.g,t.b]);}
 return palette.get(c);
}
function ring(n){
 if(!ringPoints.has(n))ringPoints.set(n,Array.from({length:n},(_,i)=>[Math.sin(i*2*Math.PI/n),Math.cos(i*2*Math.PI/n)]));
 return ringPoints.get(n);
}
class Batch{
 constructor(){this.p=[];this.c=[];this.t=[];}
 point(c,x,y,z){
  this.p.push(x,y,z);const d=rgb(c);this.c.push(d[0],d[1],d[2]);
 }
 // Connect closed sections using shared vertex normals. End caps use separate
 // vertices to keep sharp cut edges on plate, greaves and grips.
 sides(base,n,count){
  for(let r=1;r<count;r++){
   const j=base+n*(r-1);
   for(let i=0;i<n;i++){
    const a=j+i,b=j+(i+1)%n;
    this.t.push(a,b,a+n,b,b+n,a+n);
   }
  }
 }
 cap(c,j,n,top){
  const base=this.p.length/3;
  for(let i=0;i<n;i++){const a=3*(i+j);this.point(c,this.p[a],this.p[a+1],this.p[a+2]);}
  for(let i=1;i<n-1;i++)this.t.push(base,base+i+(top?0:1),base+i+(top?1:0));
 }
 loft(c,rows,n=10,caps=true,twist=0){
  const base=this.p.length/3;
  for(const [y,w,d=w,z=0,x=0] of rows)for(const [u,v] of ring(n)){
   this.point(c,x+w*u,y+twist*Math.abs(u),z+d*v);
  }
  this.sides(base,n,rows.length);
  if(caps){this.cap(c,base,n,false);this.cap(c,base+n*(rows.length-1),n,true);}
 }
 oval(c,x,y,z,w,h,d,n=8){
  this.loft(c,[[-1,.012],[-.75,.68],[-.05,1],[.70,.72],[1,.01]].map(([a,b])=>[y+h*a,w*b,d*b,z,x]),n,false);
 }
 rod(c,a,b,r,t=r,n=7,caps=true){
  const u=V(...b).sub(V(...a)).normalize(),v=V(0,0,1);
  if(Math.abs(u.z)>.92)v.set(0,1,0);
  const x=V().crossVectors(u,v).normalize(),z=V().crossVectors(x,u);
  const base=this.p.length/3;
  for(const [p,w] of [[a,r],[b,t]])for(const [s,h] of ring(n)){
   this.point(c,p[0]+w*(x.x*s+z.x*h),p[1]+w*(x.y*s+z.y*h),p[2]+w*(x.z*s+z.z*h));
  }
  this.sides(base,n,2);
  if(caps){this.cap(c,base,n,false);this.cap(c,base+n,n,true);}
 }
 rail(c,points,r,n=6){for(let i=1;i<points.length;i++)this.rod(c,points[i-1],points[i],r,r,n,false);}
 // Convex polygon or slightly curved cloth panel. Both faces are visible.
 panel(c,points){
  const b=this.p.length/3;for(const p of points)this.point(c,...p);
  for(let i=1;i<points.length-1;i++)this.t.push(b,b+i,b+i+1);
 }
 box(c,x,y,z,w,h,d){
  const a=w/2,b=h/2,e=d/2,q=[[-a,-b,-e],[a,-b,-e],[a,b,-e],[-a,b,-e],[-a,-b,e],[a,-b,e],[a,b,e],[-a,b,e]].map(([i,j,k])=>[i+x,j+y,k+z]);
  for(const f of [[0,3,2,1],[4,5,6,7],[1,2,6,5],[0,4,7,3],[3,7,6,2],[0,1,5,4]])this.panel(c,f.map(i=>q[i]));
 }
 finish(s){
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(this.p,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(this.c,3));
  geo.setIndex(this.t);geo.scale(s,s,s);geo.computeVertexNormals();geo.computeBoundingSphere();
  return geo;
 }
}
function body(m,t,c,white){
 const heavy=t==='r',royal=t==='k',light=t==='b'||t==='q',rider=t==='n';
 const w=heavy?146:royal?119:t==='q'?87:102;
 const trim=c.edge, front=t==='b'&&white?0x555565:light?c.cloth:c.metal,depth=heavy?125:light?81:96;
 // Quilted tunic, fitted shell, edge binding and standing collar.
 m.loft(c.hide,[[-52,w*.68,54],[10,w*.8,60],[120,w*.78,62],[277,w*.91,67]]);
 m.loft(front,[[26,w*.9,depth*.81],[95,w*.86,depth*.85],[173,w*.95,depth*.94,7],[237,w*1.09,depth,8],[286,w*1.14,depth*.88,3],[320,w,depth*.71,0],[345,58,55]],12);
 if(!light)for(let k=0;k<2;k++){
  const f=52+k*51,wr=w*(.955+k*.022),d=depth*(.90+.05*k);
  m.loft(k?c.metal:c.steel,[[f,wr,d,3],[f+10,wr+1,d+2,3],[f+57,wr-6,d-3,4]],12,true,12);
  m.loft(trim,[[f,wr+2,d+2,3],[f+5,wr+2,d+2,3]],12,false,12);
 }
 m.loft(heavy?c.pad:c.deep,[[318,73,74],[345,79,70],[380,69,64],[390,70,64]]);
 m.loft(trim,[[377,72,68],[384,72,68]],12,false);
 if(royal||t==='q'){
  // Draped mantle with two faceted folds and a lining revealed at the edges.
  const hem=royal?(white?75:-410):(white?-314:-203);
  for(const s of [-1,1]){
   const q=[[0,343,-74],[s*157,314,-43],[s*(royal?231:183),hem+65,-118],[s*136,hem,-176],[0,hem+12,-152]];
   m.panel(white?c.cloth:c.deep,q);
   m.panel(c.dye,[q[1],q[2],[s*178,hem+77,-138],[s*121,284,-82]]);
   m.panel(white?0xd3bc90:0x571c30,[q[0],[s*76,300,-95],q[3],q[4]]);
   m.rail(white?c.deep:c.edge,[[s*5,hem+38,-164],[s*133,hem+28,-176],[s*(royal?228:179),hem+89,-122]],5);
   m.rail(trim,[q[1],q[2],q[3],q[4]],3.8);
   m.panel(royal?c.deep:c.steel,[[0,345,60],[s*115,337,36],[s*142,318,30],[s*114,266,65],[0,255,depth+16]]);
   m.rail(trim,[[0,254,depth+19],[s*114,267,67],[s*142,318,30]],4);
  }
  m.oval(trim,0,264,depth+20,20,25,9);m.oval(c.gem,0,264,depth+26,12,16,8);
 }
 if(heavy){
  for(const s of [-1,1]){
   m.rail(c.hide,[[s*70,341,-16],[s*93,315,61],[s*105,279,90]],11);
   m.oval(trim,s*105,279,90,17,19,8,7);
   if(!white)for(let j=0;j<3;j++){
    const x=s*(38+j*32);
    m.rail(c.steel,[[x*.93,150,118-j*j*5],[x,234,134-j*j*5],[x,295,108-j*j*5]],5);
   }
  }
 }
 if(t==='b'||t==='q'){
  for(const s of [-1,1])m.rail(t==='b'?trim:c.deep,[[s*12,40,depth*.89],[s*21,177,depth+8],[s*22,248,depth+10],[s*8,327,68]],2.6);
  for(let i=0;i<6;i++){
   const y=78+32*i,z=depth*.85+i*4;
   m.rod(trim,[-23,y,z+6],[23,y,z+6],2.2,2.2,5);
   for(const a of [-19,19])m.oval(c.bright,a,y,z+7,5,5,4,5);
  }
 }else if(!royal){
  m.rail(trim,[[0,64,depth*.94],[0,213,depth+11],[0,309,depth*.83]],4);
  for(const s of [-1,1])m.rail(c.steel,[[s*78,314,64],[s*54,262,depth*.91],[0,224,depth+12]],8);
  m.oval(c.deep,0,231,depth+14,24,29,8);m.oval(trim,0,231,depth+21,13,15,5,6);
 }
 // Redingote panels stop above the knee. The swordsman's lining is asymmetric.
 if(!rider){
  const h=heavy?147:royal?160:t==='q'?202:111,flared=t==='q'?1.55:1.16;
  const hem=heavy&&white||royal&&white?c.cloth:light?front:c.deep;
  m.loft(hem,[[-h,w*flared,depth*.99,0],[-h+56,w*(flared-.1),depth*.91,0],[-25,w*1.05,depth*.88],[45,w*.92,depth*.8]],14);
  m.loft(t==='b'||heavy&&white?c.dye:trim,[[-h-4,w*flared+1,depth+1],[-h+5,w*flared+1,depth+1]],14,false);
  if(heavy&&white||t==='q'){
   const a=heavy?26:51;
   m.panel(c.deep,[[0,3,depth*.89],[-a,-h,depth+3],[a,-h,depth+3]]);
   for(const s of [-1,1])m.rail(c.edge,[[0,3,depth*.89],[a*s,-h,depth+4]],3);
  }
  if(t==='b'){
   m.panel(c.deep,[[-65,9,-46],[-114,6,0],[-143,-203,-84],[-110,-282,-122],[-69,-146,-108]]);
   m.loft(c.deep,[[0,w,depth+.5],[30,w*.96,depth]],12);
   m.rail(trim,[[-113,7,5],[-145,-203,-84],[-110,-282,-120]],4);
  }else for(const s of [-1,1]){
   m.rail(trim,[[s*44,17,depth*.75],[s*68,-h,depth*.93]],3.5);
   if(!white&&!light||royal){
    for(let j=0;j<3;j++){
    const y=-24-j*43,x=s*w*(.82+j*.085),z=depth*.63;
     m.box(c.steel,x,y,z,w*.44,53,14);
     m.box(trim,x,y-22,z+6,w*.46,4,5);
    }
   }
  }
 }
 if(t!=='b')m.loft(c.hide,[[5,w*1.035,depth*.95],[37,w*1.01,depth*.91]],14);
 m.box(trim,0,21,depth*.93,57,34,11);m.box(c.shoe,0,21,depth*.93+7,42,20,7);m.box(trim,13,21,depth*.93+12,22,5,5);
 if(t==='b'||t==='k'){
  m.rod(c.hide,[w*.8,43,-56],[w*1.66,-240,-199],16,10,7);
  m.rod(trim,[w*1.61,-221,-190],[w*1.67,-246,-202],12,10);
 }
}
function arms(top,fore,t,c,s,white){
 const tower=t==='r',duelist=t==='b',queen=t==='q',heavy=tower||t==='k';
 const w=tower?61:duelist&&white?52:queen?32:41;
 const sleeve=heavy&&!white||t==='n'?c.metal:c.cloth;
 top.loft(sleeve,[[-174,29,28,12,28*s],[-145,w*.84,w*.85,12,22*s],[-101,w,w,8,18*s],[-47,w*.97,w,4,11*s],[2,w*.85,w*.85,0,0],[20,w*.6,w*.6,0,0]],8);
 if(!queen&&(s<0||!duelist||white)){
  const q=w+(heavy?26:16),mantle=heavy&&white;
  const hem=mantle?-98:-58;
  top.loft(mantle?c.cloth:duelist&&!white?c.steel:c.metal,[[hem,q,q,3,9*s],[-19,q+2,q+3,0,4*s],[16,q*.93,q*.92],[40,q*.58,q*.55],[52,q*.20,q*.2]],white?10:7);
  top.loft(mantle?c.deep:c.edge,[[hem-1,q+2,q+2,3,9*s],[hem+(mantle?14:7),q+3,q+4,3,9*s]],white?10:7,false);
  if(heavy&&!white)for(let i=0;i<2;i++){
   const y=-126+i*33,x=(19-i*4)*s,r=w+6+i*7;
   top.loft(c.steel,[[y,r,r,7,x],[y+44,r-7,r-7,6,x]],7);
   top.loft(c.edge,[[y,r+1,r+1,7,x],[y+5,r+1,r+1,7,x]],7,false);
  }
  top.oval(c.edge,s*(q+6),-16,1,6,20,20,6);
  top.oval(c.deep,s*(q+11),-16,1,5,13,13,6);
 }
 if(duelist||!white&&t==='p'){
  for(let i=0;i<6;i++){
   const x=Math.sin(i*Math.PI/3)*w,z=Math.cos(i*Math.PI/3)*w;
   top.rail(c.deep,[[x*.81+7*s,-49,z*.80],[x+19*s,-98,z+8],[x*.78+23*s,-146,z*.78+12]],5,5);
  }
 }else if(queen){
  top.loft(c.deep,[[-53,42,42,3,9*s],[-28,43,41,2,6*s],[21,36,38],[35,16,18]],8);
 }
 const cuff=duelist?c.hide:c.metal;
 fore.oval(c.steel,0,0,0,35,36,35,7);
 fore.rod(c.shoe,[0,-5,7],[0,-110,138],30,21,8);
 fore.rod(cuff,[0,-19,24],[0,-95,121],38,24,8);
 fore.rod(c.edge,[0,-20,25],[0,-25,32],39,39,8);
 fore.rod(c.pad,[0,-80,101],[0,-88,113],29,27,8);
 fore.rod(c.edge,[0,-95,121],[0,-99,126],26,26,8);
 if(heavy){
  for(const y of [32,52]){
   const r=43-y*.13;
   fore.rod(c.steel,[0,-y,1.25*y],[0,-y-12,1.25*y+15],r,r-4,8);
   fore.rod(c.edge,[0,-y,1.25*y],[0,-y-3,1.25*y+4],r+1,r,8,false);
  }
 }else if(queen){
  fore.rod(c.deep,[0,-63,80],[0,-94,119],34,25,8);
  fore.oval(c.edge,s*30,-75,98,5,10,10,6);
 }
 if(duelist&&white){
  fore.rod(c.cloth,[0,-16,20],[0,-37,46],37,51,9);
  fore.rod(c.cloth,[0,-37,46],[0,-63,79],51,34,9);
  for(const x of [-37,37])fore.rail(c.deep,[[x,-16,20],[x*1.38,-37,46],[x*.91,-63,79]],5,5);
  fore.rod(c.edge,[0,-63,79],[0,-67,84],35,32,8);
 }
}
function hand(m,t,c,s,white){
 if(t==='r')return rookPalm(m,c,s);
 // Four overlapping curled digits follow an imaginary 18 mm grip.
 // The thumb crosses the top two. The other hand can open for balance.
 const free=s>0&&(t==='b'||t==='q'||t==='n');
 const plate=t==='k'||t==='n',glove=t==='q'||t==='k'?c.deep:t==='n'?c.hide:plate?c.steel:c.hide;
 const finger=t==='n'?c.hide:t==='k'?c.edge:plate?c.metal:t==='b'||t==='q'?(white?0xd1a17b:0xaa7155):glove;
 const d={p:.93,r:1.19,b:.97,q:.82,n:1.04,k:1.09}[t];
 const palm=t==='k'?c.deep:t==='n'?c.steel:plate?c.metal:glove;
 m.oval(glove,s*9*d,0,-11*d,18*d,31*d,19*d,7);
 if(plate){
  m.loft(palm,[[-24*d,3*d,12*d,-9*d,s*19*d],[-16*d,7*d,17*d,-8*d,s*22*d],[17*d,7*d,17*d,-8*d,s*22*d],[22*d,4*d,11*d,-11*d,s*19*d]],7);
  if(t==='k'){
   m.oval(c.edge,s*28*d,1,-10*d,4*d,15*d,12*d,8);
   m.oval(c.gem,s*32*d,1,-10*d,4*d,10*d,7*d,6);
  }else{
   m.rail(c.edge,[[s*26*d,-16*d,-21*d],[s*31*d,0,-7*d],[s*26*d,16*d,-21*d]],2.5*d);
  }
 }else{
  m.oval(palm,s*17*d,0,-5*d,11*d,24*d,16*d,7);
  m.rod(c.pad,[s*22*d,-15*d,-13*d],[s*25*d,15*d,-11*d],3*d);
 }
 for(let i=0;i<4;i++){
  const y=(15-i*10.5)*d;
  const a=[s*21*d,y,3*d],b=[s*11*d,y,15*d],z=free?(t==='b'?43:t==='q'?35:27)+4*(3-i):7;
  const end=free?[-s*(7+(i===1?6:2))*d,y+(3-i*4)*d,z*d]:[-s*12*d,y,z*d];
  if(t==='q'&&s<0&&i===0){
   // Index finger curls along the trigger while three fingers close on the stock.
   const pad=[-13,14,22],tip=[2,13,21];
   m.rod(finger,a,pad,5.4,4.3,6);m.rod(finger,pad,tip,4.3,3.9,6);
   continue;
  }
  m.rod(finger,a,b,6.5*d,5.9*d,5,false);
  if(free){
   const bend=[s*7*d,y+(2-i)*d,(z-8)*d];
   m.rod(finger,b,bend,5.8*d,5.1*d,6,false);
   m.rod(finger,bend,end,5.3*d,4.1*d,6);
   m.oval(finger,...end,4*d,4*d,4*d,5);
  }else m.rod(finger,b,end,5.8*d,4.5*d,5);
  if(plate)m.box(i===0?c.edge:c.bright,s*17*d,y,9*d,9*d,7*d,9*d);
 }
 if(t==='b'){
  for(let k=-1;k<2;k++)m.rod(c.edge,[s*25*d,k*8,-11],[s*27*d,k*8+4,4],1.6);
 }
 if(t==='p'){
  m.rail(c.pad,[[s*24,-13,-11],[s*29,-7,-4],[s*28,1,0],[s*23,16,2]],3.4);
  m.oval(c.steel,s*29,-6,-3,2.5,3.2,3.2,6);
 }
 if(t==='q')m.oval(c.edge,s*27,0,-4,2,5,7,6);
 const thumb=[-s*6*d,24*d,-11*d];
 m.rod(glove,[s*12*d,20*d,-14*d],thumb,11*d,9*d,6,false);
 m.rod(finger,thumb,[-s*(free?18:15)*d,9*d,11*d],9*d,7*d,6);
 // Lance and spear use a canted grip. Rotate every phalanx with the shaft.
 if(s<0&&(t==='p'||t==='n'))for(let i=1;i<m.p.length;i+=3){
  const y=m.p[i],z=m.p[i+1];
  m.p[i]=.866*y-.5*z;m.p[i+1]=.5*y+.866*z;
 }
}
function armsRight(m,t,c,white){
 if(t!=='p'&&t!=='n'&&t!=='r'){
  m.rod(c.hide,[0,-71,0],[0,57,0],11,12,8);
  for(let i=-54;i<=53;i+=18)m.rod(c.pad,[0,i,0],[0,i+3,0],12,12,7,false);
 }
 if(t==='r'){
  m.rod(c.hide,[0,-HEEL+22,0],[0,TOP,0],RADIUS,RADIUS,20);
  for(let y of [-77,-56,45])m.rod(c.pad,[0,y,0],[0,y+4,0],15.05,15.05,20,false);
  for(let y of [289,302])m.rod(c.edge,[0,y,0],[0,y+9,0],20,20,8);
  // Flush ferrule. A protruding ball would snag closed fingers during
  // axial slip, while this brass cap can pass through the same channel.
  const ferrule=Array.from({length:7},(_,i)=>{
   const a=i*Math.PI/12;
   return [-HEEL-RADIUS*Math.cos(a),Math.max(.01,RADIUS*Math.sin(a))];
  });
  m.loft(c.edge,[...ferrule,[-HEEL+22,RADIUS]],20);
  m.rod(c.deep,[0,-HEEL+6,0],[0,-HEEL+13,0],15.05,15.05,20,false);
  m.box(c.steel,0,395,0,119,138,220);
  for(let s of [-1,1]){
   m.box(c.edge,0,395,s*106,125,147,17);
   m.box(c.metal,0,395,s*128,138,157,28);
   m.rod(c.edge,[s*57,395,0],[s*65,395,0],47,47,12);
   m.rod(c.deep,[s*65,395,0],[s*70,395,0],37,37,12);
   m.box(c.bright,s*71,390,0,6,32,29);
   for(let j of [-1,0,1])m.box(c.bright,s*71,411,j*14,6,11,9);
  }
 }else if(t==='p'||t==='n'){
  const len=t==='p'?716:860,p=(y,x=0)=>[x,y*.866,y*.5];
  m.rod(c.hide,p(-332),p(len-106),12,9,8);
  for(let i=-51;i<=54;i+=17)m.rod(c.pad,p(i),p(i+3),13,13,7,false);
  m.rod(c.edge,p(-345),p(-307),14,13);
  m.rod(c.edge,p(len-155),p(len-109),13,12);
  m.rod(c.steel,p(len-118),p(len-82),12,29,4,false);
  m.rod(c.bright,p(len-82),p(len),29,1,4);
  if(t==='n'){
   const u=p(len-147),v=p(len-235),tip=[-89,u[1]-81,u[2]-180];
   m.panel(c.dye,[u,v,[-47,v[1]-12,v[2]-75],tip]);
   m.rail(c.edge,[u,tip],3);
  }
 }else if(t==='b'||t==='k'){
  const h=t==='b'?620:560,w=t==='b'?17:32;
  m.oval(c.edge,0,-83,0,16,21,16,7);
  m.rod(c.edge,[-92,66,0],[92,66,0],9,9);
  if(t==='b'){
   m.rail(c.edge,[[0,-58,0],[-29,-52,24],[-49,-3,37],[-41,55,27],[0,67,0]],5.8,6);
   m.loft(c.steel,[[39,19,19],[56,39,39],[65,28,28]],10);
  }
  for(const s of [-1,1]){
   const lo=[0,70,9*s],hi=[0,h-50,5*s],tip=[0,h,0];
   for(const f of [-1,1])m.panel(f*s>0?0xf0f6fa:0x8496af,[lo,[f*w,70,0],[f*(w*.6),h-69,0],tip,hi]);
  }
  m.box(c.deep,0,66,0,29,25,21);
  m.oval(c.gem,0,66,12,7,7,6,6);
 }else{
  // Compact travel crossbow. The bolt points down local +Z.
  m.box(c.hide,0,43,107,39,36,485);
  m.rail(c.edge,[[0,26,22],[0,17,22],[0,10,18]],2.5,6);
  m.rail(c.steel,[[0,26,37],[0,3,34],[0,0,11]],2.4,6);
  m.box(c.steel,0,63,175,20,9,359);
  m.box(c.edge,0,42,270,45,48,31);
  for(const s of [-1,1]){
   const tip=[s*245,49,158];
   m.rail(c.deep,[[0,42,268],[s*117,44,263],[s*198,45,224],tip],12,7);
   m.rod(c.edge,tip,[0,66,16],2.25,2.25,5);
   m.oval(c.edge,...tip,9,10,9,6);
  }
  m.rod(c.pad,[0,71,8],[0,71,382],4,5,6);
  m.rod(c.bright,[0,71,370],[0,71,420],13,1,5);
 }
}
function shield(m,t,c,white){
 // Broad enarmes and a grip on the inner face. Chamfered sides for black.
 const royal=t==='k',r=t==='r',w=r?194:royal?156:133,h=r?366:royal?250:290;
 const shape=royal?[[0,-1],[-.84,-.53],[-1,.78],[-.46,.94],[0,1],[.46,.94],[1,.78],[.84,-.53]]:
 white?[[-1,.85],[-.75,1],[.75,1],[1,.85],[1,-.62],[.78,-.87],[.37,-1],[-.37,-1],[-.78,-.87],[-1,-.62]]:
 [[-.79,1],[.79,1],[1,.86],[1,-.85],[.79,-1],[-.79,-1],[-1,-.85],[-1,.86]];
 const p=(x,y,z)=>[x*w-14,y*h-10,z-Math.abs(x)*22];
 const base=shape.map(([x,y])=>p(x,y,88));
 const front=shape.map(([x,y])=>p(x,y,120));
 if(!r){
  m.rod(c.hide,[0,-89,0],[0,85,0],11);
  for(const i of [-1,1])m.rod(c.edge,[0,i*80,0],p(0,80*i/h,90),12);
 }
 for(const i of [-1,1]){
  const a=-14+i*w*.56;
  m.box(c.pad,a,0,68,w*.08,h*1.32,11);
  for(const y of [h*.46,-h*.46])m.oval(c.edge,a,y,62,8,8,5,6);
  if(r)for(const y of [-42,104]){
   m.box(c.edge,a,y,58,26,35,14);
   m.oval(c.steel,a,y,48,9,9,6,6);
  }
 }
 m.panel(c.hide,base);
 for(let i=0;i<shape.length;i++){
  const a=front[i],j=(i+1)%shape.length,b=front[j];
  m.panel(c.steel,[a,b,base[j],base[i]]);
  m.panel(white?c.cloth:r?c.deep:c.metal,[a,b,p(0,0,120)]);
  m.rod(c.edge,a,b,7,7,6,false);
  const [x,y]=shape[i];m.oval(c.bright,...p(.9*x,.93*y,123),4,4,4,5);
 }
 m.box(white?c.deep:c.dye,-14,-9,121,w*.38,h*1.92,6);
 // Heraldry is geometric so it stays sharp even near the camera.
 for(const s of [-1,1]){
  const line=(x,y)=>p(s*x,y,128);
  m.rail(c.edge,[line(.19,-.86),line(.19,.86)],2.8);
  if(r){
   m.rail(c.edge,[line(.77,.80),line(.77,.68),line(.29,.48),line(.29,.31),line(.64,.45)],4);
   m.rail(c.edge,[line(.71,-.54),line(.31,-.44),line(.31,-.64)],4);
   m.rail(c.edge,[line(.33,.67),line(.51,.77),line(.51,.91)],4);
  }else if(royal){
   m.rail(c.edge,[line(.67,.43),line(.53,.19),line(.61,.61),line(.24,.43),line(0,.72)],4);
  }
 }
 m.rod(c.edge,[-14,16,122],[-14,16,135],w*.49,w*.49,12);
 m.rod(c.steel,[-14,16,135],[-14,16,140],w*.40,w*.40,12);
 m.oval(c.gem,-14,16,141,w*.22,w*.22,18,r?6:8);
 if(r||royal)for(const [a,b] of ring(8)){
  m.oval(c.edge,-14+a*w*.326,16+b*w*.326,141,5,5,4,5);
 }
}
// Two leather enarmes wrap the bracer. Each half runs from a rivet around the
// arm to a seam. The last two ribbons connect the moving plate to the handle.
// Only this small geometry is per actor. Rigid meshes remain shared.
const strips=6,rows=9,section=[[-1,-1],[1,-1],[1,1],[-1,1]],ribbons=new WeakMap();
function makeHarness(guard,c){
 const batch=new Batch();
 for(let i=0;i<strips;i++)for(let j=0;j<rows;j++){
  const a=batch.p.length/3;
  for(const [,z] of section)batch.point(i>=4?c.edge:z===1?c.pad:c.hide,0,0,0);
  if(j)for(let x=a;x<a+4;x++){
   const next=x===a+3?a:x+1;
   batch.t.push(x-4,x,next,next,next-4,x-4);
  }
 }
 const geo=batch.finish(1);
 geo.attributes.position.setUsage(T.DynamicDrawUsage);
 geo.attributes.normal.setUsage(T.DynamicDrawUsage);
 geo.boundingSphere=new T.Sphere(V(0,0,0),.6);
 const bands=new T.Mesh(geo,skin);
 bands.name='enarmes';
 bands.userData.flexible=true;
 ribbons.set(guard,bands);
 guard.add(bands);
}
const sat=x=>Math.min(1,Math.max(0,x));
const ramp=x=>{const u=sat(x);return u*u*(3-2*u);};
const forces={hammer:1.72,lance:1.59,spear:.81,bolt:.57,sword:1.06,rapier:.82,ram:.92};
// Evaluate a damped response from absolute event times. No state accumulates
// when seeking or replaying. Impact coordinates belong to guard, not the plate.
export function shieldReaction(fighter,events,side,t){
 if(fighter.type!=='r')return;
 const {guard,shield}=fighter.joints,unit=fighter.scale*.001;
 const bands=ribbons.get(guard),geo=bands.geometry,xyz=geo.attributes.position;
 let torque=0,travel=0,tension=0,release=-Infinity,freedom=1;
 for(const e of events){
  const own=e.side===side;
  if(own?e.style!=='ram'||e.kind==='dodge'||e.kind==='feint':e.kind!=='shield')continue;
  const load=e.power*(forces[e.style]??1),age=t-e.at;
  if(load>1.08)release=Math.max(release,age-.105);
  // The boss stays pinned to the animated strike for its first 100 ms.
  freedom=Math.min(freedom,ramp((Math.abs(age-.05)-.051)/.10));
  if(age<0||age>.9)continue;
  torque+=load*Math.exp(-7.5*age)*Math.sin(23*age);
  tension=Math.max(tension,load*ramp(age/.037)*Math.exp(-6*age));
  const dt=Math.max(0,age-.1);
  travel+=load*Math.exp(-8*dt)*Math.sin(19*dt);
 }
 const torn=release>0,drop=ramp(release/.19);
 const kick=torn?Math.exp(-5*release)*Math.sin(release*18):0;
 const inverse=guard.quaternion.clone().invert();
 const along=guard.position.clone().negate().normalize().applyQuaternion(inverse);
 const lateral=V(1,0,0).applyQuaternion(inverse),back=V().crossVectors(along,lateral);
 const offset=(40*travel+14*drop)*freedom;
 shield.rotation.set(-.13*torque-.105*drop,.17*torque+.12*kick,.13*drop+.14*kick);
 const boss=V(-14,12,145);
 shield.position.copy(boss).sub(boss.applyQuaternion(shield.quaternion))
  .addScaledVector(along,offset).multiplyScalar(unit);
 bands.userData.torn=torn;
 bands.userData.tension=sat(tension);
 const down=torn?V(0,-1,0).applyQuaternion(guard.getWorldQuaternion(new T.Quaternion()).invert()):null;
 const anchor=V(),center=V(),point=V(),span=V(),dangling=V(),width=V(),depth=V();
 let cursor=0;
 for(let i=0;i<strips;i++){
  const sign=i%2?1:-1,link=i>=4,proximal=i>=2;
  const radius=(proximal?46:33)+3*(1-sat(tension));
  anchor.set(link?-14:-14+sign*108.64,link?sign*80:proximal?104:-42,link?89:51)
   .applyQuaternion(shield.quaternion).addScaledVector(shield.position,1/unit);
  center.copy(along).multiplyScalar((proximal?144:66)+.28*offset);
  span.copy(center).addScaledVector(lateral,radius*sign);
  for(let j=0;j<rows;j++){
   const u=j/(rows-1);
   if(link){
    point.set(0,sign*80,0).lerp(anchor,u);
    width.set(11,0,0);depth.set(0,9,0);
   }else{
    if(j<4){
     point.copy(anchor).lerp(span,u*2);
     point.addScaledVector(lateral,sign*(1-sat(tension))*14*Math.sin(u*Math.PI*2));
     depth.copy(lateral).multiplyScalar(sign*3.5);
    }else{
     const angle=Math.PI*(u-.5);
     depth.copy(lateral).multiplyScalar(sign*Math.cos(angle)).addScaledVector(back,Math.sin(angle));
     point.copy(center).addScaledVector(depth,radius);
     depth.multiplyScalar(3.5);
    }
    width.copy(along).multiplyScalar((proximal?15:12)*(1-.16*sat(tension)));
    if(proximal&&torn){
     // Both ends stay riveted. They whip outward and settle under gravity.
     dangling.copy(anchor).addScaledVector(down,u*(211-92*kick))
      .addScaledVector(lateral,sign*u*(43+134*kick)).addScaledVector(back,69*Math.sin(u*2));
     point.lerp(dangling,ramp(release/.11));
     width.multiplyScalar(1-drop*u).addScaledVector(lateral,14*drop*u);
    }
   }
   for(const [x,z] of section)xyz.setXYZ(cursor++,unit*(point.x+x*width.x+z*depth.x),
    unit*(point.y+x*width.y+z*depth.y),unit*(point.z+x*width.z+z*depth.z));
  }
 }
 xyz.needsUpdate=true;
 geo.computeVertexNormals();
}
function dagger(m,c){
 m.rod(c.hide,[0,-72,0],[0,51,0],10,10);
 m.rod(c.edge,[-51,48,0],[51,48,0],7,7);
 m.oval(c.edge,0,-78,0,13,16,13,6);
 m.rod(c.steel,[0,52,0],[0,99,0],12,20,4);
 m.rod(c.bright,[0,98,0],[0,360,0],20,1,4);
}
function leg(upper,lower,sole,t,c,s){
 const tower=t==='r',heavy=t==='k'||t==='n'||tower;
 const w=tower?66:heavy?55:46;
 const cover=t==='q'?.53:.73;
 if(t!=='n')upper.loft(tower?c.pad:c.hide,[[-226,32,36,14],[-174,w*.91,w*.92,12],[-116,w*.96,w,8],[-42,w*cover,w*.79],[21,w*cover*.7,w*.75]],8);
 else upper.rod(c.steel,[0,0,0],[s*133,-138,108],56,40,8);
 const ankle=t==='n'?[0,-188,-72]:[0,-215,-15];
 lower.oval(heavy?c.metal:c.hide,0,0,0,39,40,41);
 if(heavy){
  lower.oval(c.steel,0,0,31,36,41,20,7);
  lower.oval(c.edge,s*36,-4,2,9,15,15,6);
 }
 lower.rod(c.shoe,[0,-6,0],ankle,34,28,8);
 const u=a=>ankle.map(x=>x*a);
 lower.rod(heavy?c.metal:c.hide,u(.24),u(.78),42,31,8);
 lower.rod(c.pad,u(.18),u(.31),44,45,8);
 lower.rod(c.edge,u(.23),u(.26),46,46,8,false);
 sole.loft(c.shoe,[[-48,34,75,30],[-32,34,75,30],[-12,33,63,20],[2,31,42,0],[24,28,30,0]],8);
 sole.loft(c.hide,[[-50,36,77,30],[-41,36,77,30]],8);
 sole.rod(c.pad,[0,-3,0],[0,11,0],34,33,8,false);
 if(t==='n'){
  sole.rod(c.edge,[-49,-51,24],[49,-51,24],9);
  sole.rail(c.edge,[[s*48,-47,23],[s*52,54,16],[s*14,183,66]],6);
 }
}
function steed(m,c,white){
 const hide=white?0xa7a7a7:0x63352a,mane=white?0x62565a:0x261923;
 m.oval(hide,0,466,-45,white?137:146,168,309,12);
 m.oval(hide,0,477,-220,149,164,165,10);
 m.oval(hide,0,470,132,white?140:156,161,138,10);
 m.rod(hide,[0,506,137],[0,757,299],118,77,10);
 m.oval(hide,0,744,317,85,108,98,10);
 m.rod(hide,[0,767,326],[0,639,434],79,56,10);
 m.oval(white?0x8b8283:0x442224,0,625,451,60,55,61);
 m.oval(mane,0,451,-351,44,157,49);
 m.rod(mane,[0,437,-344],[0,187,-418],33,48,8);
 m.rod(mane,[0,187,-418],[11,101,-437],47,7,8);
 m.rail(mane,[[0,570,72],[0,716,169],[0,807,245],[0,832,320],[0,800,378]],42,8);
 m.oval(c.steel,0,606,-53,169,65,213);
 m.oval(c.hide,0,645,-58,150,51,159);
 for(const s of [-1,1]){
  m.rod(hide,[s*48,795,298],[s*69,908,300],27,4,6);
  m.oval(mane,s*59,637,480,6,8,12,6);
  m.oval(0x19131b,s*76,749,372,11,15,14,6);
  m.oval(0xfff0bd,s*85,754,377,4,5,5,5);
  m.rail(c.hide,[[s*72,818,301],[s*95,738,335],[s*67,663,442],[s*61,638,463]],9);
  m.rail(c.hide,[[s*66,669,447],[s*132,683,264],[s*151,744,152],[s*112,844,99]],5);
  m.oval(c.edge,s*88,734,338,11,21,21,7);
  m.oval(c.edge,s*68,657,446,8,13,13,7);
  const blanket=[[s*155,620,130],[s*152,598,-209],[s*164,383,-250],[s*170,335,-104],[s*165,372,99]];
  m.panel(white?c.cloth:c.steel,blanket);m.rail(c.deep,blanket.slice(2),17);m.rail(c.edge,blanket,6);
  m.oval(c.dye,s*166,470,-182,7,36,36,8);
 }
 m.rod(c.edge,[-63,671,455],[63,671,455],8);
 m.panel(c.metal,[[0,719,448],[-60,802,388],[0,852,339],[60,802,388]]);
 m.oval(c.gem,0,799,398,17,24,9,6);
}
// All poses use neutral transforms. Weapon and guard each include the grip.
// A rider's hip is in the saddle, horse legs are independently animated.
export function createFighter(type,color){
 if(!Object.hasOwn(size,type)||!Object.hasOwn(colors,color))throw new TypeError('Unknown piece');
 const t=type,c=colors[color],white=color==='w',rider=t==='n';
 const scale=size[t],s=scale*.001,key=color+t;
 const root=new T.Group();root.name=key;root.userData={type,color};
 const joints={},digits={};
 function joint(name,parent,x=0,y=0,z=0){
  const o=new T.Group();o.name=name;o.position.set(x*s,y*s,z*s);
  parent.add(o);return joints[name]=o;
 }
 function paint(o,draw,factor=s){
  const id=key+o.name;
  let g=pool.get(id);
  if(!g){const b=new Batch();draw(b);g=b.finish(factor);pool.set(id,g);}
  const mesh=new T.Mesh(g,skin);mesh.name=o.name+'-mesh';
  mesh.castShadow=mesh.receiveShadow=true;
  o.add(mesh);
 }
 const y=rider?.735/s:480,z=rider?-.075/s:0;
 const torso=joint('torso',root,0,y,z);
 paint(torso,m=>body(m,t,c,white));
 const head=joint('head',torso,0,380,6);
 addHead(head,type,color,scale);
 for(const side of [-1,1]){
  const label=side===1?'left':'right';
  const x=side*(t==='r'?167:t==='k'?140:t==='q'?103:120);
  const arm=joint(label+'Arm',torso,x,310,t==='b'?-side*15:0);
  const fore=joint(label+'Fore',arm,side*28,-165,12);
  if(!pool.has(key+arm.name)){
   const a=new Batch(),b=new Batch();arms(a,b,t,c,side,white);
   pool.set(key+arm.name,a.finish(s));pool.set(key+fore.name,b.finish(s));
  }
  paint(arm);paint(fore);
  const hold=joint(side<0?'weapon':'guard',fore,0,-121,154);
  if(side<0){
   paint(hold,m=>{hand(m,t,c,side,white);if(t!=='q'&&t!=='r')armsRight(m,t,c,white);});
   if(t==='r'){
    const hammer=joint('hammer',hold);
    paint(hammer,m=>armsRight(m,t,c,white));
    hammer.children[0].userData.flexible=true;
   }
   if(t==='q'){
    paint(joint('crossbow',hold),m=>armsRight(m,t,c,white));
    paint(joint('dagger',hold),m=>dagger(m,c));joints.dagger.visible=false;
   }
   joint('weaponTip',hold,...reach[t]);
  }else{
   paint(hold,m=>{
    hand(m,t,c,side,white);
    if('pk'.includes(t))shield(m,t,c,white);
    if(t==='r')m.rod(c.hide,[0,-89,0],[0,89,0],13,13,20);
   });
   if('pk'.includes(t))joints.shield=hold;
   if(t==='r'){
    const plate=joint('shield',hold);
    paint(plate,m=>shield(m,t,c,white));
    plate.children[0].userData.flexible=true;
    makeHarness(hold,c);
    shieldReaction({type,joints,scale},[],1,0);
   }
  }
  if(t==='r'){
   digits[hold.name]=createDigits(hold,c,side,joint,paint);
   setFingers({digits},[1,1,1,1,1],hold.name);
  }
  const hip=joint(label+'Leg',root,side*(rider?105:t==='r'?82:61),y,z);
  const knee=joint(label+'Shin',hip,...rider?[side*133,-138,108]:[0,-215,15]);
  const foot=joint(label+'Foot',knee,...rider?[0,-188,-72]:[0,-215,-15]);
  if(!pool.has(key+hip.name)){
   const a=new Batch(),b=new Batch(),d=new Batch();leg(a,b,d,t,c,side);
   pool.set(key+hip.name,a.finish(s));pool.set(key+knee.name,b.finish(s));pool.set(key+foot.name,d.finish(s));
  }
  paint(hip);paint(knee);paint(foot);
 }
 if(rider){
  paint(joint('horse',root),m=>steed(m,c,white),.001);
  const coat=white?0xa7a7a7:0x63352a;
  for(const [index,front] of [['F',true],['B',false]])for(const [label,side] of [['L',1],['R',-1]]){
   const leg=joint('horse'+index+label,root,side*.085/s,.420/s,(front?.158:-.243)/s);
   const p=[0,-213,front?12:-51],a=[0,-149,front?-4:59];
   const knee=joint(leg.name+'Knee',leg,...p.map(x=>x/scale));
   const hoof=joint(leg.name+'Hoof',knee,...a.map(x=>x/scale));
   paint(leg,m=>m.rod(coat,[0,0,0],p,front?53:68,31,8),.001);
   paint(knee,m=>{
    m.oval(coat,0,0,0,34,41,37,7);
    m.rod(coat,[0,0,0],a,27,21,7);
   },.001);
   paint(hoof,m=>{
    m.rod(c.deep,[0,18,-8],[0,-16,4],26,29,7);
    m.loft(c.shoe,[[-58,42,54,12],[-31,36,50,9],[-12,28,31,5]],8);
   },.001);
  }
 }
 return {root,joints,digits,type,color,scale,height:y*s+scale*.585,reach:Math.hypot(...reach[t])*s};
}
