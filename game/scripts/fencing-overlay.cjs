const {createCanvas,GlobalFonts}=require('@napi-rs/canvas'), fs=require('fs');
GlobalFonts.registerFromPath('/usr/share/fonts/truetype/artifacts/inter/Inter_700Bold.ttf','Bold');
GlobalFonts.registerFromPath('/usr/share/fonts/truetype/artifacts/inter/Inter_400Regular.ttf','Plain');
// Review only. Pass the --frames output of fencing-report.mjs for the two
// HD builds, a work directory and optionally specific video frame numbers.
const [data,dir,...indices]=process.argv.slice(2);
const raw=JSON.parse(fs.readFileSync(data)).versions;
if(raw.map(r=>r.version).join(',')!=='0.13.0,0.14.0'||raw.some(r=>r.frames.length!==277))
 throw Error('Expected the 0.13 and 0.14 five-square HD takes, in that order');
if(raw[0].frames.some(({t},i)=>t!==raw[1].frames[i].t))throw Error('Clock mismatch');
const W=1080,H=1920,cv=createCanvas(W,H),c=cv.getContext('2d');
fs.mkdirSync(dir,{recursive:true});
const ink='#0E1520',pad='#162131',white='#FFF2D8',red='#FF8364',gold='#FFCA7B',mint='#7EE9D2',muted='#BFCCDA';
function text(s,x,y,sz,col='#fff',b=true,align='left'){
 c.fillStyle=col;c.font=sz+'px '+(b?'Bold':'Plain');c.textAlign=align;c.textBaseline='middle';
 const w=c.measureText(s).width;
 if(align==='left'&&w+x>W-9)throw new Error(s+' '+w);
 c.fillText(s,x,y);
}
const line=(x,y,u,v,col,w=2)=>{c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.lineWidth=w;c.strokeStyle=col;c.lineCap='round';c.stroke()};
const dot=(x,y,r,col)=>{c.fillStyle=col;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()};
const rect=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h)};
const values=(fn,places,unit)=>raw.map(v=>fn(v).toFixed(places).replace('.',',')+unit);
const firstFoot=(k)=>raw.map(v=>(v.catches[k].foot==='L'?'Левая':'Правая')+' · '+Math.round(v.catches[k].lift_ms)+' мс');
const phases=[
[0,'Встреча за щитом','Чёрная подаёт левое плечо вперёд. Стопы на месте.','Поворот плеч чёрной за первые 0,86 с',...values(v=>v.entry.shoulderSweep_deg,1,'°')],
[36,'Шаг в сторону','После блока белая сходит с линии атаки.','Боковой размах таза белой между ударами',...values(v=>v.afterBlock.lateralRange_cm,1,' см')],
[63,'Таран после потери молота','Чёрная наваливается щитом. Следи за ногами белой.','От удара до отрыва первой стопы белой',...firstFoot(0)],
[103,'Два удара локтем','Какая нога белой начинает отход после каждого удара?','Первая стопа после каждого удара',...raw.map(v=>v.catches.slice(1,3).map(({foot},j)=>foot==='L'?(j?'левая':'Левая'):(j?'правая':'Правая')).join(' → '))],
[149,'Толчок в щит','Чёрная подседает, разгибается и тормозит.','Перепад высоты таза за 65 см толчка',...values(v=>v.press.range_cm,1,' см').map(s=>s.replace(/^0,0 /,'0 '))],
[188,'Контртаран белой','Теперь чёрная ловит равновесие левой ногой.','От удара до отрыва первой стопы чёрной',...firstFoot(3)]
];
function draw(i){
 const n=phases.findLastIndex(p=>p[0]<=i),[,title,sub,measure,old,now]=phases[n];
 rect(0,0,W,H,ink);
 text(String(n+1).padStart(2,'0')+'  /  06',38,35,25,mint);
 text('ЛАДЬИ     •     a4 × f4',210,35,24,muted);
 text('ПОВТОР   0,5×',1042,35,24,mint,true,'right');
 text(title,36,87,48);
 text(sub,38,137,30,muted,false);
 const top=778,bot=1142;
 rect(0,top,W,bot-top,ink);
 text('0.13',38,top+32,30,gold);
 text('0.14',1042,top+32,30,mint,true,'right');
 text('Вид сверху   /   плечи, таз и опора',540,top+32,27,'#D3DEE8',false,'center');
 const a=raw.map(o=>o.frames[i].poses);
 let xs=a.flatMap(p=>p.flatMap(t=>[t.hip[0],...t.feet.map(f=>f.pos[0]),...t.shoulders.map(f=>f[0])]));
 let lo=Math.min(...xs),hi=Math.max(...xs),center=(lo+hi)/2,zoom=Math.min(1.53,437/(hi-lo+62));
 for(let k=0;k<2;k++){
  const left=24+524*k,base=left+254,y0=top+174;
  rect(left,top+62,508,220,pad);
  c.save();c.beginPath();c.rect(left,top+62,508,220);c.clip();
  const xy=([x,z])=>[base+(x-center)*zoom,y0+z*zoom];
  for(let x=-400;x<=300;x+=50)line(...xy([x,-300]),...xy([x,300]),'#273649',1.4);
  for(let z=-200;z<=200;z+=50)line(...xy([-700,z]),...xy([700,z]),z===0?'#405269':'#273649',1.4);
  for(let h=0;h<2;h++){
   const pose=a[k][h],col=h?red:white,hip=xy(pose.hip);
   const pf=raw[k].frames;
   for(let j=Math.max(1,i-16);j<=i;j++){
    c.globalAlpha=(1-(i-j)/17)*.75;
    line(...xy(pf[j-1].poses[h].hip),...xy(pf[j].poses[h].hip),col,5)
   }
   c.globalAlpha=1;
   for(const f of pose.feet){
    const [x,y]=xy(f.pos);
    c.fillStyle=f.plant?col:pad;c.beginPath();c.roundRect(x-17,y-7,34,14,7);c.fill();
    c.lineWidth=2.8;c.strokeStyle=col;c.stroke();
   }
   const [l,r]=pose.shoulders.map(xy);
   line(...hip,(l[0]+r[0])*.5,(l[1]+r[1])*.5,col,4);
   line(...l,...r,col,7);dot(...l,7,col);dot(...r,7,col);
   dot(...hip,12,ink);dot(...hip,9,col);dot(...hip,3.5,ink);
   if(n<=1){line(...l,...xy([pose.boss.x,pose.boss.z]),col,2.5);line(...xy(pose.plate[0]),...xy(pose.plate[1]),col,5)}
  }
  c.restore();
 }
 dot(59,top+322,9,white);text('Белая',81,top+323,25,white);
 dot(230,top+322,9,red);text('Чёрная',252,top+323,25,red);
 c.beginPath();c.roundRect(498,top+315,36,15,7);c.strokeStyle=muted;c.lineWidth=2.6;c.stroke();
 text('Контур стопы — нога в переносе',553,top+323,26,muted,false);
 // The board projection conceals the vertical action in this phase.
 if(n===4){
  rect(0,top,W,bot-top,ink);
  text('Высота таза чёрной, см',36,top+43,30,white);
  const start=5.125,stop=5.785,xx=t=>106+(t-start)*736/(stop-start),yy=h=>top+243-16*(h-68);
  for (const y of [68,71,74,77]){
    line(101,yy(y),853,yy(y),'#354355',1.8);text(String(y),72,yy(y),24,muted,false,'right');
  }
  const t=Math.max(start,Math.min(stop,raw[0].frames[i].t));
  line(xx(t),top+79,xx(t),top+260,'#D0DEEA',2.2);
  for(const [k,col] of [[0,gold],[1,mint]]){
    const seq=raw[k].frames.filter(f=>f.t>=start&&f.t<=stop),h=f=>f.poses[1].height;
    const current=seq.reduce((a,b)=>Math.abs(a.t-t)<Math.abs(b.t-t)?a:b);
    for(let j=1;j<seq.length;j++){
     const a=seq[j-1],b=seq[j];c.globalAlpha=b.t<=t?.98:.37;
     line(xx(a.t),yy(h(a)),xx(b.t),yy(h(b)),col,6);
    }
    c.globalAlpha=1;dot(xx(current.t),yy(h(current)),10,ink);dot(xx(current.t),yy(h(current)),7,col);
    text(k?'0.14':'0.13',951,top+91+104*k,26,col,true,'center');
    text(h(current).toFixed(1).replace('.',','),951,top+133+104*k,39,col,true,'center');
  }
  text('Контакт щитов',102,top+309,25,muted,false);
  text('Торможение',848,top+309,25,muted,false,'right');
 }
 text(measure,540,bot+647,30,muted,false,'center');
 text('0.13',40,bot+709,28,gold);text(old,145,bot+707,36);
 line(539,bot+682,539,bot+727,'#435267',2);
 text('0.14',575,bot+709,28,mint);text(now,678,bot+707,36);
 rect(0,H-10,W,10,'#2A394A');rect(0,H-10,(i+1)/220*W,10,mint);
 fs.writeFileSync(dir+'/'+String(i).padStart(4,'0')+'.png',cv.toBuffer('image/png'));
}
for(let i of (indices.length?indices.map(Number):Array.from({length:220},(_,i)=>i)))draw(i);
