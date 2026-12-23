from solve import *
from scipy.spatial import ConvexHull
from scipy.spatial.transform import Slerp
from scipy.ndimage import gaussian_filter1d
def blend(R,S,a):
 return Rot.from_rotvec(a*Rot.from_matrix(S@R.T).as_rotvec()).as_matrix()@R
def shift(M,delta):M[..., :3,3]+=delta
@lru_cache(None)
def samples(key,boneid):
 v=kit(key)['v']
 p=v[v[:,9]==boneid,:3].astype(float)
 return p[ConvexHull(p).vertices]
def limb(T,bind0,target,idx,ref):
 a=T[idx,:3,3].copy();q=xy(T[idx+1])
 knot,wrist=ik(a,target,q-a+ref*.19,norm(bind0[idx+1]),norm(bind0[idx+2]))
 for j,o,u in [(idx,a,knot),(idx+1,knot,wrist)]:
  r=T[j,:3,:3];T[j]=frame(align(r@-Y,u-o)@r,o)
 shift(T[idx+2:idx+4],wrist-xy(T[idx+2]))
def normal_face(x):return .026-.034*(x/.28)**2
def contact(d,i,key,ev):
 T=d['Guard'][i];D=d['Dawn'][i]
 if ev=='shield':
  x,y={39:(.06,.11),31:(.055,-.06),42:(-.09,.02),110:(.05,-.15),170:(-.105,.155),63:(.058,-.27),77:(.11,.17)}[i]
  return xy(T,[x,y,normal_face(x)+.002])
 if ev=='parry':return xy(D,[.545,-.157,.005])
 if ev=='ram':return xy(T,[.0,-.135,.032])
 if ev=='body' or (ev=='finish' and i==209):
  return xy(d['Ivory'][i,2],bone[2]+[-.08,.05 if ev=='body' else .128,.187])
 if ev=='finish':return xy(D,[.643,-.006,-.06])
 if ev=='fall':
  p=xy(d[key][i,0]) if len(d['Ivory'])!=279 else xy(d['Ivory'][i,0],bone[0]);p[1]=.026;return p
 return xy(d[key][i,6],[0,.69,0])
def apply(k,d):
 import rookfix,landing,gauntlet
 if k=='walk':
  rookfix.fix(k,d)
  return events(k)
 key='BP' if k=='ram' else 'BB'
 M=d[key];n=len(M);Bq=np.load(WORK/'geometry'/(key+'.bones.npy'))
 chart=events(k)
 # Clip the hanging sash to its travel envelope by swinging it clear of the floor.
 if key=='BB':
  for i,a in enumerate(M):
   points=samples(key,12)
   if (points@a[12,1,:3]+a[12,1,3]).min()<.012:
    trials=[a[12,:3,:3]@Rx(theta) for theta in range(-100,101,2)]
    pick=min(trials,key=lambda q:np.linalg.norm(q-a[12,:3,:3])+max(0.,.013-(points@q[1]+a[12,1,3]).min())*90)
    a[12,:3,:3]=pick
 # Geometric matching of the thrust, blade bind and body hits.
 for e in chart:
  f=e['frame'];tp=e['kind']
  if tp not in ['shield','body','finish','parry'] or (tp=='finish' and k=='fort') or (tp=='parry' and k=='ram'):continue
  dist=1.423 if key=='BP' else .74 if tp=='parry' else 1.011
  before=9 if tp=='shield' else 7
  tail=7 if tp=='shield' else (6 if tp=='parry' else 11 if tp=='finish' else 8)
  p=contact(d,f,key,tp)
  for j in range(f-before+1,f+tail):
   a=M[j];t=pulse(j,f-before,f,f+tail)
   dest=p.copy()
   if tp=='shield':
    hot=xy(d['Guard'][j],xy(np.linalg.inv(d['Guard'][f]),p))
    dest=hot+d['Guard'][j,:3,2]*.055*abs(j-f)
   if tp in ('finish','body'):
    dest=xy(d['Ivory'][j,2],xy(np.linalg.inv(d['Ivory'][f,2]),p))
    dest+=unit(xy(a[3])-dest)*min(.46,.042*abs(j-f))
   if tp=='parry':
    dest=xy(d['Dawn'][j],xy(np.linalg.inv(d['Dawn'][f]),p))
   # Intersect reach spheres when a straight thrust would overextend the elbow.
   sh0=xy(a[3]);grip=xy(a[6]);v=dest-sh0
   handoff=xy(a[6])-xy(a[5])
   tip=dest-handoff
   direct=unit(tip-sh0);lng=norm(tip-sh0)
   reach=norm(Bq[4])+norm(Bq[5])-.002
   need=tip-dist*unit(dest-grip)
   if norm(need-sh0)>reach:
    r=np.clip((lng*lng+reach**2-dist**2)/(2*lng),-reach,reach)
    pole=need-sh0
    need=sh0+direct*r+unit(pole-direct*(pole@direct))*np.sqrt(max(0.,reach**2-r*r))
   limb(a,Bq,lerp(xy(a[5]),need,t),3,A([0,-1,-1]))
   r=a[6,:3,:3];a[6,:3,:3]=blend(r,align(r@Y,dest-xy(a[6]))@r,t)
  e['deviation_mm']=round(1000*norm(xy(M[f,6],[0,dist,0])-p),2)
 # Physical plate clearances. Centre of the opposing breastplate just meets
 # the leading edge of the shield on the compression frame.
 for e in chart:
  f=e['frame'];tp=e['kind']
  if tp!='ram':continue
  T=d['Guard'][f]
  pts=samples(key,1)
  TT=np.linalg.inv(T)@M[f,1]
  c=pts@TT[:3,:3].T+TT[:3,3]
  idx=np.argmin(np.maximum.reduce([abs(c[:,0])-.28,abs(c[:,1])-.71,c[:,2]-normal_face(c[:,0])]))
  dist=c[idx,2]-normal_face(c[idx,0])
  for j in range(f-5,f+6):
   w=pulse(j,f-6,f,f+6);shift(M[j],T[:3,2]*(.002-dist)*w)
  e['point']=xy(M[f,1],pts[idx]).tolist()
  e['deviation_mm']=2.
 # Hammer follow-through must be above the floor as it swings out of guard.
 pp=kit('Dawn')['v'][:,:3];a=d['Dawn']
 signed=(a[:,1,:3]@pp.T+a[:,1,3,None]).min(1)
 lift=np.maximum(0.,.025-signed)
 for j,s in enumerate(lift):
  if s<=0:continue
  for z in ('Dawn','glove'):shift(d[z][j],Y*s)
  T=d['Ivory'][j];el=xy(T[15],bone[15]);f=xy(T[16],bone[16]);R=T[15,:3,:3]
  T[15]=bind(align(f-el,f+s*Y-el)@R,bone[15],el);shift(T[16],Y*s)
 # Support the fallen fighter's armour, hilt and shield on the board.
 for i,a in enumerate(M):
  for j,idx in [(6,3),(10,7)]:
   if key=='BB' and j==10:continue
   pts=samples(key,j)
   low=(pts@a[j,1,:3]+a[j,1,3]).min()
   if low<.006:
    R=a[j,:3,:3]
    up=a[j,1,3]
    trials=[rot(R[:,0],np.deg2rad(x))@R for x in np.arange(-96,97,3)]
    pick=min(trials,key=lambda q:np.linalg.norm(q-R)+max(0.,.01-(pts@q[1]+up).min())*80)
    a[j,:3,:3]=pick
    push=max(0.,.006-(pts@a[j,1,:3]+a[j,1,3]).min())
    if push>0:limb(a,Bq,xy(a[idx+2])+push*Y,idx,A([0,-1,-1]))
  p=minimum(key,a)
  if p<-.002:shift(a,Y*(.002-p))
 for e in chart:
  f=e['frame'];typ=e['kind']
  if typ=='ram':continue
  if k=='ram' and f==92:
   e['kind']='clatter';e['point']=xy(M[f,6],[0,.8,0]).tolist()
  else:e['point']=contact(d,f,key,typ).tolist()
 rookfix.fix(k,d)
 landing.fix(k,d)
 gauntlet.fix(k,d)
 for j,a in enumerate(M):
  clearance=minimum(key,a)
  if clearance<-.001:shift(a,Y*(.001-clearance))
 for e in chart:
  if e['kind'] in ['fall','finish','body','parry','shield']:
   e['point']=contact(d,e['frame'],key,e['kind']).tolist()
  elif e['kind']=='clatter':
   e['point']=xy(M[e['frame'],6],[0,.8,0]).tolist()
 return chart
if __name__=='__main__':
 for k in acts:
  d,_,_=make(k);e=apply(k,d)
  np.savez(WORK/(k+'-temp.npz'),**d)
  print(k,[(j['frame'],j['kind'],j.get('deviation_mm'))for j in e if 'deviation_mm'in j])
  if k!='walk':
   key='BP' if k=='ram' else 'BB'
   print('B floor',min(minimum(key,m) for m in d[key]))
