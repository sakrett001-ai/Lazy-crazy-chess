// One shared noise buffer. All notes and impacts have finite envelopes and
// use the audio clock, including the short opening figure of a duel.
let ctx,master,noise,enabled=true;
const active=new Set();
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));

function unlock(){
  if(!enabled)return;
  try{
    if(!ctx){
      const Audio=globalThis.AudioContext||globalThis.webkitAudioContext;
      if(!Audio)return;
      ctx=new Audio();
      master=ctx.createGain();
      master.gain.value=.67;
      // Soft knee followed by a bounded output, even on simultaneous hits.
      const limit=ctx.createWaveShaper();
      limit.curve=Float32Array.from({length:2049},(_,i)=>.67*Math.tanh(1.6*(i-1024)/1024));
      master.connect(limit).connect(ctx.destination);
      noise=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*.88),ctx.sampleRate);
      const data=noise.getChannelData(0);
      for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
    }
    if(ctx.state!=='running')return ctx.resume().catch(()=>{});
  }catch{enabled=false;}
}

function stop(){
  if(!ctx)return;
  const t=ctx.currentTime;
  for(const {out,sources} of active){
    out.gain.setTargetAtTime(0,t,.004);
    for(const voice of sources)voice.stop(t+.024);
  }
  active.clear();
}
function enable(on){
  enabled=!!on;
  if(!enabled)stop();
}

function play(kind,power=1,pan=0){
  if(!enabled||!master||ctx.state==='closed'||!Number.isFinite(power)||power<=0)return;
  const t=ctx.currentTime+.006,out=ctx.createGain();
  out.gain.value=clamp(power,0,1.45);
  const bus={out,sources:new Set()};
  if(pan&&Number.isFinite(pan)&&ctx.createStereoPanner){
    const pos=ctx.createStereoPanner();
    pos.pan.value=clamp(pan,-.85,.85);
    out.connect(pos).connect(master);
  }else out.connect(master);
  const tune=.96+Math.random()*.08;

  // Tone and filtered air share the same attack and exponential release.
  function note(hz,end,duration,level,delay=0,wave='sine',attack=.006){
    const a=t+delay,b=a+duration,amp=ctx.createGain();
    const air=wave==='air',src=air?ctx.createBufferSource():ctx.createOscillator();
    let node=src;
    if(air){
      src.buffer=noise;
      node=ctx.createBiquadFilter();
      node.type='bandpass';node.Q.value=.75;
      src.connect(node);
    }else src.type=wave;
    node.frequency.setValueAtTime(hz,a);
    node.frequency.exponentialRampToValueAtTime(end,b);
    amp.gain.setValueAtTime(0,a);
    amp.gain.linearRampToValueAtTime(level,a+attack);
    amp.gain.exponentialRampToValueAtTime(.0001,b);
    node.connect(amp).connect(out);
    active.add(bus);
    bus.sources.add(src);
    src.onended=()=>{
      bus.sources.delete(src);
      if(!bus.sources.size){active.delete(bus);out.disconnect();}
    };
    if(air)src.start(a,Math.random()*.24);
    else src.start(a);
    src.stop(b+.004);
  }
  function drum(delay,gain,base=84){
    note(base*2.1,base*.63,.43,.45*gain,delay);
    note(660,160,.13,.24*gain,delay,'air');
    note(base*1.49,base*1.07,.27,.11*gain,delay+.012,'triangle');
  }
  function steel(f,tail){
    note(3700,820,.135,.3,0,'air',.003);
    for(const [multiple,gain,decay] of [[1,.18,1],[1.62,.105,.87],[2.42,.06,.66],[3.84,.035,.36]]){
      const hz=f*tune*multiple;
      note(hz,hz*.986,tail*decay,gain,.004);
    }
  }
  switch(kind){
    case 'start':
      for(const [dt,g] of [[0,.70],[.31,.36],[.47,.44],[.63,.73],[.94,.31],[1.25,.48]])
        drum(dt,g,73.4);
      for(const [dt,f] of [[0,146.83],[.31,220],[.63,293.66],[.94,329.63]])
        note(f,f,.53,.074,dt,'triangle',.022);
      break;
    case 'end':case 'check':
      for(const [i,f] of (kind==='check'?[466,392]:[220,293.66,440]).entries())
        note(f,f,.62,.13,.11*i,'triangle',.014);
      break;
    case 'move':case 'select':
      note(kind==='move'?410:625,kind==='move'?168:412,.11,.12,0,'triangle');
      note(1490,460,.07,.06,0,'air');break;
    case 'step':
      note(170*tune,61,.18,.18);
      note(900*tune,215,.135,.145,0,'air');break;
    case 'shot':
      note(1120,267,.2,.17,0,'triangle',.003);
      note(2630,550,.29,.22,.025,'air',.03);break;
    case 'swing':case 'dodge':case 'feint':
      note(kind==='swing'?2100:1090,185,.29,kind==='feint'?.16:.32,0,'air',.078);
      break;
    case 'parry':steel(902,.67);drum(.005,.39,116);break;
    case 'shield':steel(491,.49);drum(.002,.70,97);break;
    case 'body':drum(0,.86);note(1850,340,.17,.25,0,'air');break;
    case 'ram':drum(0,1.11,70);steel(319,.32);drum(.105,.33,98);break;
    case 'elbow':
      // A padded blow with a very short cuirass resonance. Let the lower
      // thump through rather than giving it the long ring of the hammer.
      note(205*tune,57,.235,.54,0,'sine',.003);
      note(1230,260,.132,.47,0,'air',.002);
      note(354*tune,282,.18,.16,.006,'triangle',.002);
      note(731*tune,694,.095,.08,.012);break;
    case 'drive':
      // Short catch, then three overlapping slips of the rims and boots.
      // The last layer dies away as the 660 ms push ends.
      drum(0,.66,84);
      note(610*tune,284,.22,.10,0,'triangle');
      for(const [when,hz,strength] of [[.015,1250,.28],[.196,1830,.34],[.375,1450,.30]]){
        note(hz*tune,430,.285,strength,when,'air',.064);
        note(320,93,.266,strength*.91,when+.01,'air',.055);
        note(hz*.26,hz*.19,.212,.034,when+.025,'triangle',.055);
      }
      break;
    case 'finish':drum(0,1.15,71);steel(618,.79);drum(.16,.51,66);break;
    case 'loose':
      note(1300,190,.21,.25,0,'air',.015);note(325,91,.09,.13,0,'triangle');steel(1720,.34);break;
    case 'clang':
      drum(0,.84,92);steel(711,.9);note(1220,90,.28,.21,.02,'air');break;
    case 'fall':
      drum(0,.91,74);drum(.112,.38,105);
      note(925,165,.54,.37,.02,'air',.04);break;
    default:out.disconnect();
  }
}
export const sound={unlock,enable,play,stop};
