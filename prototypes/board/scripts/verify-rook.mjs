import {loadPage} from '../tools/cpu-render/env.mjs';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {measure,LIMITS,LIFTED,MICRO} from '../src/mocap/smoothness.mjs';

// The white rook on the board (src/figures.mjs, prototypes/white-rook), run
// in Node without a browser (tools/cpu-render): the board's own code plays a
// game from the start position and the rook is measured frame by frame.
//   node scripts/verify-rook.mjs [--fps 60] [--out review/rook-track.json]
// Checks:
//   stance: the hammer and the shield stand on the floor (gap 0 ± 1 cm),
//     the corrective shape keys are those of the Blender hold pose;
//   waiting: the props stay where they stand while the body sways;
//   moving: the props never go into the floor, are carried at least 8 cm
//     above it while fully lifted, and keep clear of the legs;
//   feet: they stand or step, never slide (src/mocap/smoothness.mjs, RULES.md);
//   head: no faster than 348°/s, no more than 3232°/s² (RULES.md).
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const arg=(k,d)=>{const i=process.argv.indexOf(k);return i>0?process.argv[i+1]:d;};
const FPS=+arg('--fps',60),OUT=path.resolve(root,arg('--out','review/rook-track.json'));
const rookDir=path.join(root,'../white-rook/assets');
const [tpl,glb,rook,props,rig]=await Promise.all([readFile(path.join(root,'src/index.html'),'utf8'),readFile(path.join(root,'../white-pawn/assets/white-pawn.glb')),
 readFile(path.join(rookDir,'white-rook.glb')),readFile(path.join(rookDir,'white-rook-props.glb')),readFile(path.join(rookDir,'white-rook-rig.json'),'utf8')]);
const html=tpl.replace('/*MODEL*/',()=>glb.toString('base64')).replace('/*ROOK*/',()=>rook.toString('base64')).replace('/*ROOK_PROPS*/',()=>props.toString('base64'))
 .replace('/*ROOK_RIG*/',()=>rig).replace('/*MOTIONS*/[]','[]').replace('/*STYLE*/','').replace('/*SCRIPT*/','');
const page=await loadPage({html,entry:path.join(root,'src/board.mjs'),nodePaths:[path.join(root,'../white-pawn/node_modules'),path.join(root,'../human-base/node_modules')],width:640,height:360,url:'file:///page.html?seed=1&title=0'});
const L=page.window.livingChess;if(!L.ready)throw Error('доска не запустилась: '+L.fallback);
page.window.document.querySelector('#auto').checked=false;
L.manual(true);L.load('start');
const ROOK='wr-a1',HOLD={arm_down_L:.90156,arm_down_R:.97614,elbow_L:.38252,elbow_R:.63104};
const failures=[],check=(name,ok,detail)=>{console.log(`${ok?'ok  ':'FAIL'} ${name}`,JSON.stringify(detail));if(!ok)failures.push(name);};
const r3=v=>+v.toFixed(3);

// Stance on the flat start position.
L.step(1/FPS,FPS,false);
// The bare stance, without the idle sway. The board's ground under a1 is
// not flat, and the hands follow it to set the hammer and the shield on it:
// an arm whose prop stands within 5 mm of the floor under the feet is
// compared with the Blender hold pose; any other is listed with its rise.
L.pose(ROOK,'stance',0,null);
let f=L.figure(ROOK);
if(!f)throw Error('на a1 нет модели ладьи');
check('стойка: молот и щит стоят на земле',Object.values(f.gaps).every(g=>Math.abs(g)<=.01),Object.fromEntries(Object.entries(f.gaps).map(([k,v])=>[k,r3(v)])));
{const w=L.pointsWorld(ROOK,['foot.L','foot.R']),floor=(L.groundAt(w['foot.L'][0],w['foot.L'][2])+L.groundAt(w['foot.R'][0],w['foot.R'][2]))/2;
 const rise=Object.fromEntries(Object.entries(f.props).map(([k,p])=>[k,L.groundAt(p[0],p[2])-floor]));
 for(const[side,prop]of[['L','shield'],['R','hammer']]){
  const keys=['arm_down_','elbow_'].map(k=>k+side),off=keys.filter(k=>Math.abs((f.weights['corr_'+k]??f.weights[k]??0)-(HOLD[k]||0))>.03);
  const info={rise:r3(rise[prop]),board:Object.fromEntries(keys.map(k=>[k,r3(f.weights['corr_'+k]??f.weights[k]??0)])),blender:Object.fromEntries(keys.map(k=>[k,HOLD[k]]))};
  if(Math.abs(rise[prop])<=.005)check(`стойка: ${side==='L'?'левая':'правая'} рука как в Blender (± 0,03)`,!off.length,info);
  else console.log(`  сверка ${side==='L'?'левой':'правой'} руки пропущена: земля под ${prop==='hammer'?'молотом':'щитом'} выше ног на ${(rise[prop]*100).toFixed(1)} см`,JSON.stringify(info));}}

// Frames: rook world joints, props, head; per game move.
const track=[];
const sample=label=>{const g=L.figure(ROOK),w=L.pointsWorld(ROOK,['root','foot.L','foot.R','lowerleg01.L','lowerleg01.R','head']);
 track.push({label,t:L.state().sceneTime,carry:g.carry,gaps:g.gaps,legs:g.legs,props:g.props,head:g.head,joints:w,ground:{L:L.groundAt(w['foot.L'][0],w['foot.L'][2]),R:L.groundAt(w['foot.R'][0],w['foot.R'][2])},phase:page.window.document.querySelector('#phase')?.textContent||''});};
// Waiting: 3 s of idle before the first move.
for(let i=0;i<3*FPS;i++){L.step(1/FPS,FPS,false);sample('ожидание');}
const play=(from,to,label)=>{if(!L.play(from,to))throw Error(`ход ${from}-${to} не принят`);let n=0;
 do{L.step(1/FPS,FPS,false);sample(label);}while(L.state().busy&&++n<60*FPS);
 for(let i=0;i<.5*FPS;i++){L.step(1/FPS,FPS,false);sample(label);}};
play('a2','a4','пешка');play('b7','b6','чёрные');
play('a1','a3','вперёд на две');play('b6','b5','чёрные');
play('a3','h3','вбок на семь');play('a7','a6','чёрные');
play('h3','h7','взятие h7');play('g7','g6','чёрные');
play('h7','h5','назад на две');
await mkdir(path.dirname(OUT),{recursive:true});await writeFile(OUT,JSON.stringify({fps:FPS,track}));

// Waiting: props still.
const idle=track.filter(t=>t.label==='ожидание');
const drift=Object.fromEntries(Object.keys(idle[0].props).map(k=>[k,Math.max(...idle.map(t=>Math.hypot(...t.props[k].map((v,i)=>v-idle[0].props[k][i]))))]));
check('ожидание: молот и щит не двигаются',Object.values(drift).every(d=>d<.003),Object.fromEntries(Object.entries(drift).map(([k,v])=>[k,r3(v)])));

// Moving.
const moving=track.filter(t=>t.label!=='ожидание'&&t.label!=='пешка'&&t.label!=='чёрные');
const minGap=Object.fromEntries(Object.keys(f.gaps).map(k=>[k,Math.min(...moving.map(t=>t.gaps[k]))]));
check('ход: молот и щит не уходят в землю',Object.values(minGap).every(g=>g>=-.002),Object.fromEntries(Object.entries(minGap).map(([k,v])=>[k,r3(v)])));
const carried=moving.filter(t=>t.carry>.999),liftGap=Object.fromEntries(Object.keys(f.gaps).map(k=>[k,Math.min(...carried.map(t=>t.gaps[k]))]));
check('ход: несёт над землёй (не меньше 8 см)',carried.length>0&&Object.values(liftGap).every(g=>g>=.08),{frames:carried.length,...Object.fromEntries(Object.entries(liftGap).map(([k,v])=>[k,r3(v)]))});
const stanceLegs=f.legs,legMin=Object.fromEntries(Object.keys(f.legs).map(k=>[k,Math.min(...moving.map(t=>t.legs[k]))]));
check('ход: молот и щит проходят мимо ног (≥ 10 см от оси ноги)',Object.values(legMin).every(d=>d>=.1),{stance:Object.fromEntries(Object.entries(stanceLegs).map(([k,v])=>[k,r3(v)])),moving:Object.fromEntries(Object.entries(legMin).map(([k,v])=>[k,r3(v)]))});

// Feet, per rook move (each from its start to the rest after it). The foot
// checks read records at 30 Hz with joints rounded to 1 mm, as the motion
// library keeps them: so the track is taken every FPS/30 frame.
const HZ=30,every=Math.max(1,Math.round(FPS/HZ));
for(const label of ['вперёд на две','вбок на семь','взятие h7','назад на две']){
 const frames=track.filter(t=>t.label===label).filter((t,i)=>i%every===0).map(t=>t.joints),m=measure(frames,HZ);
 for(const s of ['L','R']){const x=m.feet[s];
  check(`${label}: стопа ${s} не скользит`,x.slides<=LIMITS.slides,{slides:x.slides,slidM:r3(x.slid)});
  check(`${label}: стопа ${s} не проскальзывает на шаге (≤ 3 см)`,x.skid<=LIMITS.skid,{skidM:r3(x.skid)});
  check(`${label}: стопа ${s} не семенит`,x.micro<=LIMITS.micro&&x.perSecond<=LIMITS.perSecond,{micro:x.micro,perSecond:+x.perSecond.toFixed(2),steps:x.steps.map(y=>+y.length.toFixed(2))});
  // Between two real steps (a move of MICRO or a lift of LIFTED) the foot
  // stands at least 0,1 s (RULES.md).
  const real=x.steps.filter(y=>y.length>=MICRO||y.lift>=LIFTED),stands=real.slice(1).map((y,i)=>(y.from-real[i].to)/HZ);
  check(`${label}: стопа ${s} стоит между шагами не меньше 0,1 с`,stands.every(t=>t>=.1),{stands:stands.map(t=>+t.toFixed(2))});}
 check(`${label}: таз не дрожит`,m.shake.root<=LIMITS.rootShake,{root:m.shake.root});
}

// Head in the world: speed and acceleration over all frames.
const qmul=(a,b)=>[a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
const conj=q=>[-q[0],-q[1],-q[2],q[3]];
const omega=(a,b)=>{let d=qmul(b,conj(a));if(d[3]<0)d=d.map(v=>-v);const s=Math.hypot(d[0],d[1],d[2]),ang=2*Math.atan2(s,d[3]);return s<1e-9?[0,0,0]:[0,1,2].map(i=>d[i]/s*ang*FPS);};
const w=track.slice(1).map((t,i)=>omega(track[i].head,t.head)),speed=Math.max(...w.map(v=>Math.hypot(...v)))*180/Math.PI;
// Acceleration over 3 frames (1/20 s at 60 fps), as the neck checks read it.
const acc=Math.max(...w.slice(3).map((v,i)=>Math.hypot(...v.map((x,k)=>x-w[i][k]))*FPS/3))*180/Math.PI;
check('голова: не быстрее 348°/с',speed<=348,{peak:Math.round(speed)});
check('голова: разгон не больше 3232°/с²',acc<=3232,{peak:Math.round(acc)});
console.log(failures.length?`${failures.length} проверок не прошло`:'все проверки ладьи прошли');
process.exit(failures.length?1:0);
