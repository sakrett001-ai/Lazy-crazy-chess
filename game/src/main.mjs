import {battleStep} from './combat-clock.mjs';
import {loadRooks} from './rooks.mjs';
import {duration} from './travel.mjs';
import {Game,DEMOS,demo,PROMOTIONS} from './rules.mjs';
import {sound} from './sound.mjs';
import {stage} from './stage.mjs';
const $=id=>document.getElementById(id),all=q=>Array.from(document.querySelectorAll(q));
const world=$('world'),aside=document.querySelector('aside'),storage='living-chess-04';
const names={r:'Ладья',b:'Слон',p:'Пешка',n:'Конь',q:'Ферзь',k:'Король'};
const glyph={p:'♟︎',r:'♜',b:'♝',n:'♞',q:'♛',k:'♚'};
const profiles={
 r:['Тяжёлая пехота','Таран щитом','Латная рукавица держит молот. Ладья принимает удар на щит, теснит противника корпусом и бьёт сверху.'],
 b:['Дуэлянт','Ложный выпад','Узкая перчатка позволяет менять угол рапиры. Слон провоцирует замах, уходит с линии атаки и колет в открывшийся бок.'],
 p:['Копейщик','Укол из-за щита','Кожаная обмотка держит древко. Пешка сокращает шаг, прикрывается щитом и направляет остриё вперёд.'],
 n:['Тяжёлая конница','Удар на скаку','Всадник собирает поводья одной рукой и опускает пику другой. Перед ударом конь переходит на галоп.'],
 q:['Арбалетчица','Двойная угроза','Палец лежит у спуска арбалета. Ферзь открывает бой выстрелом и переходит на кинжал, когда соперник подходит вплотную.'],
 k:['Командир','Ответный удар','Кованая перчатка защищает запястье. Король держит щит у корпуса, отводит клинок противника и отвечает мечом.']
};
let view,analyse=false,overhead=false,chosen=0,rigData=null;
function resetAnalysis(){
 analyse=false;overhead=false;chosen=0;rigData=null;
 $('footCam').hidden=true;
 $('skeleton').hidden=$('rigSide').hidden=$('rigLayer').hidden=true;
}
function showJoints(){
 const first=record?record.piece:role;
 const second=record?.victim.type;
 const active=first==='r'||second==='r';
 if(!active){resetAnalysis();return}
 const btn=$('skeleton'),side=$('rigSide');
 btn.hidden=false;btn.classList.toggle('active',analyse);
 btn.title=analyse?'Скрыть суставы':'Показать суставы';
 btn.setAttribute('aria-pressed',String(analyse));
 side.hidden=!analyse||first!=='r'||second!=='r';
 $('rigLayer').hidden=!analyse;
 $('footCam').hidden=!analyse||!record;
 $('footCam').setAttribute('aria-pressed',String(overhead));
 if(!analyse){rigData=null;return}
 if(first!=='r')chosen=1;
 if(second!=='r')chosen=0;
 rigData=view.joints($('rigLayer'),chosen,overhead);
 side.textContent=rigData.color==='w'?'♖':'♜';
 side.title=rigData.color==='w'?'Выбрать чёрную ладью':'Выбрать белую ладью';
 side.setAttribute('aria-label',side.title);
}
$('skeleton').onclick=()=>{analyse=!analyse;refreshDetail()};
$('footCam').onclick=()=>{overhead=!overhead;resetOrbit();refreshDetail()};
$('rigSide').onclick=()=>{chosen=1-chosen;refreshDetail()};
const orbit={yaw:0,zoom:0};
function resetOrbit(){
 orbit.yaw=orbit.zoom=0;drag=null;
 document.body.classList.toggle('review',!!record&&paused);
}
function nudge(direction){
 if(record&&paused)seekTo(time+direction/120);
}
try{view=stage($('stage'))}catch(e){console.warn('Резервный режим',e)}
if(!view){
 $('stage').replaceChildren();$('top').hidden=true;$('cinema').value='off';$('cinema').disabled=true;
 for(const btn of all('[data-tab]:not([data-tab=game])'))btn.disabled=true;
}
let game=new Game(),selected=null,tab='game',flip=false,top=false,busy=false,muted=false;
let cpuTimer,job=0,record=null,paused=false,rate=1,time=0,plan,variant=0;
let role='r',team='w',yaw=.39,focus='all',stance='idle',phase=0,drag=null;
try{
 const data=JSON.parse(localStorage.getItem(storage));
 if(data){game=Game.restore(data.game);$('opponent').value=data.cpu?'cpu':'local';
 if(view&&['off','quick','auto'].includes(data.cinema))$('cinema').value=data.cinema;
 muted=!!data.muted;flip=!!data.flip;top=!!data.top}
}catch{}
function save(){
 try{localStorage.setItem(storage,JSON.stringify({game:game.save(),cpu:$('opponent').value==='cpu',cinema:$('cinema').value,muted,flip,top}))}catch{}
}
function updateSound(){sound.enable(!muted);$('sound').setAttribute('aria-pressed',String(!muted))}
updateSound();
document.addEventListener('pointerdown',()=>sound.unlock(),true);
document.addEventListener('keydown',()=>sound.unlock(),true);
$('sound').onclick=()=>{muted=!muted;updateSound();save();if(!muted)sound.play('select')};
const pad=n=>String(n).padStart(2,'0');
const cpu=()=>game.turn==='b'&&$('opponent').value==='cpu'&&!game.status.over;
const previousFight=()=>game.history.findLast(m=>m.victim);
const cells=new Map(),labels=[];
function cell(s){
 const b=document.createElement('button');b.dataset.square=s;b.onclick=()=>select(s);
 $('squares').append(b);cells.set(s,b);
}
for(let i=8;i>=1;i--)for(const f of 'abcdefgh')cell(f+i);
for(const l of 'abcdefgh12345678'){
 const b=document.createElement('span');b.textContent=l;$('squares').append(b);labels.push(b);
}
function place(b,x,y,w,h,sz){Object.assign(b.style,{left:x+'px',top:y+'px',width:w+'px',height:h+'px',fontSize:sz+'px'})}
function board(){
 let grid=view?.board(game.pieces,flip,top);
 if(!grid){
  const x=world.clientWidth/2,y=world.clientHeight/2+14,w=Math.min(x*2-20,y*2-77)/8.5;
  grid={x,y,w,h:w,dir:flip?-1:1};
 }
 const {x,y,w,h,dir}=grid;
 const moves=selected?game.legal(selected):[],last=game.history.at(-1);
 for(const [s,b] of cells){
  const i=s.charCodeAt(0)-97,j=8-Number(s[1]),p=game.at(s),m=moves.find(v=>v.to===s);
  place(b,x+(i-3.5)*w*dir,y+(j-3.5)*h*dir,w,h,view?Math.max(11,h*.275):h*.77);
  b.className=[top&&view?'orthogonal':'',!view?'flat':'',!view&&p?.color==='w'?'ivory':'',(i+j)%2?'deep':'',last&&[last.from,last.to].includes(s)?'last':'',
    s===selected?'selected':'',m?(m.captured?'capture':'legal'):'',p?.type==='k'&&p.color===game.turn&&game.status.check?'check':''].join(' ');
  b.textContent=(!view&&p)?glyph[p.type]:'';
  if(view&&p&&(top||p.type!=='p')){
   const icon=document.createElement('i');icon.className='symbol'+(p.color==='w'?' light':'');
   icon.setAttribute('aria-hidden','true');icon.textContent=glyph[p.type];b.append(icon);
  }
  const label=s+(p?' · '+names[p.type]+' · '+(p.color==='w'?'белые':'чёрные'):'')+(m?' · '+(m.captured?'взятие':'ход'):'');
  b.title=label;b.setAttribute('aria-label',label);b.setAttribute('aria-pressed',String(selected===s));
 }
 for(const [i,l] of labels.entries()){
  const dx=i<8?(i-3.5)*dir:-4.13,dy=i<8?4.13:(11.5-i)*dir;
  place(l,x+dx*w,y+dy*h,w*.25,h*.28,Math.max(9,Math.min(15,.19*h)));
 }
 $('top').classList.toggle('active',top);$('flip').classList.toggle('active',flip);
}
function info(){
 const {over,reason,winner,check}=game.status,history=game.history;
 const results={mate:'Мат · '+(winner==='w'?'победили белые':'победили чёрные'),stalemate:'Пат · ничья',material:'Ничья по материалу',fifty:'Ничья · 50 ходов',repetition:'Ничья · повторение'};
 $('status').textContent=over?results[reason]:(check?'Шах · ':'')+(game.turn==='w'?'Ход белых':cpu()?'Компьютер думает':'Ход чёрных');
 $('side').classList.toggle('dark',(winner||game.turn)==='b');
 $('count').textContent='№ '+game.fen.split(' ')[5];
 const p=selected&&game.at(selected);
 $('hint').textContent=over?'Партия завершена. Можно отменить ход или начать заново.':p?names[p.type]+' · '+selected+(game.legal(selected).length?' — выберите поле для хода.':' — нет доступных ходов.'):!view?'Для боёв нужен WebGL 2. Можно играть на плоской доске.':check?'Защитите короля.':history.length?'Выберите фигуру и поле для хода.':'Выберите фигуру. Доступные поля подсветятся.';
 $('undo').disabled=!history.length;$('replay').disabled=!view||!previousFight();
 const log=$('history');log.replaceChildren();
 let row;
 for(const m of history){
  if(m.color==='w'||!row){
   row=document.createElement('div');log.append(row);
   const n=document.createElement('span');n.textContent=m.before.split(' ')[5]+'.';row.append(n);
   if(m.color==='b')row.append(document.createElement('span'));
  }
  const text=document.createElement('span');text.textContent=m.san;row.append(text);
 }
 log.scrollTop=log.scrollHeight;
}
function lock(on){
 busy=on;aside.inert=on;$('squares').inert=on;$('flip').disabled=$('top').disabled=on;
}
function schedule(){
 clearTimeout(cpuTimer);
 if(tab==='game'&&cpu()&&!busy&&!$('confirm').open)
  cpuTimer=setTimeout(()=>{if(busy||tab!=='game'||!cpu())return;const m=game.choose();if(m)play(m.from,m.to,m.promotion)},520);
}
function idle(){
 resetAnalysis();
 setAssist(null);
 $('detail').hidden=true;
 cancelAnimationFrame(job);sound.stop();lock(false);record=null;selected=null;paused=false;time=0;
 resetOrbit();$('telemetry').hidden=true;inspection=false;closeUp=null;
 $('caption').textContent='';$('transport').hidden=true;$('inspector').hidden=true;
 document.body.dataset.mode='board';board();info();schedule();
}
function select(s){
 if(busy||game.status.over||cpu())return;
 if(tab==='duels')chooseTab('game');
 const pick=selected&&game.legal(selected).find(m=>m.to===s);
 if(pick){
  if(!pick.promotion)return play(selected,s);
  $('choices').replaceChildren();
  for(const t of PROMOTIONS){
   const b=document.createElement('button');b.innerHTML='<span>'+glyph[t]+'</span>'+names[t];
   b.onclick=()=>{$('promotion').close();play(selected,s,t)};$('choices').append(b);
  }
  $('promotion').showModal();return;
 }
 selected=game.at(s)?.color===game.turn&&selected!==s?s:null;
 if(selected)sound.play('select',.56);board();info();
}
function finishMove(){
 idle();sound.play(game.status.over?'end':game.status.check?'check':'move');
}
function play(from,to,promotion){
 if(busy)return;
 const before=game.pieces,m=game.play(from,to,promotion);if(!m)return;
 save();lock(true);clearTimeout(cpuTimer);
 const capture=m.victim&&$('cinema').value!=='off';
 if(!view)return finishMove();
 const seconds=duration(from,to);
 for(const icon of all('#squares .symbol'))icon.hidden=true;
 const begin=performance.now();
 function step(now){
  const u=Math.min(1,(now-begin)/1000/seconds);
  if(u>=1){if(capture)showFight(m,true);else finishMove();return}
  const active=[{id:m.id,to:m.to,u,charge:capture}];
  if(m.rook)active.push({...m.rook,u,castle:true});
  view.board(before,flip,top,active);job=requestAnimationFrame(step);
 }
 job=requestAnimationFrame(step);
}
let lastFrame,playingMove=false,cue=0;
const alternates=new Map();
const fingerNames=['Большой','Указательный','Средний','Безымянный','Мизинец'];
const strength=[];
const meters=fingerNames.map(name=>{
 const line=document.createElement('div');
 line.innerHTML='<span>'+name+'</span><i></i><b>0 Н</b>';$('forces').append(line);
 const label=document.createElement('label'),slider=document.createElement('input'),value=document.createElement('output');
 slider.type='range';slider.min='85';slider.max='150';slider.step='1';slider.value='100';
 slider.setAttribute('aria-label',name);
 slider.oninput=()=>value.value=slider.value+'%';slider.oninput();
 strength.push(slider);label.append(name,slider,value);$('adjust').append(label);
 return line;
});
function pressure(n){for(const s of strength){s.value=n;s.oninput()}}
$('tighten').onclick=()=>pressure(120);$('normal').onclick=()=>pressure(100);
for(const b of all('[data-blow]'))b.onclick=()=>{
 const s=demo('breach'),g=new Game(s.fen);
 showFight(g.play(s.from,s.to),false,{level:b.dataset.blow,strength:strength.map(x=>+x.value/100)});
};
let closeUp=null,inspection=false,highlights=[],comparison=null;
function brawl(compare=false,directed=false){
 const s=demo('breach'),g=new Game(s.fen);
 showFight(g.play(s.from,s.to),false,{level:'heavy',strength:[1,1,1,1,1],showcase:true,compare,directed,recover:true});
}
$('brawl').onclick=()=>brawl(false,true);
$('recoveryLab').onclick=()=>{
 brawl(true);
 analyse=true;overhead=true;chosen=1;
 seekTo(plan.events.find(e=>e.riposte).at);
};
function setAssist(setting){
 comparison=setting;
 const button=$('assist'),on=setting?.recover??true;
 button.hidden=!setting;
 button.textContent=on?'С коррекцией':'Без коррекции';
 button.setAttribute('aria-pressed',String(on));
 button.title=on?'Отключить коррекцию шага':'Включить коррекцию шага';
}
$('assist').onclick=()=>{
 if(!comparison||!record)return;
 setAssist({...comparison,recover:!comparison.recover});
 plan=view.start(record,variant,comparison);
 // The two plans share the attack times, but their footfall cues differ.
 alignCues();
 drawFight();
 lastFrame=performance.now();
};
$('stanceLab').onclick=()=>{
 brawl();
 analyse=true;overhead=true;chosen=0;
 seekTo(0);
};
$('jointLab').onclick=()=>{
 brawl();
 analyse=true;chosen=1;
 seekTo(plan.events.find(e=>e.kind==='elbow'&&e.rising).at);
};
const nextBeat=()=>highlights.find(h=>h.at>time+.006)??highlights[0];
// Web build fetches a separate file only on the first rook close-up.
 // The standalone edition reads the same payload locally, also on demand.
const canLoad=!!$('rook-pack')||['http:','https:'].includes(location.protocol);
let models='idle',high=true;
function refreshDetail(){
 if(record)drawFight();else if(tab==='cast')inspect();
}
function needRooks(on){
 const el=$('detail');
 el.hidden=!on||!canLoad;
 if(el.hidden)return;
 if(models==='idle'){
  document.body.dataset.detail=models='loading';
  loadRooks().then(data=>{
   view.models(data);
   document.body.dataset.detail=models='ready';
   refreshDetail();
  },e=>{
   console.warn('Пакет ладей не открылся',e);
   document.body.dataset.detail=models='error';
   refreshDetail();
  });
 }
 const ready=models==='ready';
 el.disabled=models==='loading';
 el.textContent=ready?(high?'HD':'SD'):el.disabled?'…':'↻ HD';
 el.classList.toggle('active',ready&&high);
 el.setAttribute('aria-pressed',String(ready&&high));
 el.title=ready?(high?'Показать упрощённые модели':'Вернуть детальные модели'):
  el.disabled?'Загружаем ладей':'Повторить загрузку моделей';
 el.setAttribute('aria-label',el.title);
}
$('detail').onclick=()=>{
 if(models==='error')models='idle';
 else{high=!high;view.detail(high)}
 refreshDetail();
};
function drawFight(){
 needRooks(record.piece==='r'||record.victim.type==='r');
 const snap=plan.weapons.reading(time);
 const near=!plan.directed&&(inspection||highlights.length>0)&&(closeUp??(!analyse&&(time-snap.at>.012&&time-snap.at<.205)));
 view.frame(time,near,paused?orbit:null,analyse&&overhead,analyse);
 showJoints();
 $('seek').value=Math.round(time/plan.duration*10000);
 if(highlights.length){
  $('moment').textContent=nextBeat().name;
  return;
 }
 if(!inspection)return;
 $('telemetry').hidden=analyse||snap.release!==null&&time>snap.release+.44&&!near;
 if($('macro').classList.contains('active')!==near){
  $('macro').classList.toggle('active',near);
  $('macro').textContent=near?'Арена':'Кисть';
 }
 const settled=plan.weapons.trajectory?.samples.at(-1).t;
 const state={held:'Удерживает',sliding:'Скольжение',recovered:'Хват восстановлен',released:snap.airborne?'Молот в полёте':time-snap.release<settled?'Отскок':'Молот на доске'};
 $('gripState').textContent=time<snap.at?'Подготовка':state[snap.state];
 const f=n=>(Math.abs(n)<.05?0:n).toFixed(1).replace('.',',');
 $('meterTitle').textContent='ЧЁРНЫЕ · '+f(snap.impulse)+' Н·с';
 $('gripData').textContent=(time<snap.at?'Удар '+f(snap.impulse)+' Н·с':Math.round((time-snap.at)*1000)+' мс')+' · '+f(snap.slip*1000)+' мм';
 for(const [index,line] of meters.entries()){
  const force=snap.forces[index];
  line.lastElementChild.textContent=Math.round(force)+' Н';
  line.style.setProperty('--f',Math.min(100,force*1.22)+'%');
 }
}
$('macro').onclick=()=>{
 closeUp=!$('macro').classList.contains('active');drawFight();
};
function seekTo(t){
 if(!record)return;
 if(!paused)$('pause').click();
 time=Math.max(0,Math.min(t,plan.duration-.001));
 alignCues();
 drawFight();
}
function alignCues(){
 cue=plan.events.findIndex(e=>e.at>time);if(cue<0)cue=plan.events.length;
}
$('seek').oninput=e=>seekTo(+e.target.value*plan.duration/10000);
$('moment').onclick=()=>seekTo(highlights.length?nextBeat().at:plan.weapons.monitored.at+.103);
function showFight(m,inGame=false,setting=null){
 if(!view||!m?.victim)return;
 clearTimeout(cpuTimer);cancelAnimationFrame(job);lock(true);
 resetAnalysis();record=m;playingMove=inGame;
 setAssist(setting?.compare?setting:null);
 document.body.dataset.mode='fight';$('transport').hidden=false;
 $('caption').textContent=names[m.piece]+'  ×  '+names[m.victim.type]+'   ·   '+m.from+'–'+m.to;
 const key=m.piece+m.victim.type;
 variant=setting?1:(alternates.get(key)??(key==='rr'?1:0));
 if(!setting)alternates.set(key,1-variant);
 plan=view.start(m,variant,setting);inspection=!!setting&&!setting.showcase&&!!plan.weapons.monitored;closeUp=null;
 highlights=setting?.showcase?plan.events.filter(e=>e.brawl||e.riposte||e.kind==='finish').map(e=>({
  name:e.riposte?'Ответ':e.kind==='ram'?'Таран':e.kind==='elbow'?(e.rising?'Локоть II':'Локоть I'):e.kind==='drive'?'Натиск':'Финал',
  at:e.at+(e.kind==='drive'?.32:.01)
 })):[];
 $('macro').hidden=$('moment').hidden=$('telemetry').hidden=!inspection;
 $('moment').hidden=!inspection&&!highlights.length;
 $('moment').textContent='Удар';
 if(highlights.length)$('caption').textContent=comparison?'Шаг после удара  ·  a4 × f4':'Рукопашная  ·  a4 × f4';
 $('macro').classList.remove('active');$('macro').textContent='Кисть';
 if(inspection)$('caption').textContent='Ладьи  ·  '+({light:'Лёгкий',medium:'Средний',heavy:'Сильный'})[setting.level]+' удар'+(setting.strength.every(k=>k===setting.strength[0])?'  ·  Хват '+Math.round(100*setting.strength[0])+'%':'  ·  Свой хват');
 rate=inGame&&$('cinema').value==='quick'?2:1;
 paused=false;time=0;cue=0;resetOrbit();lastFrame=performance.now();
 $('pause').textContent='Пауза';$('slow').textContent='×'+rate;
 (plan.directed?sound.combat:sound.play)('start',.6);frame(lastFrame);
}
function exitFight(){
 if(!record)return;
 if(playingMove)finishMove();else idle();
}
function frame(now){
 if(!record)return;
 if(models==='loading'&&!$('detail').hidden&&!paused){lastFrame=now;job=requestAnimationFrame(frame);return}
 const dt=Math.min(.145,Math.max(0,now-lastFrame)/1000);lastFrame=now;
 const slow=Math.abs(time-plan.finish)<.105&&rate===1;
 const contact=plan.weapons.monitored;
 const age=contact?time-contact.at:-10;
 let k=slow?.54:1;
 if(contact&&rate<=1){
  const contactBeat=plan.events.find(e=>(e.brawl||e.riposte)&&e.kind!=='drive'&&time>=e.at-.062&&time<e.at+.099);
  if(contactBeat&&rate===1)k=contactBeat.kind==='elbow'?.49:.58;
  else if((inspection||highlights.length)&&age>=-.102&&age<.216)k=.138;
  else if(age>=-.036&&age<.26)k=.43;
  else if(age>=.216&&age<1.16&&plan.weapons.loss)k=.64;
  else if(age>-.37&&age<-.102)k=contact.level==='light'?.60:contact.level==='medium'?.82:1;
 }
 if(!paused){
  if(plan.directed&&rate===1&&!analyse)time=battleStep(time,dt,plan.finish);
  else time+=dt*rate*k;
 }
 if(time>=plan.duration)return exitFight();
 drawFight();
 while(cue<plan.events.length&&plan.events[cue].at<=time){
  const e=plan.events[cue++];(plan.directed?sound.combat:sound.play)(e.kind,e.power,Math.max(-1,Math.min(1,e.x*.65)));
 }
 if(!paused)job=requestAnimationFrame(frame);
}
$('pause').onclick=()=>{
 paused=!paused;$('pause').textContent=paused?'Дальше':'Пауза';
 resetOrbit();
 if(paused){cancelAnimationFrame(job);sound.stop()}else{lastFrame=performance.now();job=requestAnimationFrame(frame)}
};
$('slow').onclick=()=>{rate=rate===1?.5:rate===.5?2:1;$('slow').textContent='×'+rate};
$('skip').onclick=exitFight;
$('replay').onclick=()=>showFight(previousFight());
$('flip').onclick=()=>{flip=!flip;save();board()};$('top').onclick=()=>{top=!top;save();board()};
$('opponent').onchange=()=>{save();idle()};$('cinema').onchange=save;
$('undo').onclick=()=>{
 clearTimeout(cpuTimer);const last=game.undo();
 if(last?.color==='b'&&$('opponent').value==='cpu'&&game.history.at(-1)?.color==='w')game.undo();
 save();idle();
};
function reset(){game=new Game();save();idle();sound.play('start')}
$('new').onclick=()=>{clearTimeout(cpuTimer);if(!game.history.length)reset();else $('confirm').showModal()};
$('reset').onclick=reset;$('confirm').onclose=schedule;
for(const [i,d] of DEMOS.entries()){
 const ex=new Game(d.fen),b=document.createElement('button');
 b.dataset.scene=d.id;
 b.innerHTML='<b>'+pad(i+1)+'</b><span>'+d.title+'<em>'+names[ex.at(d.from).type]+' × '+names[ex.at(d.to).type]+'</em></span><i></i>';
 b.onclick=()=>{const s=demo(d.id,$('range').value),g=new Game(s.fen);showFight(g.play(s.from,s.to))};
 $('scenes').append(b);
}
function inspect(){
 needRooks(role==='r');
 view.inspect(role,team,yaw,focus,stance,phase);
 showJoints();
 $('zoom').classList.toggle('active',focus==='face');$('zoom').textContent=focus==='face'?'В рост':'Портрет';
 $('hands').classList.toggle('active',['guard','grip'].includes(focus));
 $('hands').textContent=focus==='grip'?'Левая':focus==='guard'?'В рост':'Кисти';
 $('guard').classList.toggle('active',stance==='guard');$('guard').textContent=stance==='guard'?'Покой':'Стойка';
}
function outfit(){
 cancelAnimationFrame(job);phase=0;stance='idle';yaw=role==='r'?.12:.39;
 $('caption').textContent=names[role];
 const [rank,title,description]=profiles[role];
 $('profile').innerHTML='<small>'+rank.toUpperCase()+'</small><h2>'+title+'</h2><p>'+description+'</p>';
 for(const b of all('[data-piece]'))b.classList.toggle('active',b.dataset.piece===role);
 for(const b of all('[data-team]'))b.classList.toggle('active',b.dataset.team===team);
 inspect();
}
for(const [t,name] of Object.entries(names)){
 const b=document.createElement('button');b.innerHTML='<span>'+glyph[t]+'</span>'+name;b.dataset.piece=t;
 b.onclick=()=>{role=t;outfit()};$('roster').append(b);
}
for(const b of all('[data-team]'))b.onclick=()=>{team=b.dataset.team;outfit()};
$('angleL').onclick=()=>{yaw-=Math.PI/6;inspect()};$('angleR').onclick=()=>{yaw+=Math.PI/6;inspect()};
$('zoom').onclick=()=>{focus=focus==='face'?'all':'face';yaw=.24;inspect()};
$('hands').onclick=()=>{
 focus=focus==='grip'?'guard':focus==='guard'?'all':'grip';
 yaw=focus==='guard'?-1.86:focus==='grip'?.88:.39;inspect()
};
$('prevTick').onclick=()=>nudge(-1);
$('nextTick').onclick=()=>nudge(1);
$('stage').onpointerdown=e=>{
 if(!e.isPrimary||!(tab==='cast'||record&&paused))return;
 drag=[e.clientX,yaw,e.clientY,orbit.yaw,orbit.zoom];
 $('stage').setPointerCapture(e.pointerId);
};
$('stage').onpointermove=e=>{
 if(!drag||!e.isPrimary)return;
 const dx=(e.clientX-drag[0])*.013;
 if(record&&paused){
  orbit.yaw=drag[3]-dx;
  orbit.zoom=Math.min(.64,Math.max(-1.14,drag[4]+(e.clientY-drag[2])*.005));
  drawFight();
 }else if(tab==='cast'){yaw=drag[1]+dx;inspect()}
};
$('stage').ondblclick=()=>{if(record&&paused){resetOrbit();drawFight()}};
$('stage').onlostpointercapture=()=>drag=null;
$('guard').onclick=()=>{cancelAnimationFrame(job);stance=stance==='guard'?'idle':'guard';phase=0;inspect()};
$('attack').onclick=()=>{
 cancelAnimationFrame(job);stance='attack';const start=performance.now();let hit=false;
 function animate(now){
  phase=Math.min(1,(now-start)/1440);
  if(!hit&&phase>.33){hit=true;sound.play(role==='q'?'shot':'swing')}
  if(phase>=1){stance='guard';phase=0;inspect();return}
  inspect();job=requestAnimationFrame(animate);
 }
 job=requestAnimationFrame(animate);
};
function chooseTab(name){
 if(busy||(!view&&name!=='game'))return;
 clearTimeout(cpuTimer);cancelAnimationFrame(job);sound.stop();tab=name;selected=null;
 for(const b of all('[data-tab]')){
  b.classList.toggle('active',b.dataset.tab===tab);$(b.dataset.tab).hidden=b.dataset.tab!==tab;
 }
 aside.scrollTop=0;
 if(tab==='cast'){document.body.dataset.mode='cast';$('inspector').hidden=false;focus='all';outfit()}
 else idle();
}
for(const b of all('[data-tab]'))b.onclick=()=>chooseTab(b.dataset.tab);
for(const b of all('.back'))b.onclick=()=>chooseTab('game');
document.addEventListener('keydown',e=>{
 if(document.querySelector('dialog[open]'))return;
 if(paused&&record&&['Comma','Period'].includes(e.code)){
  e.preventDefault();nudge(e.code==='Comma'?-1:1);
 }
 if(e.key==='Escape'){
  if(record)exitFight();else if(!busy)chooseTab('game');
 }
 if(e.code==='Space'&&record&&e.target.tagName!=='BUTTON'){e.preventDefault();$('pause').click()}
});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&record&&!paused)$('pause').click()});
new ResizeObserver(()=>{
 if(record)drawFight();else if(tab==='cast')inspect();else if(!busy)board();
}).observe(world);
canvasRecovery();
function canvasRecovery(){
 $('stage').querySelector('canvas')?.addEventListener('webglcontextrestored',()=>{
  if(record)drawFight();else if(tab==='cast')inspect();else board();
 });
}
idle();
// Read-only instrumentation for offline browser checks.
window.chessView=()=>({fen:game.fen,tab,busy,selected,mode:document.body.dataset.mode,ply:game.history.length,paused,time,variant,orbit:{...orbit},rig:rigData,
 duration:record?plan.duration:null,highlights:record?highlights.map(h=>({...h})):[],grip:record?plan.weapons.reading(time):null,render:view?.stats()});
