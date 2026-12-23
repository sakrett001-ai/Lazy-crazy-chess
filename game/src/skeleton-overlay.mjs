import {Vector3} from 'three';
import {METRES} from './flight.mjs';

const axes=[
 ['elbow','Локоть',135],['wrist','Ось хвата',50],
 ['knee','Колено',125],['ankle','Голень',40]
];
const sides=['left','right'];
const ink='#101422',paper='#fff9ed',alert='#ffb454',accent='#77f1ed';

const gold='#ffda7d',rose='#ff9dce',mint='#acffbf';
const decimal=x=>x.toFixed(1).replace('.',',');
function centimetres(value){
 if(!Number.isFinite(value))return '—';
 const n=Math.round(value*METRES*1000)/10;
 return (n<0?'−':n>0?'+':'')+decimal(Math.abs(n))+' см';
}

function stancePanel(c,w,h,name,b,m,activation){
 const small=w<900||h<=520,short=h<410&&w>h;
 const fs=short?11:small?12:14;
 const width=Math.min(w-16,short?202:small?222:260);
 const row=short?16:small?19:23,pad=small?10:13;
 const height=(short?4:5)*row+20,left=small?9:18;
 // The caption is hidden up to 690px. Share the toolbar row if it fits.
 const top=w>=565&&w<=690&&w>h?6:h<=550&&w>h?51:w<=755?47:69;
 const speed=Number.isFinite(m?.speed)?decimal(m.speed)+' м/с':'';
 const feet=b.feet.map(p=>p.points.length===4?'стопа':p.plant?'край':'—');
 const standing=feet.every(x=>x==='—')?'Нет опоры':'Лев. '+feet[0]+'    Прав. '+feet[1];
 const r=m?.recovery;
 const phase={
  brace:'Перенос веса',step:r?.foot===0?'Шаг левой ногой':'Шаг правой ногой',
  catch:'Опора восстановлена',miss:'За краем опоры'
 }[r?.phase];
 const status=phase||standing;
 c.save();c.translate(left,top);
 c.fillStyle='#101422f2';c.strokeStyle='#f6e6be54';c.lineWidth=1;
 c.beginPath();c.roundRect(.5,.5,width-1,height-1,9);c.fill();c.stroke();
 c.textBaseline='middle';
 const y=i=>8+(i+.5)*row+(i>2?5:0);
 function label(str,x,i,tone=paper,bold=false,align='left',size=fs){
  c.fillStyle=tone;c.textAlign=align;c.font=(bold?'bold ':'')+size+'px Arial,sans-serif';
  c.fillText(str,x,y(i));
 }
 label(name,pad,0,accent,true,'left',fs+1);
 label(speed,width-pad,0,paper,true,'right',fs+1);
 // The symbols mirror the projection markers, including for colour-blind players.
 c.fillStyle=gold;c.beginPath();c.arc(pad+4,y(1),3.8,0,2*Math.PI);c.fill();
 c.save();c.translate(pad+4,y(2));c.rotate(Math.PI/4);
 c.strokeStyle=rose;c.lineWidth=1.8;c.strokeRect(-3,-3,6,6);c.restore();
 for(const [i,key,dist] of [[1,'Запас опоры',b.margin],[2,'С учётом скорости',m?.margin]]){
  label(key,pad+16,i,'#e4e8f0');
  label(centimetres(dist),width-pad,i,dist<0?alert:paper,true,'right');
 }
 c.fillStyle='#ffffff35';c.fillRect(pad,10+row*3,width-2*pad,1);
 label(status,pad,3,r?.phase==='miss'?alert:phase?mint:accent,true);
 if(short){c.restore();return}
 const mass=String(Math.round(b.mass*10)/10).replace('.',',')+' кг';
 const tension=Number.isFinite(activation)?'Напряжение '+Math.round(activation*100)+'%':'';
 label(mass,pad,4,'#c5cede',false,'left',fs-1);
 label(tension,width-pad,4,'#c5cede',false,'right',fs-1);
 c.restore();
}

export function paintSkeleton(canvas,fighters,camera,readings,selected=0,support=[],overhead=false,motion=null){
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
  v=v.clone().project(camera);
  if(!(v.z>=-1&&v.z<=1))return null;
  return [(1+v.x)*w*.5,(1-v.y)*h*.5];
 }
 function paint(i){
  const chosen=i===selected,j=fighters[i].joints;
  const color=chosen?accent:paper;
  const dots=[],b=support[i],ax=fighters[i].axial;
  const m=overhead&&chosen?motion?.[i]:null;
  function stroke(points,tone,width,fill){
   if(!points.length||points.some(p=>!p))return;
   c.beginPath();line(...points);
   if(fill){c.closePath();c.fillStyle=fill;c.fill()}
   c.lineWidth=width;c.strokeStyle=tone;c.stroke();
  }
  function dot(p,r,tone){
   if(!p)return;
   c.beginPath();c.arc(...p,r,0,2*Math.PI);
   c.fillStyle=tone;c.fill();c.strokeStyle=ink;c.lineWidth=1.7;c.stroke();
  }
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
  if(b){
   const area=b.hull.map(project);
   stroke(area,ink,4,'#6efada27');stroke(area,color,1.9,'#75f5e713');
   for(const foot of b.feet){
    if(!foot.plant)continue;
    const pts=foot.points.map(project);
    if(pts.length===4)[pts[2],pts[3]]=[pts[3],pts[2]];
    stroke(pts,color,2.2,chosen?'#60efdf66':'#fffbea45');
    for(const p of pts)dot(p,2.7,color);
   }
  }
  if(b&&m?.recovery?.target){
   const r=m.recovery,shoe=b.feet[r.foot],goal=project(r.target);
   if(shoe&&goal){
    const contact=project(shoe.heel.clone().lerp(shoe.toe,.5));
    const tone=r.phase==='miss'?alert:mint;
    const radius=w<700?9:13;
    c.save();c.setLineDash([4,4]);
    stroke([contact,goal],ink,4);stroke([contact,goal],tone,2);
    c.beginPath();c.arc(...goal,radius,0,Math.PI*2);
    c.strokeStyle=ink;c.lineWidth=4;c.stroke();
    c.strokeStyle=tone;c.lineWidth=2.4;c.stroke();
    c.restore();dot(goal,3.5,tone);
   }
  }
  c.beginPath();
  const neck=point(pos(j.head));
  const spine=point(pos(j.leftArm).lerp(pos(j.rightArm),.5));
  const pelvis=point(pos(j.leftLeg).lerp(pos(j.rightLeg),.5));
  if(ax){
   line(neck,spine,point(pos(ax.chest)),point(pos(ax.lumbar)),pelvis);
   const eye=point(pos(ax.eye));
   line(neck,eye);
  }else line(neck,spine,pelvis);
  for(const s of sides){
   const angle=readings[i]?.[s];
   const joint=(o,a)=>point(pos(o),chosen&&a&&angle?.[a[0]]>a[2]);
   // weapon and guard are the grip centres, even when the hammer is detached.
   const blade=ax?point(pos(ax[s+'Scapula'])):spine;
   if(ax)line(spine,blade);
   line(blade,joint(j[s+'Arm']),joint(j[s+'Fore'],axes[0]),
    joint(s==='left'?j.guard:j.weapon,axes[1]));
   const ankle=joint(j[s+'Foot'],axes[3]);
   line(pelvis,joint(j[s+'Leg']),joint(j[s+'Shin'],axes[2]),ankle);
   if(b){
    const shoe=b.feet[s==='left'?0:1];
    line(ankle,project(shoe.heel),project(shoe.toe),ankle);
   }
  }
  c.strokeStyle=ink;c.lineWidth=chosen?4:3;c.stroke();
  c.strokeStyle=color;c.lineWidth=chosen?1.8:1.2;c.stroke();
  for(const [p,warn] of dots){
   c.beginPath();c.arc(...p,warn?4.8:chosen?3.7:2.9,0,Math.PI*2);
   c.fillStyle=warn?alert:ink;c.fill();
   c.strokeStyle=warn?ink:color;c.lineWidth=chosen?1.65:1.25;c.stroke();
  }
  if(ax&&chosen){
   const gaze=[project(pos(ax.eye)),project(pos(ax.look))];
   stroke(gaze,ink,3);stroke(gaze,gold,1.6);dot(gaze[0],3.6,gold);
  }
  if(b&&chosen){
   const a=project(b.center),p=project(b.ground);
   if(b.hull.length){
    c.setLineDash([5,4]);
    stroke([a,p],ink,3.6);stroke([a,p],gold,1.9);c.setLineDash([]);
    if(b.margin<0)stroke([p,project(b.nearest)],alert,2);
    dot(p,5.7,gold);
    if(m?.point&&Number.isFinite(m.margin)&&p){
     const dst=project(m.point);
     if(dst){
      // Never pull an off-screen XCoM inside the stance. Clip its ray to
      // the viewport, leaving the marker at the true projected coordinate.
      c.save();c.beginPath();c.rect(0,0,w,h);c.clip();
      const dx=dst[0]-p[0],dy=dst[1]-p[1],distance=Math.hypot(dx,dy);
      const r=w<700?7.5:9;
      if(distance>r+6){
       const link=[[p[0]+dx*6/distance,p[1]+dy*6/distance],
                   [dst[0]-dx*r/distance,dst[1]-dy*r/distance]];
       stroke(link,ink,4);stroke(link,rose,2);
      }
      const [x,y]=dst;
      const diamond=[[x,y-r],[x+r,y],[x,y+r],[x-r,y],[x,y-r]];
      stroke(diamond,ink,4);stroke(diamond,rose,2.3);
      if(distance>r+6)dot(dst,3,rose);
      c.restore();
     }
    }
   }
   dot(a,6.5,gold);dot(a,1.6,ink);
  }
  c.restore();
 }
 fighters.forEach((_,i)=>{if(i!==selected)paint(i)});
 paint(selected);

 // Portrait view uses a shallow, transposed table in the space above the duel.
 const a=readings[selected],f=fighters[selected],white=f.color==='w';
 const wide=w<560&&h>=w,small=h<=500||w<850;
 const b=support[selected],name=white?'Белая ладья':'Чёрная ладья';
 if(overhead&&b){
  stancePanel(c,w,h,name,b,motion?.[selected],f.axial?.activation);
  return;
 }
 const width=wide?Math.min(w-16,385):small?178:227;
 const unit=wide?21:small?19:24;
 const height=(wide?3:5)*unit+14;
 const x=wide?8:small?10:18;
 const y=wide?52:small?53:73;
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
