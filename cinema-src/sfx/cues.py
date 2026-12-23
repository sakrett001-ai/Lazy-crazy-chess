"""Lazy Crazy Chess. Procedural acoustic score for the approach and three duels.

Run: python cues.py [walk ram fort feint] [--stems]
From ../stage/work/{name}.json read frames and event list at 30 fps.
All voices synthesized locally from oscillators, filtered noise and reverberation.
Requires Python + NumPy, SciPy, FFmpeg. No DAW, external samples or network.
"""
from pathlib import Path
import argparse,json,re,subprocess
import numpy as np
from scipy.io import wavfile
from scipy.ndimage import maximum_filter1d, uniform_filter1d
from timbres import SR,TAU,Foley,Score,clean,clock,fade,pitch,slide
ROOT=Path(__file__).resolve().parent
DATA=ROOT.parent/'stage'/'work'
FPS=30
NAMES=['walk','ram','fort','feint']
CONTACT=['parry','shield','ram','body','finish','fall']

def decisive(name,k):return k==('ram' if name=='ram' else 'finish')
# A common D-A-F-E signature is passed from the walk to the sword fights.
# Lower tuning and slower drums for armour, upper octaves for the blade.
BPM={'walk':88,'ram':153,'fort':162,'feint':176}
STYLE={
 'walk':([38,45,41,43],[74,69,65,64,62,57,62,64]),
 'ram':([38,38,34,33],[62,57,65,64,62,57,53,52]),
 'fort':([38,34,41,33],[62,57,65,64,69,65,62,60]),
 'feint':([38,41,43,33],[74,69,77,76,81,77,74,72])
}

class Arena(Foley):
    def breeze(self):
        t=clock(self.dur)
        for sign in (-1,1):
            env=(.84+.19*np.sin(TAU*.59*t+sign*1.81)+.14*self.air(t,1.1,4.5))
            snd=.037*self.air(t,58,256)+.017*self.air(t,310,1220)+.004*self.air(t,2200,4820)
            self.add(0,env*snd,.83*sign,.48)

    def fabric(self,tm,p,level=.23,dur=.22):
        t=clock(dur)
        u=t/dur
        rustle=self.air(t,250,880)*.45+.22*self.air(t,900,3720)+.11*self.air(t,3400,5250)
        ripple=np.abs(1+.44*self.air(t,27,94))
        self.add(tm-.49*dur,rustle*ripple*np.sin(np.pi*u)**1.73,p,level)
        # Small snaps at the leading edge of the cloth.
        for i in range(4):
            s=clock(.049)
            v=self.air(s,1350,6300)*.14+self.air(s,550,1800)*.22
            self.add(tm+self.rng.uniform(-.22,.29)*dur,v*fade(s,.0015)*np.exp(-81*s),p,.46*level)

    def tie(self,tm,p,gain=.11):
        t=clock(.19)
        pulse=slide(t,124,307,18.)+.36*np.sin(73*t)
        rub=.31*self.air(t,640,3020)+.42*self.air(t,210,650)
        self.add(tm-.087,fade(t,.038)*fade(.19-t,.075)*(.29*np.sin(pulse)+rub)*(.84+.26*np.cos(pulse*.27)),p,gain)
        self.metal(tm+.082,p+.12,1.71,gain*.21,True)

    def tread(self,tm,p,mass=1,sliding=False):
        self.step(tm,p,mass)
        t=clock(.26)
        # Heel and front of the boot on a massive stone square.
        x=np.sin(slide(t,114,245,123))+.57*np.sin(TAU*208*t)
        heel=self.air(t,210,1310)*.44+self.air(t,2250,6100)*.117
        self.add(tm+.023,fade(t,.00067)*(heel+x*.75)*np.exp(-t*33),p,mass*.114)
        for offset in (.054,.077):
            self.chip(tm+offset,p+self.rng.uniform(-.16,.16),.043*mass)
        if sliding:
            t=clock(.34)
            shoes=(.18+self.air(t,26,71)**2)*.055
            sand=self.air(t,680,2670)+.43*self.air(t,3730,6600)
            self.add(tm-.06,shoes*sand*fade(t,.012)*np.exp(-t*9.4),p,mass*.89)

    def blade(self,tm,p,g=1,glance=False):
        # Ringing partials gradually speed up as the contact moves along a taper.
        dur=.214 if glance else .301
        t=clock(dur);u=t/dur
        envelope=np.sin(np.pi*u)**1.83
        phi=TAU*dur*((1830*u+530*u**2) if glance else (2090*u-594*u**2))
        grains=np.maximum(0.,.63+.4*self.air(t,49,211))
        x=.45*self.air(t,1910,6640)+.29*self.air(t,560,1600)
        x+=np.sin(phi+.41*np.sin(132*t))*.24 + np.sin(phi*1.861)*.12
        direction=1 if p>=0 else -1
        self.add(tm-(.022 if glance else .194),envelope*grains*x,p*.6+direction*(u-.48)*.76,g*.38)
        self.metal(tm,p,1.29 if glance else 1.71,g*(.115 if glance else .041),not glance)

    def strike(self,tm,p,heavy=False):
        # Broad cloth and steel armour transient over a damped thoracic impulse.
        self.passby(tm,p,.32 if heavy else .24,.24)
        t=clock(.88)
        low=slide(t,47 if heavy else 79,131,29)
        chest=(.85*np.sin(low)+.42*np.sin(low*1.94+.95)+.33*np.sin(low*2.7))*np.exp(-t*12)
        click=(.38*self.air(t,285,1450)+.19*self.air(t,2100,5030))*np.exp(-t*68)
        slap=.33*self.air(t,75,424)*np.exp(-t*19)
        self.add(tm,fade(t,.00075)*(click+slap+chest),p*.56,1.22 if heavy else .83)
        self.metal(tm+.005,p,.65,.154,True)
        self.metal(tm+.032,p,.88,.096,True)
        self.fabric(tm+.091,p,.18)
        self.tie(tm+.092,p,.147)

    def drop(self,tm,p,mass=1.):
        self.fabric(tm-.099,p,.23,.37)
        self.shake(tm,61,.68*mass,p*.44,.75)
        self.shake(tm+.043,118,.26*mass,p*.8,1.3)
        self.metal(tm+.008,p,.73,.184*mass,True)
        t=clock(.68)
        roll=.36*self.air(t,102,580)+.14*self.air(t,670,2130)
        self.add(tm,roll*(.75+.22*self.air(t,4,65))*fade(t,.005)*np.exp(-t*6),p+.22*t,mass)
        for i in range(2):
            delay=.123+i*.152
            self.metal(tm+delay,p-.14*(i+1),.83,.071*mass*(.53**i),True)
        self.tread(tm+.144,p,.42*mass,True)

    def play_scene(self,name,events):
        self.breeze()
        t=clock(self.dur)
        for tm,k,p in events:
            weight=(1.04 if name=='ram' or p<.0 else .88)
            if k=='step':
                self.tread(tm,p,weight*self.rng.uniform(.86,1.17))
                self.tie(tm+.069,p,.067)
            elif k=='rush':
                self.passby(tm,p,.68,.349,False)
                self.fabric(tm,p,.204,.42)
                self.shake(tm+.031,88,.17,p,.51)
                self.tie(tm-.079,p,.111)
            elif k=='dash':
                self.passby(tm,p,.43,.28,False)
                self.fabric(tm-.01,p,.164,.32)
                self.tread(tm+.083,p,.64,True)
            elif k in ('dodge','fake'):
                self.passby(tm,-p,.33 if k=='fake' else .35,.25,False)
                self.fabric(tm+.05,p,.19)
                if k=='fake':
                    self.blade(tm,-p,.52)
                    self.metal(tm+.078,p,1.44,.045,True)
                else:
                    self.tread(tm+.052,p,.44,True)
            elif k=='swing':
                self.passby(tm,p,.48,.48)
                self.metal(tm-.025,p,.9,.041,True)
            elif k=='slice':
                self.passby(tm,p,.28,.32,False)
                self.blade(tm,p,.964)
            elif k in ('parry','clatter') and name=='ram':
                self.metal(tm,p,.842,.201)
                self.wood(tm+.009,p,.17,False)
                self.metal(tm+.121,p-.21,1.43,.067,True)
            elif k=='parry':
                self.hit(tm,p,'clash')
                self.blade(tm,p,.935,True)
                for u in range(6):
                    self.chip(tm+self.rng.uniform(.021,.165),p+self.rng.uniform(-.36,.36),.068)
            elif k=='shield':
                self.hit(tm,p,'wood')
                self.metal(tm+.01,p,.93,.167)
                self.tie(tm+.089,p,.19)
            elif k=='ram':
                self.hit(tm,p,'wood')
                self.strike(tm+.006,p,True)
                self.shake(tm+.052,56,.41,p*.54,.9)
                self.passby(tm+.128,p,.32,.18,False)
            elif k=='body':
                self.strike(tm,p)
            elif k=='finish':
                if name=='feint':
                    self.blade(tm-.008,p,.99,True)
                    self.strike(tm,p,True)
                    self.metal(tm+.022,p,1.13,.213)
                    self.shake(tm+.021,49,.47,0,.39)
                    self.add(tm+.016,fade(clock(1.25),.017)*np.sin(slide(clock(1.25),38,54,19))*np.exp(-clock(1.25)*4.7),0,.39)
                else:
                    self.hit(tm,p,'smash')
                    self.strike(tm+.004,p,True)
            elif k=='fall':
                self.drop(tm,p,1.15 if name=='feint' else .91)
            elif k=='win':
                self.tie(tm,p,.087)
                self.metal(tm+.019,p,.971,.067)
            else:
                raise ValueError('Unknown event type: '+k)
        self.room(.87,.229)
        for when,k,_ in events:
            if decisive(name,k):
                self.bus*=1-.782*fade(t-when+.104,.041)*(1-fade(t-when+.009,.008))
        return self.bus

class Terrace(Score):
    def chime(self,tm,n,g,pan=0):
        t=clock(1.76)
        phi=TAU*pitch(n)*t
        z=np.zeros_like(t)
        for j,(r,a) in enumerate([(1,1),(1.0023,.42),(2.001,.43),(2.716,.28),(4.32,.18),(5.89,.085)]):
            z+=np.sin(phi*r+.41*j)*a*np.exp(-t*(3.+j*.49))
        z+=.36*self.air(t,998,3470)*np.exp(-t*94)
        self.add(tm,fade(t,.001)*z,pan,g)

    def mist(self,name):
        # Distant low drone with slow bow-pressure changes and free upper fifths.
        t=clock(self.dur)
        for sd in (-1,1):
            out=np.zeros_like(t)
            for n,g in [(38,.46),(45,.29),(50,.18),(57,.12)]:
                ph=TAU*pitch(n)*(1+sd*self.rng.uniform(.0007,.0021))*t
                ph+=.025*np.sin(TAU*t*4.38)+self.rng.uniform(0,TAU)
                a=(.81+.19*np.sin(3.2*t+.12*n))
                out+=g*a*(np.sin(ph)+.32*np.sin(2*ph)+.25*np.sin(3*ph))
            out+=.034*self.air(t,244,891)
            self.add(0,out*fade(t,.41)*fade(self.dur-t,.55),sd*.74,.122 if name=='walk' else .083)

    def drums(self,tm,energy,primary,slack):
        self.shake(tm,55 if primary else 82,.236*energy if primary else .135*energy,-.23 if primary else .23,.67)
        self.shake(tm+.014,141,.093*energy,.38,1.47)
        if not slack:self.shake(tm+.069,193,.063*energy,-.42,1.94)

    def play_scene(self,name,events):
        self.bank={}
        self.mist(name)
        t=clock(self.dur)
        walk=name=='walk'
        win=next((tm for tm,k,_ in reversed(events) if k=='win'),self.dur-.39)
        end=next((tm for tm,k,_ in reversed(events) if decisive(name,k)),max((tm for tm,k,_ in events if k in CONTACT),default=self.dur*.81))
        end=max(.28,end)
        root,melody=STYLE[name]
        cells=max(4,round(end*BPM[name]/30))
        step=end/cells
        for j in range(cells):
            tm=j*step
            q,pulse=divmod(j,8)
            rich=not walk and (end-tm)<2.3
            weight=.62+.38*(tm/end)**1.3
            if end-tm<(.17 if walk else .295):break
            bass=root[q%len(root)]
            if j%8==0:
                self.note(tm-.041,bass,.097,'horn',1.62)
                if name=='feint' or walk:
                    self.chime(tm+.015,melody[j//4%8]+(12 if walk else 0),.031,.57)
            if walk:
                if pulse%2==0:
                    self.note(tm,bass if pulse%4==0 else bass+7,.083,'pluck',1.21)
                if pulse in (0,3,6):
                    self.note(tm+.017,melody[j//2%8],.068,'pluck',1.13)
                if pulse%4==0:
                    self.shake(tm+.018,64,.119,-.12,.48)
                continue
            accent=pulse in (0,3,6) or (name=='ram' and pulse==4)
            if accent or (j%2==0 or rich):
                key=[0,12,7,0,12,7,0,7][pulse]
                self.note(tm,bass+key,weight*(.136 if accent else .086),'bow',.27)
                if accent:self.note(tm+.008,bass+key+12,.042,'bow',.29)
            if accent:
                self.drums(tm,weight,pulse==0,not rich)
            elif rich or pulse in (1,5,7):
                self.shake(tm,141,.059*weight,.28,2.14)
            if rich and (pulse%2 or end-tm<.87):
                self.shake(tm+step/2,152,.066*weight,-.49,1.81)
            if accent or name=='feint' and pulse in (4,7):
                self.note(tm+.018,melody[(j+q*3)%8],.08*weight,'pluck',.62)
        if not walk:
            for kick,k,p in events:
                if k=='fake':
                    # Pull percussion back just as the duellist changes direction.
                    self.bus*=1-.61*fade(t-kick+.031,.06)*fade(kick+.27-t,.134)
                    self.chime(kick+.032,81,.041,p*.58)
                if k=='rush':self.shake(kick-.024,54,.193,-p*.45,.72)
            rise=clock(.84);env=(rise/.84)**1.72*fade(.84-rise,.035)
            for sd in (-1,1):
                riser=.044*self.air(rise,130,566)+.022*self.air(rise,1080,5700)
                riser+=.086*np.sin(TAU*(43*rise+47*rise**2)*(1+sd*.01))
                self.add(end-.959,riser*env,sd*.81)
            self.bus*=1-.96*fade(t-end+.172,.082)
            self.drums(end+.013,1.15,True,True)
            for n,g in [(38,.153),(45,.111),(50,.074),(53,.061)]:
                self.note(end+.048,n,g,'horn',max(.52,min(2.27,self.dur-end)))
            self.chime(max(end+.049,min(win,self.dur-.39)),74 if name=='feint' else 62,.071,.24)
            if win-end>.78:
                self.note(end+.34,57,.043,'pluck',1.13)
                self.note(end+.63,65,.035,'pluck',.91)
                self.note(win-.114,50,.096,'horn',.96)
                self.shake(win-.024,64,.101,.08,.68)
        else:
            self.chime(win,69,.062,.41)
            self.note(end,38,.084,'horn',.85)
        self.room(1.5,.33)
        for when,k,_ in events:
            if k in CONTACT:
                self.bus*=1-.44*fade(t-when+.036,.034)*fade(when+.183-t,.146)
        return self.bus

def measure(bus):
    proc=subprocess.run(['ffmpeg','-nostats','-hide_banner','-f','f32le',
         '-ar',str(SR),'-ac','2','-i','pipe:0','-filter:a',
         'loudnorm=I=-17:TP=-3:print_format=json','-f','null','-'],
         input=bus.T.astype('<f4').tobytes(),stderr=subprocess.PIPE,check=True)
    data=json.loads(re.search(r'\{[^{}]*"input_i"[^{}]*\}',proc.stderr.decode()).group(0))
    return float(data['input_i']),float(data['input_tp'])

def render(name,source,dest,stems=False):
    data=json.loads((source/(name+'.json')).read_text(encoding='utf-8'))
    count=len(data['frames']) if isinstance(data['frames'],list) else int(data['frames'])
    dur=count/FPS
    cues=sorted((float(e['frame'])/FPS,e['kind'],float(e.get('pan',0))) for e in data['events'])
    assert all(0<=sec<dur for sec,_,_ in cues)
    i=NAMES.index(name)
    fx=Arena(dur,26211+i).play_scene(name,cues)
    music=Terrace(dur,5421+i).play_scene(name,cues)
    assert np.isfinite(fx).all() and np.isfinite(music).all()
    t=clock(dur)
    edge=fade(t,.011)*fade(dur-t,.226)
    # Match the layers before applying a common stereo look-ahead gain.
    for bus,db,k in [(fx,-19.2 if name=='walk' else -17.7,1.02),(music,-21.6 if name=='walk' else -22.3,1.37)]:
        bus[:]=np.tanh(k*clean(bus,28,17000))
        bus*=edge*(10**(db/20)/max(.014,np.mean(bus**2)**.5))
    raw=fx+music
    level,_=measure(raw)
    gain=10**((-17-level)/20)
    peak=np.maximum.reduce([abs(k).max(axis=0) for k in (fx,music,raw)])
    for _ in range(5):
        env=np.minimum(1.,.642/np.maximum(.001,maximum_filter1d(gain*peak,1441)))
        env=uniform_filter1d(env,701)*gain
        mixed=raw*env
        level,tp=measure(mixed)
        if abs(level+17)<.12:break
        gain*=10**((-17-level)/20)
    if tp>-3.2:env*=10**((-3.2-tp)/20)
    def pcm(bus):
        assert np.max(abs(bus*env))<1
        return np.rint((bus*env).T*32767).astype('<i2')
    wav=pcm(raw)
    level,tp=measure(wav.T.astype(float)/32768)
    assert tp< -2.5 and -17.6<=level<=-16.4
    assert wav.shape==(count*1600,2)
    dest.mkdir(parents=True,exist_ok=True)
    wavfile.write(dest/(name+'.wav'),SR,wav)
    if stems:
        wavfile.write(dest/(name+'-fx.wav'),SR,pcm(fx))
        wavfile.write(dest/(name+'-music.wav'),SR,pcm(music))
    print(name,count,'frames',len(wav),'samples',level,'LUFS',tp,'dBTP',len(cues),'events',flush=True)
    return dict(frames=count,samples_per_channel=len(wav),fps=FPS,hz=SR,lu_fs=level,peak_db_tp=tp,
                events=len(cues),event_frames=[(round(s*FPS,4),k) for s,k,p in cues])

if __name__=='__main__':
    cmd=argparse.ArgumentParser(description=__doc__)
    cmd.add_argument('names',nargs='*')
    cmd.add_argument('--stems',action='store_true',help='Also export separate music and FX')
    cmd.add_argument('--source',type=Path,default=DATA)
    cmd.add_argument('--dest',type=Path,default=ROOT)
    args=cmd.parse_args()
    rec={n:render(n,args.source,args.dest,args.stems) for n in args.names or NAMES}
    if len(rec)==len(NAMES):
        (args.dest/'sound-check.json').write_text(json.dumps(rec,indent=2),encoding='utf-8')
