import {Vector3} from 'three';

const axes=[
 ['elbow','Локоть',135],['wrist','Ось хвата',50],
 ['knee','Колено',125],['ankle','Голень',40]
];
const sides=['left','right'];
const ink='#101422',paper='#fff9ed',alert='#ffb454',accent='#77f1ed';

export function paintSkeleton(canvas,fighters,camera,readings,selected=0){
 const w=canvas.clientWidth,h=canvas.clientHeight;
 if(!w||!h)return;
 const d=Math.min(window.devicePixelRatio||1,2.5);
 const W=Math.round(w*d),H=Math.round(h*d);
 if(canvas.width!==W)canvas.width=W;
 if(canvas.height!==H)canvas.height=H;
 const c=canvas.getContext('2d');
 c.setTransform(W/w,0,0,H/h,0,0);
 c.clearRect(0,0,w,h);
 if(!fighters[selected]||!readings[selected])return;

 // Use the exact camera of the paused frame, including roll and impact shake.
 const pos=o=>o.getWorldPosition(new Vector3());
 function project(v){
  v.project(camera);
  if(!(v.z>=-1&&v.z<=1))return null;
  return [(1+v.x)*w*.5,(1-v.y)*h*.5];
 }
 function paint(i){
  const chosen=i===selected,j=fighters[i].joints;
  const color=chosen?accent:paper;
  const dots=[];
  function point(v,warn=false){
   const p=project(v);
   if(p)dots.push([p,warn]);
   return p;
  }
  function line(...pts){
   for(let k=1;k<pts.length;k++){
    if(!pts[k-1]||!pts[k])continue;
    c.moveTo(...pts[k-1]);c.lineTo(...pts[k]);
   }
  }
  c.save();
  c.globalAlpha=chosen?.94:.54;
  c.lineJoin=c.lineCap='round';
  c.beginPath();
  const neck=point(pos(j.head));
  const spine=point(pos(j.leftArm).lerp(pos(j.rightArm),.5));
  const pelvis=point(pos(j.leftLeg).lerp(pos(j.rightLeg),.5));
  line(neck,spine,pelvis);
  for(const s of sides){
   const angle=readings[i]?.[s];
   const joint=(o,a)=>point(pos(o),chosen&&a&&angle?.[a[0]]>a[2]);
   // weapon and guard are the grip centres, even when the hammer is detached.
   line(spine,joint(j[s+'Arm']),joint(j[s+'Fore'],axes[0]),
    joint(s==='left'?j.guard:j.weapon,axes[1]));
   line(pelvis,joint(j[s+'Leg']),joint(j[s+'Shin'],axes[2]),joint(j[s+'Foot'],axes[3]));
  }
  c.strokeStyle=ink;c.lineWidth=chosen?4:3;c.stroke();
  c.strokeStyle=color;c.lineWidth=chosen?1.8:1.2;c.stroke();
  for(const [p,warn] of dots){
   c.beginPath();c.arc(...p,warn?4.8:chosen?3.7:2.9,0,Math.PI*2);
   c.fillStyle=warn?alert:ink;c.fill();
   c.strokeStyle=warn?ink:color;c.lineWidth=chosen?1.65:1.25;c.stroke();
  }
  c.restore();
 }
 fighters.forEach((_,i)=>{if(i!==selected)paint(i)});
 paint(selected);

 // Portrait view uses a shallow, transposed table in the space above the duel.
 const a=readings[selected],f=fighters[selected],white=f.color==='w';
 const wide=w<560&&h>=w,small=h<=500||w<850;
 const width=wide?Math.min(w-16,385):small?178:227;
 const unit=wide?21:small?19:24;
 const height=(wide?3:5)*unit+14;
 const x=wide?8:small?10:18;
 const y=wide?52:Math.max(small?47:64,h-height-(small?85:103));
 c.save();
 c.translate(x,y);
 c.fillStyle='#121520ea';c.strokeStyle='#fff4d847';c.lineWidth=1;
 c.beginPath();c.roundRect(.5,.5,width-1,height-1,8);c.fill();c.stroke();
 c.textBaseline='middle';
 function text(value,x,row,align,tone,font){
  c.font=font+'px Arial,sans-serif';c.fillStyle=tone;c.textAlign=align;
  c.fillText(value,x,7+unit*(row+.5));
 }
 const size=wide||small?12:14;
 const cell=k=>wide?66+(width-72)*(k+.5)/4:width-(1-k)*(small?40:53)-12;
 const title=white?'Белая':'Чёрная';
 text(!wide&&f.type==='r'&&!small?title+' ладья':title,10,0,'left',accent,'bold '+size);
 sides.forEach((s,i)=>{
  text(i?'Правая':'Левая',wide?10:cell(i),wide?i+1:0,wide?'left':'right','#c6ccd9',size-1);
 });
 axes.forEach(([key,name,max],k)=>{
  text(name,wide?cell(k):10,wide?0:k+1,wide?'center':'left','#d8deea',wide&&w<375?10:size);
  sides.forEach((s,i)=>{
   const n=a[s]?.[key];
   const label=Number.isFinite(n)?Math.round(n)+'°':'—';
   text(label,cell(wide?k:i),wide?i+1:k+1,wide?'center':'right',n>max?alert:paper,'bold '+(size+1));
  });
 });
 c.restore();
}
