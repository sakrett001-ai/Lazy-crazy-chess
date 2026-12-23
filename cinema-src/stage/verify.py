"""Check the pose matrices, floors, impact alignment and shot continuity."""
from director import *
import wave
def verify(name):
 k=name.removesuffix('2')
 n=acts[k][0]
 d=dict(np.load(WORK/(name+'.npz')))
 c=json.loads((WORK/(name+'.json')).read_text())
 assert len(c['frames'])==n and c['shots']==sorted(set(c['shots'])) and c['shots'][0]==0
 for obj,m in d.items():
  assert len(m)==n and np.isfinite(m).all()
  assert np.allclose(m[...,3,:],[0,0,0,1])
  assert np.max(abs(np.linalg.det(m[...,:3,:3])-1))<.0001
 audio=(WORK/'variations' if name!=k else WORK.parent.parent/'sfx')/(k+'.wav')
 with wave.open(str(audio)) as w:
  assert w.getnframes()==1600*n and w.getframerate()==48000
 if name!=k:
  tail=dict(np.load(WORK/(k+'.npz')))
  cut={'fort':40,'feint':86}[k]
  for obj in d:assert np.array_equal(d[obj][cut:],tail[obj][cut:])
  assert np.max(abs(d['Ivory'][:cut]-tail['Ivory'][:cut]))>.1
 else:
  copy,_,_=make(k)
  e=apply(k,copy);recoil(k,copy,e)
  assert all(np.allclose(d[o],copy[o],atol=1e-5) for o in d)
 low={o:float(min(minimum(o,m) for m in d[o])) for o in d if o in ['BP','BB','Guard','Dawn']}
 assert min(low.values())>-.0021
 hits=[e for e in c['events'] if 'impulse_Ns' in e]
 for e in hits:
  assert e['impulse_Ns']>0 and 0<e['peak_pitch_deg']<7
  assert e.get('deviation_mm',0)<=2.01
 return dict(frames=n,cameras=len(c['shots']),minimum_y_m=low,impulses=[dict(frame=e['frame'],kind=e['kind'],Ns=e['impulse_Ns']) for e in hits],ok=True)
if __name__=='__main__':
 r={name:verify(name)for name in ('walk','ram','fort','feint','fort2','feint2')}
 assert sum(len(r[k]['impulses']) for k in acts)==12
 (WORK/'stage-check.json').write_text(json.dumps(r,indent=2))
 print({n:[q['frames'],q['cameras'],q['ok']] for n,q in r.items()})
