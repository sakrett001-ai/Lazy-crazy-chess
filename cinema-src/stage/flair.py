"""Short exposure trails of the animated weapons, kinetic accents in camera space."""
import math
import numpy as np
import cv2
from scipy.interpolate import CubicSpline
from direct import pos,projection

def paint(image,i,d,cuts):
    h,w=image.shape[:2]; scale=w/1280
    cam=cuts['frames'][i]['camera']
    proj=projection(cam)
    def screen(p):
        return proj(p)*[w,h]
    def ip(p):return tuple(np.int32(np.round(p)))
    def polygon(a,b,r):
        ab=b-a
        t=np.array([-ab[1],ab[0]])*r/max(np.linalg.norm(ab),.1)
        return np.round([a,a*.34+b*.66+t,b,a*.34+b*.66-t]).astype('i')
    def add(p,c):
        cv2.fillConvexPoly(light,p,tuple(map(float,c)),lineType=cv2.LINE_AA)
    def line(a,b,c,t=1):
        cv2.line(light,ip(a),ip(b),tuple(map(float,c)),max(1,round(t*scale)),cv2.LINE_AA)
    light=np.zeros_like(image)
    live=False
    # Trace a world-space spot on both ends of the moving mallet through the
    # current view. No trails caused by moving the camera or switching shots.
    actions=[e for e in cuts['events'] if e['kind'] in ('shield','body','finish','parry','ram','fall','dodge')]
    if not actions: return image
    other='BP' if 'BP' in d else 'BB'
    beats=lambda kinds:[e['frame'] for e in actions if e['kind'] in kinds]
    for name,beats,colour in [('Dawn',beats(('dodge','parry'))+[f for f in beats(('finish',)) if f==165],(252,149,42)),(other,beats(('shield','body','parry'))+[f for f in beats(('finish',)) if f==209],(32,100,235)),('Guard',beats(('ram',)),(249,175,30))]:
        if not beats or i<4:continue
        df=min([i-b for b in beats],key=abs)
        if not -8<=df<=3:continue
        points=d[name][i-4:i+1]
        live=True
        tone=np.array(colour,float)
        offsets=[[.595,y,0] for y in [.02,.19,-.16]]
        if name==other:
            points=points[:,6]
            offsets=[[0,y,0] for y in [1.01 if other=='BB' else 1.423,.74,.52]]
        if name=='Guard':offsets=[[.26,y,0] for y in [.46,.18,-.30]]
        for n,ofs in enumerate(offsets):
            path=screen(pos(points,ofs))
            speed=np.linalg.norm(path[-1]-path[-2])/scale
            strength=min(1,max(0,(speed-12)/70))
            if strength<.01:continue
            u=np.linspace(1.15,3.86,18)
            p=CubicSpline(np.arange(5),path)(u)
            amount=(1. if n==0 else .86)*strength
            radius=(14 if n==0 else 3.5)*scale
            normal=np.gradient(p,axis=0)[:,::-1]*[1,-1]
            normal/=np.maximum(1,np.linalg.norm(normal,axis=1)[:,None])
            edge=normal*radius*np.linspace(.04,1,len(p))[:,None]
            for j in range(1,len(p)):
                L,R=p+edge,p-edge
                a=j/len(p)
                add(np.round([L[j-1],L[j],R[j],R[j-1]]).astype('i'),tone*a*amount*.48)
            for j in range(1,len(p)):
                line(p[j-1],p[j],(tone+55)*j/len(p)*amount*.78,1.8)
    # Fine radial lines confined to the periphery in the acceleration phase.
    strike=min(actions,key=lambda e:abs(e['frame']-i))
    age=i-strike['frame']
    if -3<=age<=1 and strike['kind']!='fall' and np.max(np.abs(proj(strike['point'])-.5))<.51:
        live=True
        rng=np.random.default_rng(strike['frame'])
        focus=screen(strike['point'])
        for j in range(49):
            angle=math.tau*rng.random()
            r=np.array([math.cos(angle),math.sin(angle)])
            length=min(((w if r[0]>0 else 0)-focus[0])/(r[0]+1e-8),((h if r[1]>0 else 0)-focus[1])/(r[1]+1e-8))
            a1=focus+length*r*1.045
            a2=focus+length*r*(rng.uniform(.58,.94)-.037*age)
            v=rng.uniform(.2,1.)*(.76 if age else 1.)
            add(polygon(a1,a2,scale*rng.uniform(.6,2.7)),np.array([46.,56.,77.])*v)
    # Inertial spray on the point of contact. Lower heat on follow-through.
    if 0<=age<11 and strike['kind']!='dodge':
        live=True
        p=screen(strike['point'])
        cool=strike['kind'] in ('parry','shield')
        floor=strike['kind']=='fall'
        size={'fall':.47,'wood':.86,'finish':1.23,'ram':1.18,'body':.79,'shield':.94,'clash':1.}.get(strike['kind'],1)
        warm=np.array((252,132,21) if cool else (19,116,248),float)
        core=np.array((255,239,153) if cool else (146,239,255),float)
        rng=np.random.default_rng(53+strike['frame'])
        if age<3:
            rad=scale*size*math.exp(-.55*age)
            # Grazing anime glints.
            for j in range(14):
                angle=math.tau*(j+rng.uniform(-.28,.28))/14
                v=np.array([math.cos(angle),math.sin(angle)])*rad*rng.uniform(46,168)
                if floor:v[1]=-abs(v[1])
                add(polygon(p,p+v,rad*4.9),warm*.86)
                add(polygon(p,p+v*.81,rad*2.35),core)
            ring=round((42+age*44)*size*scale)
            for a in [21,126,207,306]:
                cv2.ellipse(light,ip(p),(ring,round(.95*ring)),12,a,a+34,tuple(warm*.7),max(1,int(2*rad)),cv2.LINE_AA)
            cv2.circle(light,ip(p),max(1,round(23*rad)),(255,247,231),-1,cv2.LINE_AA)
        rng=np.random.default_rng(190+strike['frame'])
        for j in range(int(52*size)):
            angle=rng.uniform(0,math.tau)
            v=np.array([math.cos(angle),math.sin(angle)])*rng.uniform(13,65)*size*scale
            if floor:v[1]=-abs(v[1])
            life=rng.uniform(3,12)
            if age>=life:continue
            dt=age+.36
            q=p+v*dt*(1-dt*.033)+np.array([0,1.65*dt*dt*scale])
            start=q-(v*[1,1]+[0,3*dt*scale])*rng.uniform(.26,1.0)*(1-age/life)
            brightness=(1-age/life)**.7
            ink=warm*(.68+.34*rng.random()) if j%3 else core
            add(polygon(start,q,scale*rng.uniform(.75,2.35)),ink*brightness)
            if j%5==0:line(start,q,core*brightness,.98)
    if not live:return image
    bloom=cv2.resize(light,(w//4,h//4),interpolation=cv2.INTER_AREA)
    bloom=cv2.GaussianBlur(bloom,(0,0),2.6*scale)
    blended=cv2.addWeighted(image,1.,cv2.resize(bloom,(w,h)),1.55,0)
    return cv2.add(blended,light)
