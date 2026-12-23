// Portraits use one indexed mesh per head and six families of silhouettes.
// Portrait coordinates are thousandths of a square relative to the neck.
import * as T from 'three';
const memo=new Map(), faceMat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.78,metalness:.025});
const profiles={
  p:[.97,.97,0xbd8159,0x452933,0xe2ac7d,0x88522f],
  b:[.91,1.04,0xd69a7a,0x241928,0xeeb891,0x974b30],
  n:[.98,.94,0x9a573d,0x2b2126,0xbd8052,0x533229],
  r:[1.13,1,0xb8704a,0x28202a,0xdb9668,0x513025],
  q:[.90,1.01,0xc37a58,0x181b30,0xf0b895,0xc78037],
  k:[1.03,1.04,0xb27b62,0x756669,0xd39b78,0xd9cdb8]
};
function portrait(type,color){
 const w=color==='w',q=type==='q',bishop=type==='b',king=type==='k',knight=type==='n',rook=type==='r',pawn=type==='p';
 const [width,tall,dark,dHair,pale,lHair]=profiles[type],skin=w?pale:dark,hair=w?lHair:dHair;
 const gold=w?0xe9b555:0xd4925d,glow=w?0x32dbc4:0xed4058,steel=w?0xd6e5e6:0x50596c,base=w?0x13767b:0x80172f,shadow=0x261927;
 const data=[],index=[],tint=[],cv=new T.Color(),tau=Math.PI*2;
 function rings(ywd,c,N=12,adjust=null){
  const start=data.length/3;
  for(let j=0;j<ywd.length;j++){
   const [y,rx,rz=rx,z=0,x=0]=ywd[j];
   cv.set(Array.isArray(c)?c[j]:c);
   for(let i=0;i<N;i++){
    const a=i*tau/N;let pt=[x+rx*Math.sin(a),y,z+rz*Math.cos(a)];
    if(adjust)pt=adjust(pt,a,j);
    data.push(...pt.map(v=>v*.001));tint.push(cv.r,cv.g,cv.b);
    if(j){const id=start+(j-1)*N+i,b=start+(j-1)*N+(i+1)%N;index.push(id,b,id+N,b,b+N,id+N)}
   }
  }
 }
 function gem(x,y,z,dx,dy,dz,c,angle=0,N=7){
  const p=[[-1,.03],[-.5,.87],[.28,.96],[.74,.70],[1,.04]];
  rings(p.map(([a,b])=>[dy*a,dx*b,dz*b]),c,N,([u,v,d])=>[x+Math.cos(angle)*u-Math.sin(angle)*v,y+Math.sin(angle)*u+Math.cos(angle)*v,z+d])
 }
 const muted=new T.Color(skin).multiplyScalar(.48).getHex(),lips=q?0x983948:0x844539;
 rings([[-17,45,42,-2],[28,40,42,-3],[66,43,46,0]],muted);
 const levels=[[21,16,22,32],[31,37,42,22],[48,q?45:53,51,18],[75,60,64,7],[93,65,72,3],[110,64,68,3],[127,65,75,2],[152,63,76,-2],[175,54,65,-3],[191,30,40,-4],[195,2,3,0]];
 rings(levels,levels.map((a,i)=>i<2?muted:skin),20,([x,y,z])=>[x*width,y,z]);
 rings([[75,6,4,74],[80,11,11,80],[86,10,13,81],[104,6,9,73],[122,6,6,72]],skin,8);
 for(const s of [-1,1]){
  gem(s*width*62,87,-2,10,20,10,skin);
  if(q||bishop)gem(s*width*65,67,2,5,8,5,gold);
  const dir=w?1:-1;
  const eye=s*26*width;
  gem(eye,106,68,16,6.8,4,0xffeed3,.12*s);
  gem(eye-s*.95,106,71,5.7,6.3,4,shadow);
  gem(eye-s*1.1,106,73,3.2,3.7,2,w?0x056065:0x914320);
  gem(eye-s*1.2,107.8,75,1.4,1.5,1.2,0xffedce);
  gem(eye,110.5,68,18,1.8,3,shadow,.13*s);
  gem(eye,120,71,21,king?5:3.7,4.5,king?hair:shadow,(w?.145:.235)*s);
  gem(eye+s*17,121,62,11,2,4,hair,-s*.32);
  gem(s*10,80,84,4,1.65,2,muted,.2*s);
  gem(s*9,57,69,11,2.5,2,lips,-s*.07);
  if((!w&&bishop)||(w&&knight))if(s===dir)gem(44*s,94,60,1.3,13,1.8,muted,.25);
 }
 gem(0,54,70,14,1.4,2,shadow);
 rings([[68,45,31,-47],[105,71,58,-33],[146,74,76,-10],[179,67,70,-6],[200,40,46,1],[206,2,3,2]],hair);
 if(!pawn&&!knight)for(let i=-3;i<=3;i++){
  gem(16*i,173-Math.abs(i)*2,47-Math.abs(i)*3,20,29,32,hair,(-i*.1)+(w?.45:-.23),9);
 }
 for(const s of [-1,1]){
  gem(62*s*width,130,13,13,bishop||q?42:32,41,hair,-s*.19);
  if(bishop||q||king){
   for(let i=0;i<3;i++)gem(s*(64+i*5),106-i*11,-20-i*12,22,46,44,hair,s*(i%2?.33:-.25),9);
   gem(s*63,155,45,12,32,20,hair,.45*s);
  }
  if(rook||king){
   gem(s*46,62,35,18,42,26,hair,-s*.55);
   gem(s*17,65,70,22,8,9,hair,-.26*s);
  }
 }
 if(rook||king){
  const len=king?(w?59:45):20;
  rings([[28-len,6,10,44],[24,43,43,23],[38,56,54,17],[50,54,49,10]],hair);
  for(let j=-2;j<=2;j++)gem(j*13,25,61-Math.abs(j)*3,13,len*.76,12,hair,-.12*j);
 }
 if(pawn||knight||king){
  const peak=w?204:220;
  const brow=([x,y,z],a,j)=>[x,y+Math.max(0,Math.cos(a))**3*Math.max(0,29-j*4),z];
  const N=w?16:10;
  rings([[103,84,96,-9],[117,84,97,-7],[137,80,90,-6],[174,76,84,-6],[198,46,60,-7],[peak+10,2,2,1]],steel,N,brow);
  rings([[102,88,101,-7],[108,89,101,-7],[112,85,100,-7]],gold,N,brow);
  for(const s of [-1,1]){
   gem(s*70,91,13,14,44,28,steel,-s*.08);
   gem(s*82,98,21,6,12,12,gold);
  }
  if(!king){
   gem(0,174,14,7,43,82,gold);
   if(w||knight)rings([[196,10,16,4],[218,15,44,-7],[knight?266:240,10,55,-26],[knight?285:249,2,23,-53]],base);
   if(knight){
    rings([[42,28,25,56],[66,51,39,48],[95,64,49,39],[100,61,48,36]],steel,10);
    for(let j=-2;j<=2;j++)gem(j*10,77,86-1.2*Math.abs(j),2.5,11,4,shadow);
   }
  }
 }
 if(king){
  rings([[148,87,96,0],[160,92,99,0],[193,93,101,0],[202,96,103,0]],gold,14);
  rings([[166,94,103,0],[185,95,104,0]],base,14);
  for(let j=0;j<(w?8:6);j++){
   const a=tau*j/(w?8:6),x=80*Math.sin(a),z=89*Math.cos(a);
   rings([[193,21,20,z,x],[217,17,16,z,x],[j?239:263,w?10:1,w?10:1,z*1.07,x*1.07]],gold,6);
   gem(x*1.12,176,z*1.13,9,12,9,glow);
   if(w)gem(x*1.06,j?238:263,z*1.06,11,12,11,gold);
  }
 }
 if(q){
  rings([[18,38,21,-93], [71,62,37,-75],[126,77,44,-63],[186,53,39,-44]],hair);
  rings([[164,102,98,-9],[172,155,144,-7],[178,153,141,-7],[183,84,85,-7],[225,68,71,-5],[233,1,1,0]],w?0xe8daba:0x222337,18,([x,y,z])=>[x,y+.105*x,z]);
  rings([[184,90,88,-6],[195,87,86,-6],[201,81,84,-6]],base,16);
  gem(0,187,83,12,19,8,gold);gem(0,188,90,8,13,4,glow)
 }
 if(bishop||q){
  const s=w?1:-1,offset=q?25:0;
  for(let i=0;i<6;i++)gem(s*(66+i*16),offset+181+14*i-i*i*1.6,16-14*i,23,15-i,10,i%2?base:glow,s*.48);
  gem(s*69,161+offset,28,10,14,12,gold);
 }
 const geo=new T.BufferGeometry();
 geo.setAttribute('position',new T.Float32BufferAttribute(data,3));
 geo.setAttribute('color',new T.Float32BufferAttribute(tint,3));
 geo.setIndex(index);geo.scale(1,tall,1);geo.computeVertexNormals();
 return geo;
}
export function addHead(head,type,color,scale=1){
 const key=color+type;
 if(!memo.has(key))memo.set(key,portrait(type,color));
 const mesh=new T.Mesh(memo.get(key),faceMat);
 mesh.scale.setScalar(scale);mesh.name='portrait-'+key;
 mesh.castShadow=mesh.receiveShadow=true;head.add(mesh);return mesh;
}
