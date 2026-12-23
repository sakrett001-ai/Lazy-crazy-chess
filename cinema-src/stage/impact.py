"""Independent Physika impact passes for the 30 fps duels.
The animation drives one isolated collision per contact. Report target momentum
transfer in world coordinates. Contact timings and effective masses are inputs,
not inferred anatomy, fighter balance or injury estimates.
"""
from pathlib import Path
import json
from tempfile import TemporaryDirectory
import numpy as np
import physika as pk
import touch

OUT=Path(__file__).resolve().parent/'work'
RATE=2000
MAT=pk.Material(friction=.61,restitution=.15,linear_damping=0.,angular_damping=0.)

def unit(x):
    n=np.linalg.norm(x)
    if n<1e-8:raise ValueError("unresolved incoming direction")
    return x/n

def proxy(k,d,e):
    key='BP' if k=='ram' else 'BB'
    f=e['frame']; kind=e['kind']; p=np.asarray(e['point'],float)
    # Reflected masses (kg) include part of the striking and bracing limbs.
    if kind=='ram':
        a,b=d['Guard'],d[key][:,1]
        ma,mb,sa,sb=35.,26. if key=='BP' else 38.,'Guard',key
    elif kind=='shield':
        a,b=d[key][:,6],d['Guard']
        ma,mb,sa,sb=2.7 if key=='BP' else 3.2,10.,key+'_weapon','Guard'
    elif kind=='finish' and k=='fort':
        a,b=d['Dawn'],d['BB'][:,1]
        ma,mb,sa,sb=5.,38.,'Dawn','BB'
    elif kind in ('body','finish'):
        a,b=d[key][:,6],d['Ivory'][:,2]
        ma,mb,sa,sb=3.2,40.,'BB_weapon','Ivory'
    else:raise ValueError(kind)
    def point_before(m):
        # Follow the same contact location in both frames on each body.
        return touch.xy(m[f-1],touch.xy(np.linalg.inv(m[f]),p))
    v=(point_before(b)-point_before(a))*30
    if kind in ('shield','ram'):
        g=d['Guard'][f]
        x=touch.xy(np.linalg.inv(g),p)[0]
        n=unit(g[:3,:3] @ np.array([.068*x/.28**2,0.,1.]))
        if kind=='shield':n=-n
    else:
        # Spherical tissue/armour proxy centred on the incident ray.
        n=unit(v)
    assert v@n>0.,(k,f,v,n)
    x=unit(np.cross(n,np.eye(3)[np.argmin(abs(n))]))
    frame=np.column_stack((x,np.cross(n,x),n))
    return frame,v,dict(frame=f,kind=kind,point=p.tolist(),normal=n.tolist(),velocity=v.tolist(),
        closing_speed=float(n@v),striker=sa,target=sb,mass_kg=[ma,mb],deviation_mm=e.get('deviation_mm'))

def measure(F,v,ma,mb,sub,out):
    # Two rigid spheres centred either side of the tangent plane. Translation
    # is fitted on the post-impact interval; velocities are not from keyframes.
    s=pk.Scene(fps=RATE,gravity=(0.,0.,0.),iterations=24,substeps=sub)
    vel=F.T@v
    s.sphere("A",.075,position=np.array([0.,0.,-.075])-vel*.002,
             velocity=vel,mass=ma,material=MAT)
    s.sphere("B",.18,position=(0.,0.,.18),mass=mb,material=MAT)
    with TemporaryDirectory(dir=out) as tmp:
        take=s.bake(Path(tmp)/'pass.vsim',frames=25,threads=1)
        assert take.inspect()['report']['ok']
        rows=[]
        for i,born,poses,chips in take.frames():
            if i==0:ids={u[0]:j for j,u in born.items()}
            rows.append([i/RATE,*poses[ids['A']][0],*poses[ids['B']][0]])
    y=np.array(rows)
    assert y.shape==(25,7) and np.isfinite(y).all()
    t=y[-17:,0];t=t-t.mean()
    va,vb=((t@y[-17:,1:])/(t@t)).reshape(2,3)
    J=mb*(F@vb)
    residual=float(np.linalg.norm(J-ma*(v-F@va)))
    sep=np.linalg.norm(y[:,1:4]-y[:,4:7],axis=1)-.255
    assert J@F[:,2]>0. and residual<.015
    return J,residual,float(sep.min()*1000),y

def test(k,d,events):
    out=OUT/'hits'
    out.mkdir(exist_ok=True,parents=True)
    result={}
    for e in events:
        if e['kind'] not in ('ram','shield','body','finish'):continue
        F,v,r=proxy(k,d,e)
        J,err,sep,y=measure(F,v,*r['mass_kg'],4,out)
        fine,_,_,_=measure(F,v,*r['mass_kg'],8,out)
        impulse=float(np.linalg.norm(J))
        r.update(impulse=impulse,J=J.tolist(),momentum_residual_Ns=err,
            min_signed_gap_mm=sep,fine_step_change_percent=float(100*np.linalg.norm(J-fine)/impulse),
            local_axes_world=F.T.tolist())
        result[str(e['frame'])]=r
        np.savetxt(out/f"{k}-{e['frame']}.csv",y,delimiter=',',fmt='%.10g',
            header='time_s,attacker_x,attacker_y,attacker_z,receiver_x,receiver_y,receiver_z',comments='')
    return result

def main():
    results={}
    for k in ('ram','fort','feint'):
        d,_,_=touch.make(k)
        results[k]=test(k,d,touch.apply(k,d))
        for f,m in results[k].items():
            print(k,f,m['kind'],np.round(m['impulse'],3),np.round(m['J'],2),round(m['fine_step_change_percent'],3),round(m['min_signed_gap_mm'],3),flush=True)
    (OUT/'duel_impulses.json').write_text(json.dumps(results,indent=2,allow_nan=False))

if __name__=='__main__':main()
