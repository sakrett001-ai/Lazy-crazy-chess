// Three rigid links per digit. At full flexion, successive pads are tangents
// to the actual handle circle. The thumb winds in the opposite direction.
// Dimensions here use the same workshop units as the armour in cast.mjs.
const MM_PER_UNIT=1.7*1.08;
const fingers = [
 // pad centre in mm, pad radius, tangent angles, root and distal overhang, spread
 [58,7.10, -1.43,-2.48,-3.28, .60,.28,-.47],
 [33,5.76,   .33, 1.64, 2.70, .66,.25,-.14],
 [11,5.88,   .36, 1.72, 2.84, .67,.31,-.04],
 [-11,5.70,   .34, 1.63, 2.68, .61,.24, .08],
 [-33,5.05,   .29, 1.47, 2.39, .55,.19, .23]
];
const names=['Thumb','Index','Middle','Ring','Little'];
const clamp=x=>Math.max(0,Math.min(1,x));
const lerp=(a,b,x)=>a+(b-a)*x;

// Partial dorsal shells leave the leather pads exposed. The knuckle rings
// overlap neighbouring plates as the three rigid links rotate.
function plate(m,c,side,r,length,index,link){
 const leather=c.hide, shell=index===0||link===0?c.metal:c.steel;
 m.rod(leather,[0,0,0],[0,0,length],r,r,8);
 m.oval(leather,0,0,0,r,r,r,8);
 if(link===2)m.oval(leather,0,0,length,r*.96,r*.96,r*.94,8);
 const shellPoint=(angle,z,rad)=>[side*rad*Math.cos(angle),rad*.86*Math.sin(angle),z];
 const sections=[[-r*.62,r*.84],[0,r*1.21],[length*.62,r*1.14],[length*.76,r*1.09],[length*.86,r*.96]];
 for(let j=0;j<sections.length-1;j++){
  const [a,u]=sections[j],[b,v]=sections[j+1],tone=j===2?c.edge:shell;
  for(let k=-3;k<3;k++){
   const x=k*.46,y=x+.46;
   m.panel(tone,[shellPoint(x,a,u),shellPoint(y,a,u),shellPoint(y,b,v),shellPoint(x,b,v)]);
  }
 }
 if(link===0){
  m.oval(c.edge,side*r*1.22,0,r*.14,r*.22,r*.46,r*.46,6);
  m.oval(c.deep,side*r*1.40,0,r*.14,r*.08,r*.26,r*.26,6);
 }
}

// Palm armour stays with the wrist. A concave contact face keeps the
// glove outside the shaft instead of embedding the shaft in a solid fist.
export function rookPalm(m,c,side){
 const s=side;
 m.rod(c.hide,[0,23,-42],[s*12,6,-28],17,16,8);
 m.rod(c.steel,[s*11,1,-35],[s*18,27,-23],12,9,8);
 m.oval(c.hide,s*17,25,-22,9,12,10,8);
 m.oval(c.steel,s*14,1,-27,15,30,11,10);
 m.oval(c.hide,s*12,-3,-22,12,24,8,9);
 m.rod(c.pad,[s*18,-21,-17],[s*18,19,-17],5,5,8);
 // Leather lining between the four knuckles and the heel of the hand.
 const shaft=s<0?15:13;
 const lining=(j,k)=>{const a=-1.53+.153*j,r=shaft+[9,1.3,.13,.13,1.3,9][k];
  return [s*r*Math.cos(a),[-24,-22,-13,13,22,24][k],r*Math.sin(a)];
 };
 for(let j=0;j<10;j++)for(let k=0;k<5;k++)
  m.panel(c.hide,[lining(j,k),lining(j+1,k),lining(j+1,k+1),lining(j,k+1)]);
 for(const j of [0,10])for(let k=1;k<5;k++)
  m.panel(c.hide,[lining(j,0),lining(j,k),lining(j,k+1)]);

 m.oval(c.hide,s*24,0,-10,8,30,18,10);
 m.loft(c.metal,[[-29,5,10,-12,s*24],[-20,9,16,-11,s*25],
  [16,10,17,-10,s*26],[24,7,14,-15,s*23],[32,5,10,-20,s*18]],9);
 for(const y of [-16,0,16]){
  m.rail(c.steel,[[s*21,y,-27],[s*32,y,-20],[s*35,y,-9],[s*32,y,0]],4.7);
  m.rail(c.edge,[[s*22,y-4,-27],[s*32,y-4,-20],[s*36,y-4,-9],[s*33,y-4,0]],1.5);
 }
 m.oval(c.edge,s*39,0,-12,2,9,7,8);
 m.oval(c.deep,s*41,0,-12,2,6,4.7,8);
}

export function createDigits(hold,c,s,joint,paint){
 const handle=s<0?15:13;
 return fingers.map(([height,pad,start,mid,end,heel,tip,spread],index)=>{
  const thumb=index===0,sign=thumb?-1:1,R=handle+pad+.08;
  const a=R*Math.tan(Math.abs(mid-start)/2),b=R*Math.tan(Math.abs(end-mid)/2);
  const lengths=[heel*R+a,a+b,b+tip*R];
  const close=[(thumb?Math.PI:0)-s*start,s*(start-mid),s*(mid-end)];
  const open=thumb?[Math.PI+s*1.29,s*.23,s*.22]:[s*(.18+.03*index),-s*.16,-s*.21];
  const x=s*R*(Math.cos(start)+sign*heel*Math.sin(start));
  const z=R*(Math.sin(start)-sign*heel*Math.cos(start));
  const chain=[];
  for(let i=0;i<3;i++){
   const j=joint(hold.name+names[index]+i,i?chain[i-1]:hold,...(i?[0,0,lengths[i-1]]:[x,height/MM_PER_UNIT,z]));
   j.userData={open:open[i],close:close[i],spread:i?0:spread,length:lengths[i]};
   paint(j,m=>plate(m,c,thumb?-s:s,pad,lengths[i],index,i));chain.push(j);
  }
  return chain;
 });
}

// Absolute rotations prevent pose drift on pause, replay or a frame seek.
export function setFingers(fighter,curls,side='weapon'){
 const chains=fighter.digits?.[side];
 if(!chains)return;
 for(let i=0;i<5;i++){
  const pressure=clamp(curls[i]??1),chain=chains[i];
  // Once a pad bears load, increasing flexor tension produces a small final
  // take-up, rather than driving the links into the solid cylinder.
  const u=pressure<.8?.986*pressure/.8:.986+.014*(pressure-.8)/.2;
  for(let k=0;k<3;k++){
   const j=chain[k],d=j.userData;
   // Distal links can uncurl while the first knuckle still covers the handle.
   const amount=k===0?1-(1-u)**1.4:k===1?u:u**1.32;
   j.rotation.set(lerp(d.spread,0,amount),lerp(d.open,d.close,amount),0,'YXZ');
  }
 }
}
