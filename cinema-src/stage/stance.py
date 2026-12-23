"""Validate rendered fighting rigs after the secondary poses have settled."""
import numpy as np,json
from chart import WORK
from rookverify import audit
results={}
for name in ['walk','ram','fort','feint','fort2','feint2']:
 d=dict(np.load(WORK/(name+'.npz')))
 c=json.loads((WORK/(name+'.json')).read_text())
 r=results[name]={'rook':audit(name,d,c)}
 if name=='walk':continue
 k='BP' if name=='ram' else 'BB'
 a=d[k];w=np.load(WORK/'geometry'/(k+'.npz'))['v']
 for j in ([5,9] if k=='BP' else [5]):
  hand,tool=a[:,j],a[:,j+1]
  offset=np.linalg.norm(hand[:,:3,3]-tool[:,:3,3],axis=-1)
  axis=np.linalg.norm(hand[:,:3,1]-tool[:,:3,1],axis=-1)
  assert offset.max()<1.e-5 and axis.max()<1.e-4
  r['hand_'+str(j)]={'grip_centres_mm':float(offset.max()*1000),'axis_error':float(axis.max())}
 if name.startswith('fort') or name=='ram':
  floor={}
  for j in [1,2,6,15,18]+([10] if k=='BP' else []):
   points=w[w[:,9]==j,:3]
   low=(points@a[-1,j,1,:3]+a[-1,j,1,3]).min()
   floor[str(j)]=round(float(low*1000),2)
  r['rest_clearance_mm']=floor
  assert min(floor.values())> -2.1
  assert max(floor[str(j)] for j in [2,15,18])<=8
print(json.dumps(results,indent=2))
