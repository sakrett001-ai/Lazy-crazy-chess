"""Original procedural instrument library from Rooks Shieldwork."""
from functools import lru_cache
from scipy.signal import butter, sosfilt, fftconvolve
import numpy as np

SR = 48000
TAU = 2*np.pi

@lru_cache(maxsize=60)
def clock(s):
    return np.arange(round(s*SR))/SR

@lru_cache(maxsize=120)
def filt(lo,hi):
    return butter(2,[lo,hi],btype='bandpass',fs=SR,output='sos')

def clean(x,lo,hi):
    return sosfilt(filt(lo,hi),x)

def fade(t,seconds=.001):
    a = np.clip(t/seconds,0,1)
    return a*a*(3-2*a)

def pitch(note):
    return 440*2**((note-69)/12)

def slide(t,base,extra,rate):
    return TAU*(base*t+extra/rate*(1-np.exp(-rate*t)))

def cast(bus,tm,x,pan=0,gain=1):
    """Constant-power panner and frame-accurate, boundary-safe mix."""
    offset = round(tm*SR)
    a,b = max(-offset,0),min(x.size,bus.shape[1]-offset)
    if b <= a: return
    p = np.clip(pan,-.98,.98) if np.isscalar(pan) else np.clip(pan[a:b],-.98,.98)
    y = x[a:b]*gain
    # Avoid cutting any residual resonance at the end of a voice.
    if b==len(x):
        count=min(y.size,345)
        y[-count:]*=fade(np.arange(count)[::-1],count)
    bus[0,a+offset:b+offset] += y*np.sqrt(1-p)
    bus[1,a+offset:b+offset] += y*np.sqrt(1+p)

class Synth:
    def __init__(self, duration, seed):
        self.dur = duration
        self.bus = np.zeros((2,round(SR*duration)))
        self.rng = np.random.default_rng(seed)
    def air(self,t,lo,hi):
        y = clean(self.rng.standard_normal(t.size),lo,hi)
        return y/max(np.std(y),1e-6)
    def add(self,at,x,p=0,g=1):
        cast(self.bus,at,x,p,g)
    def shake(self,at,f,amp,p=0,snap=1):
        # Tension transient followed by independent skin/rim/body decay.
        t=clock(.85)
        phi=slide(t,f,.32*f+24,40.)
        skin=(np.sin(phi)+.53*np.sin(phi*1.482+.46)+.23*np.sin(1.98*phi+.7))
        stick=self.air(t,250,1700)*.23+self.air(t,2700,6500)*.085
        body=skin*np.exp(-(5+f/25)*t)+stick*snap*np.exp(-t*72)
        self.add(at,fade(t,.0008)*body,p,amp)
    def room(self,decay,level):
        # Separate wide early reflections from a short, dark, diffuse return.
        out=np.zeros_like(self.bus)
        t=clock(decay)
        for i in range(2):
            taps=np.zeros_like(t)
            for j,d in enumerate([.013,.021,.031,.042,.066,.08,.11]):
                taps[int((d+self.rng.random()*.007)*SR)]=(-1)**(j+i)*.4*.86**j
            diffuse=self.air(t,170,4900)*np.exp(-7*t/decay)*fade(t-.012,.09)
            taps+=diffuse*.77/np.linalg.norm(diffuse)
            send=.63*self.bus[i]+.37*self.bus[1-i]
            out[i]=fftconvolve(send,taps)[:send.size]
        self.bus+=out*level

class Foley(Synth):
    def metal(self,tm,p,scale=1,amp=1,short=False):
        # Freely ringing steel modes. Two displaced copies give beating.
        t=clock(.27 if short else 1.48)
        sh=self.rng.uniform(.975,1.025)
        x=np.zeros_like(t)
        for n,(fr,a,r) in enumerate([(294,.42,4.4),(468,.68,6.8),(777,.39,4.5),
                   (1129,.50,3.6),(1663,.38,5.7),(2245,.41,8.4),
                   (3043,.32,8.8),(3852,.22,13),(5210,.18,16),(7240,.10,26)]):
            f=fr*sh*scale
            if f>14600:continue
            start=self.rng.random()*TAU
            phi=slide(t,f,f*.024,68)+start
            x+=a*np.exp(-t*(r+(22 if short else 0)))*np.sin(phi)
            if not short and 2<=n<=7:
                self.add(tm+.003,fade(t,.003)*np.sin(phi*1.003)*np.exp(-t*r),-.42*p-.16,.45*amp*a)
        self.add(tm,x*fade(t,.00045),p,amp)
    def chip(self,tm,p,amp):
        t=clock(.105)
        f=self.rng.uniform(540,2230)
        x=np.sin(TAU*t*f)+.37*np.sin(TAU*t*f*2.65)
        x+=self.air(t,1450,7950)*.65
        self.add(tm,x*np.exp(-t*self.rng.uniform(51,117))*fade(t,.00035),p,amp)
    def wood(self,tm,p,amp,burst=True):
        t=clock(.31)
        # Split cracks arrive a few ms apart, followed by fragments on the board.
        for j,offset in enumerate((.0001,.006,.013,.021,.037,.050,.069,.113)):
            freq=self.rng.uniform(180,485)
            impact=np.sin(TAU*freq*t)*np.exp(-t*27)+.51*np.sin(TAU*freq*1.77*t)*np.exp(-t*48)
            crack=self.air(t,440,7100)*np.exp(-t*129)
            self.add(tm+offset,fade(t,.00027)*(.51*crack+impact),p+self.rng.uniform(-.12,.12),amp*.9**j)
        if not burst:return
        for j in range(39):
            d=.012+self.rng.random()**1.35*.76
            side=np.clip(p*.59+self.rng.uniform(-1,1)*np.sqrt(d),-.86,.86)
            gain=amp*self.rng.uniform(.075,.30)*(.42+np.exp(-d*4))
            self.chip(tm+d,side,gain)
            if d>.22 and j%2:
                self.chip(tm+d+.048,side,gain*.4)
    def step(self,tm,p,g=1):
        t=clock(.27)
        bump=slide(t,self.rng.uniform(68,88),114,61)
        leather=self.air(t,190,1220)*.53+self.air(t,2400,7200)*.18
        self.add(tm,fade(t,.001)*(np.sin(bump)+leather)*np.exp(-t*25),p,g*.22)
        self.add(tm-.09,self.air(t,490,2400)*fade(t,.045)*np.exp(-t*20),p,.078*g)
        self.metal(tm+.024,p,1.61,.032*g,True)
    def passby(self,tm,p,size,g,attack=True):
        # Motion accelerates toward the weapon, then Doppler pitch falls.
        t=clock(size)
        u=t/size
        env=np.sin(np.pi*u)**2
        sweep=np.exp(-((u-.61)/.148)**2)
        wind=(.52*self.air(t,68,345)+.19*self.air(t,310,1300))*env
        wind+=(.15*self.air(t,1400,4700)+.035*self.air(t,4900,8900))*sweep
        f=254 if attack else 338
        tone=(np.sin(TAU*f*size*(1.49*u-.43*u*u))*.24+
              np.sin(TAU*f*2.22*size*(1.47*u-.41*u*u))*.065)*sweep
        pan=(.19*p+np.tanh((u-.53)*4.4)*(.64 if p>=0 else -.64))
        self.add(tm-size*(.85 if attack else .56),wind+tone,pan,g)
    def hit(self,tm,p,k):
        big=k=='smash'
        wood=k=='wood'
        metal=k in ('metal','clash')
        ground=k=='ground'
        g={'wood':.96,'metal':.9,'clash':1.,'smash':1.22,'ground':.83}[k]
        if not ground:self.passby(tm,p,.46 if big else .28,.32 if big else .24)
        # Body wave and short hard transient are separate from material voices.
        t=clock(1.58)
        phi=slide(t,41 if big else 54 if not metal else 63,145 if big else 122,48)
        bass=(np.sin(phi)+.35*np.sin(phi*2.04+.28)+.18*np.sin(phi*3+.66))
        self.add(tm+.003,bass*np.exp(-t*(4.9 if big else 10))*fade(t,.003),p*.21,.64*g)
        t=clock(.66)
        x=self.air(t,75,355)*np.exp(-t*(9 if big else 18))*.43
        x+=self.air(t,430,3200)*np.exp(-t*45)*.41
        x+=self.air(t,3500,10500)*np.exp(-t*113)*.24
        self.add(tm,x*fade(t,.00043),p,g)
        if wood or big:
            self.wood(tm,p,.27 if wood else .32,False)
            # Double clack of the brace and brief tension on the leather.
            self.metal(tm+.032,p,1.52,.068,True)
            t=clock(.23)
            self.add(tm+.043,(.24*self.air(t,410,1300)+.04*np.sin(6.28*(335*t-170*t*t)))*fade(t,.012)*np.exp(-19*t),p,.48)
        elif ground:
            self.wood(tm,p,.18,False)
            self.metal(tm+.013,p,.86,.135,True)
            # The shield touches an edge again eight frames later, then lands
            # flat fifteen frames after first contact (MuJoCo impulses 3, 11 Ns).
            self.wood(tm+8/30,p+.04,.053,False)
            self.metal(tm+8/30+.005,p+.04,1.59,.026,True)
            self.wood(tm+15/30,p-.05,.114,False)
            self.metal(tm+15/30+.003,p-.05,1.09,.067,True)
            self.shake(tm+15/30+.002,82,.182,p-.09,.58)
        if metal or big:
            self.metal(tm,p, .72 if big else 1.03 if k=='clash' else .89,.33 if k=='clash' else .24)
            self.metal(tm+.038,-p, 1.35,.095,True)
        if big:
            for delay,side in [(0.045,.82),(.061,-.85)]:
                rumble=.27*self.air(t,51,238)+.05*self.air(t,1400,5400)
                self.add(tm+delay,fade(t,.024)*np.exp(-t*4.6)*rumble,side)
            self.add(tm+.083,np.exp(-t*2.6)*fade(t,.075)*np.sin(slide(t,32,34,9)),0,.32)
class Score(Synth):
    """Short rising motif in D with taiko, plucked strings and brass."""
    def strings(self,note,duration,style):
        key=(note,duration,style)
        if key in self.bank:return self.bank[key]
        t=clock(duration)
        pluck=style=='pluck'
        pad=style=='horn'
        f=pitch(note)
        env=fade(t,.002 if pluck else .049 if pad else .026)
        env*=fade(duration-t,min(duration*.43,.405 if pad else .089))
        env*=np.exp(-t*(5.6 if pluck else .9 if pad else 6.7))
        out=[]
        for side in (-1,1):
            z=np.zeros_like(t)
            for detune in (.0011,.0051):
                phi=slide(t,f*(1+side*detune),f*(.011 if pluck else -.039),41)
                phi+=.0055*f/5.6*np.sin(TAU*5.6*t+self.rng.uniform(0,6.28))*fade(t,.125)
                phi+=self.rng.uniform(0,6.28)
                for j in range(1,min(26,int(7900/f))):
                    freq=j*f
                    if pluck:
                        mag=np.sin(j*2.45)*j**-.7
                        wave=np.sin(j*phi*np.sqrt(1+j*j*1e-5))*np.exp(-t*j*1.4)
                    else:
                        formant=np.exp(-((freq-(570 if pad else 1120))/(500 if pad else 870))**2)
                        mag=(.55+formant)*j**(-.8 if pad else -.94)
                        bow=self.rng.uniform(-.89,.89) if not pad else self.rng.uniform(-.31,.31)
                        wobble=.22*np.sin(TAU*(2.28+j*.12)*t+bow*3.4)
                        wave=np.sin(j*phi+bow+wobble)*np.exp(-freq/(1480 if pad else 2650))
                    z+=mag*wave
            if pluck:z+=.28*self.air(t,810,3670)*np.exp(-t*90)
            if style=='bow':
                z+=.056*self.air(t,1100,3950)*np.exp(-t*24)
            z*=env
            z/=max(np.quantile(abs(z),.94),.25)
            out.append(z)
        self.bank[key]=out
        return out
    def note(self,tm,n,g,style='bow',length=.30):
        for x,p in zip(self.strings(n,length,style),[-.68,.68]):
            self.add(tm,x,p,g*.71)
