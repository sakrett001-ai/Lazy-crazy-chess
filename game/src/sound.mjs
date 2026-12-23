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

// Both mixes share the output limiter, stop/mute handling and cue clock.
function play(kind,power=1,pan=0){emit(kind,power,pan,false)}
function combat(kind,power=1,pan=0){emit(kind,power,pan,true)}
function emit(kind,power,pan,close){
  if(!enabled||!master||ctx.state==='closed'||!Number.isFinite(power)||power<=0)return;
  const t=ctx.currentTime+.006,out=ctx.createGain();
  out.gain.value=clamp(power,0,1.45)*(close?1.48:1);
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
  if(close&&armour(kind,power,tune,note))return;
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

// Close perspective for armoured rooks. Short noisy impacts, a much
// quieter set of inharmonic modes, then a floor reflection. No samples
// or timers: offline capture schedules the same layers on the audio clock.
function armour(kind,power,tune,note){
  const grain=(hz,end,len,gain,delay=0,rise=.002)=>
    note(hz*tune,end*tune,len,gain,delay,'air',rise);
  function body(gain,delay=0){
    // Fast attack on wood/leather and short low-mid cavity resonance.
    // Little pitch bend: the initial crack comes from the noise band.
    grain(1410,370,.092,.62*gain,delay,.001);
    grain(397,159,.24,1.05*gain,delay+.003);
    note(109*tune,87,.27,.41*gain,delay+.004,'sine',.003);
    note(185*tune,169,.15,.19*gain,delay+.007,'triangle',.002);
    grain(524,218,.28,.27*gain,delay+.044,.011);
  }
  function rim(root,gain,tail,delay=0){
    grain(5200,2350,.061,.65*gain,delay,.001);
    grain(2400,780,.14,.37*gain,delay+.006);
    for(const [ratio,level,life] of [[1,.16,.72],[1.41,.09,1],[2.69,.089,.64],[4.14,.05,.47],[6.39,.042,.38]]){
      const f=root*tune*ratio;
      note(f,f*.999,tail*life,gain*level,delay+.002,'sine',.001);
    }
  }
  switch(kind){
    case 'start':
      // A bracer settles and the first foot scuffs the board.
      grain(420,145,.52,.64,0,.082);
      grain(1970,610,.30,.21,.022,.046);
      grain(4700,930,.14,.14,.133);
      grain(3620,1720,.12,.11,.171);
      break;
    case 'step':
      // The step cues already carry speed-dependent power.
      grain(670,212,.15,1.31);
      note(114*tune,94,.155,.37,0,'sine',.002);
      grain(2060,571,.11,.57,.011);
      grain(5070,1960,.09,.20,.034+.015*Math.random());
      break;
    case 'swing':case 'feint':case 'dodge':
      grain(318,588,.27,.89,0,.129);
      grain(1220,435,.20,.44,.049,.083);
      grain(2460,980,.16,.15,.025,.029);
      break;
    case 'shield':case 'parry':
      body(.99);rim(429,.91,.52);
      grain(2100,495,.15,.37,.043);
      break;
    case 'loose':
      // A fast rub as the shaft leaves the gauntlet, ending in a loose clack.
      grain(890,2870,.24,.33,0,.039);
      grain(3350,1480,.085,.28,.059);
      rim(843,.32,.21,.093);
      break;
    case 'clang':{
      // A dropped hammer can tick the tiles several times. Spend the
      // long resonance only on its first hard contact.
      const k=Math.min(1,power);
      body(.26*k);rim(568,.32+.32*k,.13+.51*k);
      break;
    }
    case 'ram':
      body(.91);rim(302,.51,.31,.006);
      grain(3200,471,.23,.34,.037);
      grain(180,94,.39,.71,.068,.026);
      break;
    case 'elbow':case 'body':
      body(.89);
      grain(2870,765,.076,.38);
      note(446*tune,428,.101,.13,.003,'sine',.002);
      break;
    case 'drive':
      body(.72);rim(269,.32,.29,.004);
      for(const [at,f,g] of [[.016,991,.48],[.165,1610,.34],[.382,1340,.42],[.494,821,.31]]){
        grain(f,373,.26,g,at,.055);
        grain(295,158,.29,1.31*g,at,.046);
        grain(3600,1060,.136,.43*g,at+.041,.024);
      }
      break;
    case 'finish':
      body(1.12);rim(369,.87,.84);
      note(70,57,.53,.32,.012,'sine',.012);
      grain(2210,245,.43,.22,.081,.022);
      break;
    case 'fall':
      body(1.18);rim(253,.60,.30,.024);
      body(.63,.117);grain(1850,330,.50,.39,.132,.047);
      grain(3240,800,.126,.25,.243);
      break;
    default:return false;
  }
  return true;
}
export const sound={unlock,enable,play,combat,stop};
