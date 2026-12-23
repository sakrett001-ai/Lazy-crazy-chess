"""Segmented leather gloves. +Y follows the grip and +Z points out of the cuff.
Each finger curves around the real hilt. Left hand can open for balance."""
import numpy as np
from scipy.ndimage import gaussian_filter1d
from scipy.spatial.transform import Rotation
A=np.array; X,Y,Z=np.eye(3)
def unit(a):
 return a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1e-10)
def basis(z,x=X):
 z=unit(z); y=unit(np.cross(z,x))
 if y@y<.1:y=unit(np.cross(z,Y))
 return np.stack([np.cross(y,z),y,z],1)
def squared(a,f):
 return np.sign(a)*abs(a)**f
def grid(points,cap=True):
 # Outward normals and seam-independent hard edges on the two caps.
 rows,m,_=points.shape
 j=np.arange((rows-1)*m).reshape(-1,m)
 r=np.roll(j,-1,1)
 idx=np.stack((j,r,j+m,r,r+m,j+m),axis=-1).reshape(-1,3)
 tang=np.roll(points,-1,1)-np.roll(points,1,1)
 n=unit(np.cross(tang,np.gradient(points,axis=0))).reshape(-1,3)
 p=points.reshape(-1,3)
 if cap:
  for u,sign in [(0,-1),(-1,1)]:
   q=points[u];o=len(p);dt=unit(np.cross(q[m//4]-q[0],q[m//2]-q[0]))*sign
   t=np.array([[o,o+k,o+k+1]for k in range(1,m-1)])
   n=np.vstack((n,np.tile(dt,(m,1))))
   p=np.vstack((p,q));idx=np.vstack((idx,t[:,::sign]))
 return p,n,idx
class Mesh:
 def __init__(self,b):
  self.b=b;self.v=[];self.i=[];self.offset=0
 def emit(self,p,n,i,c):
  v=np.zeros((len(p),19))
  v[:,:3]=p*.001;v[:,3:6]=n;v[:,6:9]=c;v[:,9]=self.b;v[:,13]=1;v[:,17:19]=-1
  self.v.append(v);self.i.append(i+self.offset);self.offset+=len(v)
 def form(self,c,points,radii,N=10,sq=.68,ref=X):
  p=A(points,float)
  dr=np.gradient(p,axis=0)
  u=np.array([basis(d,ref) for d in dr])
  R=np.broadcast_to(A(radii), (len(p),2))
  a=np.arange(N)*np.pi*2/N
  strip=p[:,None,:]+squared(np.cos(a),sq)[None,:,None]*u[:,None,:,0]*R[:,None,0,None]+squared(np.sin(a),sq)[None,:,None]*u[:,None,:,1]*R[:,None,1,None]
  self.emit(*grid(strip),c)
 def strap(self,c,z1,z2,r1,r2,taper=1.8):
  r=A([r1,r2],float);t=min(taper,(z2-z1)*.24)
  self.form(c,[[0,-d,0]for d in (z1,z1+t,z2-t,z2)],np.repeat(r,2,axis=0)-A([t,0,0,t])[:,None],N=12,sq=.9)
 def segment(self,c,p,q,radii,ref=Y):
  p=A(p);q=A(q);a,d=radii
  self.form(c,[p,p*.89+q*.11,p*.20+q*.80,q],[(a*.79,d*.74),(a,d),(a*.94,d*.94),(a*.66,d*.69)],8,.7,ref)
def enhance(key,v,i):
 if key not in ('BB','BP'):return v,i
 # Remove all stock wrist proxies. Keep both pieces of equipment.
 ids=~np.isin(v[:,9],[5,9]);ix=np.cumsum(ids)-1
 i=ix[i[ids[i].all(axis=1)]];v=v[ids]
 m=Mesh(4);bb=key=='BB'
 edge=[.70,.35,.107] if bb else [.39,.267,.151]
 trim=[.32,.202,.102] if bb else [.186,.121,.091]
 steel=[.152,.172,.22] if bb else [.175,.14,.133]
 light=[.36,.37,.395] if bb else [.326,.269,.24]
 leather=[.063,.029,.024] if bb else [.068,.035,.027]
 dark=[.016,.011,.017]
 for j in [5,9]:
  m.b=j-1
  dr=0 if bb else 5
  # Flared articulated leather cuff over the existing vambrace.
  m.strap(dark,227,307,[43+dr,43+dr],[26,28])
  m.strap(steel,231,264,[46+dr,46+dr],[39+dr,40+dr])
  m.strap(trim,229,237,[47+dr,47+dr],[47+dr,47+dr])
  m.strap(edge,232,235,[48+dr,48+dr],[48+dr,48+dr],.5)
  m.strap(leather,264,276,[39+dr,41+dr],[37+dr,38+dr])
  m.strap(edge,272,276,[39+dr,40+dr],[39+dr,40+dr],.9)
  m.strap(steel,279,295,[37+dr,38+dr],[30,31])
  m.strap(leather,297,311,[30,31],[28,28])
  m.b=j; side=-1 if j==5 else 1
  free=bb and j==9
  # Palm wedge, convex backplate, raised median and knuckle lip.
  def shell(mat,rows):
   m.form(mat,[[side*x,y,z] for x,y,z,r,s in rows],[[r,s] for x,y,z,r,s in rows],12,.67,X)
  shell(leather,[(0,-11,-88,22,22),(1,-10,-78,26,31),(4,-7,-56,28,38),(16,-3,-34,26,43),(31,0,-16,15,45),(36,0,4,12,45),(34,1,12,9,42)])
  shell(steel,[(25,-9,-68,2,21),(29,-8,-64,5,30),(42,-4,-37,6,41),(46,0,-13,5,44),(47,0,3,4,42),(46,1,9,2,39)])
  shell(trim,[(28,-7,-66,3,19),(31,-7,-61,5,23),(47,-1,-31,4,15),(50,0,-16,3,5)])
  shell(edge,[(35,-6,-61,2,3),(46,-2,-42,3,6),(50,0,-34,1,1)])
  shell(light,[(47,0,-7,4,44),(47,0,-4,6,46),(47,0,2,5,45),(47,0,4,2,42)])
  for digit,y in enumerate([34,11,-12,-33]):
   sz=[1.,1.02,.98,.89][digit]
   if free:
    arc=[(35,-6),(34,15),(24,51-digit*3),(7+digit,73-digit*5),(-10+digit*3,79-digit*8)]
    spread=[0,0,4,6,8]
   else:
    arc=[(35,-5),(31,16),(10,33),(-16,32),(-32,11+digit*.6),(-31,-4+digit*.8)]
    spread=[0,0,0,0,-1,-2]
   q=A([[side*x,y+(1.4-digit)*dy*.48,z] for (x,z),dy in zip(arc,spread)])
   # Recessed joints separate the metal caps on a continuous leather glove.
   if not free:
    theta=np.deg2rad([4,0,-3,-8][digit])
    q=q@Rotation.from_rotvec(Y*theta).as_matrix().T
   m.form(dark,q,[10.8*sz,11.45*sz],8,.71,ref=Y)
   for a,(u,t) in enumerate(zip(q,q[1:])):
    c=steel if a==0 else (light if a==1 else ([.221,.209,.199] if a==2 else [.143,.092,.066]))
    m.segment(c,.95*u+.05*t,.035*u+.965*t,[11.15*sz,12.8*sz])
    if a==1:
     m.segment(trim,.2*u+.8*t,.04*u+.96*t,[11.3*sz,13.25*sz])
  th=A([[side*x,y,z] for x,y,z in [(0,15,-58),(-15,34,-36),(-32,40,-13),(-48,26,11),(-44,8,27)]])
  if free:th[2:]+=A([[-6,4,-1],[-7,13,0],[-13,21,2]])
  m.form(dark,th,[11,12],9,.74,ref=Y)
  for j,(u,t) in enumerate(zip(th,th[1:])):
   m.segment([leather,steel,trim,light][j],u,t,[17-j,18-j],ref=Y)
  m.segment(light,th[-1]*.40+th[-2]*.60,th[-1]*1.09-th[-2]*.09,[14.,15.],Y)
 return np.vstack([v]+m.v).astype('<f4'),np.vstack([i,np.vstack(m.i)+len(v)]).astype('<i4')
def aim(r,a,b):
 a=unit(a);b=unit(b)
 t=np.cross(a,b);angle=np.arctan2(np.linalg.norm(t),a@b)
 return Rotation.from_rotvec(unit(t)*angle).as_matrix()@r

def elbow(shoulder,roll,dst,ul,fl):
 delta=dst-shoulder
 d=np.linalg.norm(delta)
 u=unit(delta)
 a=(d*d+ul**2-fl**2)/(2*d)
 R=np.sqrt(max(.000001,ul**2-a*a))
 p=roll-u*(roll@u)
 return shoulder+u*a+unit(p)*R

def salute(m,w):
 shoulder=m[7,:3,3]
 f=m[0,:3,:3]
 target=shoulder+f@[.100,-.626,.007]
 pos=(1-w)*m[9,:3,3]+w*target
 pole=(1-w)*(m[8,:3,3]-shoulder)+w*f@[.12,-.1,-.18]
 ulen=np.linalg.norm(shoulder-m[8,:3,3])
 mid=elbow(shoulder,pole,pos,ulen,.3174)
 m[7,:3,:3]=aim(m[7,:3,:3],m[8,:3,3]-shoulder,mid-shoulder)
 m[8,:3,:3]=aim(m[8,:3,:3],m[9,:3,3]-m[8,:3,3],pos-mid)
 m[8,:3,3]=mid
 m[9,:3,3]=pos

def fix(k,d):
 key='BB' if 'BB' in d else 'BP' if 'BP' in d else None
 if key is None:return
 S=d[key];F=len(S)
 if k.startswith('feint') and key=='BB':
  for j in range(222,F):
   a=np.clip((j-222)/27,0,1)
   salute(S[j],a*a*(3-2*a))
 for hand in [5,9]:
  free=key=='BB' and hand==9
  track=S[:,hand+1]
  if free:
   # Transport the knuckle plane with the forearm, leaving the thumb high.
   dirs=S[:,hand,:3,3]-S[:,hand-1,:3,3]
   centers=S[:,hand,:3,3].copy()
   centers[:,1]=np.maximum(centers[:,1],.068)
  else:
   centers=track[:,:3,3].copy()
   # Free rotation about the grip axis. Do not change the blade transform or tip.
   dirs=unit(centers-S[:,hand-1,:3,3])
   local=np.einsum('fji,fj->fi',track[:,:3,:3],dirs)
   xz=gaussian_filter1d(local[:,[0,2]],1.18,axis=0)
   xz[:,1]+=np.clip(.26-np.linalg.norm(xz,axis=1),0,.26)
   theta=gaussian_filter1d(np.unwrap(np.arctan2(xz[:,0],xz[:,1])),.74)
  for j,m in enumerate(S):
   if free:
    t=m[hand-1,:3,:3]
    r=t@np.stack([X,Z,-Y],axis=1)
    # Relax the free hand without rotating it through the forearm.
    r=aim(r,r[:,2],.74*unit(dirs[j])-.26*Y)
   else:
    r=track[j,:3,:3]@Rotation.from_rotvec(Y*theta[j]).as_matrix()
   m[hand,:3,:3]=r
   m[hand,:3,3]=centers[j]
   forearm=m[hand-1]
   a=forearm[:3,:3]
   dst=centers[j]+r@[0,-.011,-.067]
   if not free:
    # Shorten the virtual chain by the distance from wrist hinge to grip.
    # The old rig measured total forearm length to the middle of a mitten.
    shoulder=m[hand-2,:3,3]
    old=forearm[:3,3]-shoulder
    ul=np.linalg.norm(old)
    fl=.294 if key=='BB' else .296
    mid=elbow(shoulder,old,dst,ul,fl)
    m[hand-2,:3,:3]=aim(m[hand-2,:3,:3],old,mid-shoulder)
    forearm[:3,3]=mid
   forearm[:3,:3]=aim(a,-a[:,1],dst-forearm[:3,3])
