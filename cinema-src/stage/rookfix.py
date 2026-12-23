"""Ivory: independent hand roll on a cylindrical shaft and a two-link arm.
Axes of the grip are thumb (toward the head), cuff, and back of the fingers.
Vertical world axis Y. The hero faces +X and his hammer arm is on the +Z side.
"""
from motion import *
from scipy.ndimage import gaussian_filter1d
def reject(v,n):
 return v-n*(v@n)
def smoothband(x,a,b):
 return smooth((x-a)/(b-a))
def sidecarry(t,k):
 if k=='walk':
  u=(t-6)*np.pi/18
  amp=smoothband(t,-2,10)*(1-smoothband(t,75,95))
  c=np.cos(u)*amp
  return A([.087+.162*c,-.501+.045*c,.196+.022*np.sin(u)*amp]),10.+19.*np.cos(u-.52)*amp
 a=t*.17
 return A([.143+.04*np.sin(a),-.478+.012*np.cos(a),.201]),16.+6.*np.sin(a)
def protect(t,k):
 # Preserve the actual path of the head at all metal contacts, including reprise.
 return min([1.]+[smoothband(abs(t-f),1,6) for f in {'fort':[123,165],'feint':[110]}.get(k,[])])
def carryweight(t,k,reprise):
 if k=='walk':return 1.
 if k=='ram':
  return 1.-smoothband(t,4,16)+smoothband(t,70,87)*(.98-.31*pulse(t,91,101,113))
 if k=='fort':
  rise=(1.-smoothband(t,0,13)) if reprise else 1.-smoothband(t,20,30)
  return rise+smoothband(t,184,193)*(.98-.33*pulse(t,195,204,218))
 if k=='feint':
  rise=(1.-smoothband(t,2,15)) if reprise else (1.-smoothband(t,12,27)*.35-.65*smoothband(t,31,41))
  return rise
 return 0.
def target(t,k,D,T,reprise):
 a=xy(T[14],bone[14]);head=xy(T[4],bone[4])+Y*.087
 f=protect(t,k);w=carryweight(t,k,reprise)
 u=D[:3,0].copy();c=xy(D);r=D[:3,:3].copy()
 # Anatomical carry with the shaft forward, separated from the right thigh.
 if w>0:
  wr,pitch=sidecarry(t,k)
  W=Ry(-7)@Rz(pitch)
  C=a+wr+W@[.047,-.104,0]
  R=Rot.from_rotvec(w*Rot.from_matrix(W@r.T).as_rotvec()).as_matrix()@r
  c=lerp(c,C,w);u=R[:,0];r=R
 # Wind-up stays lateral to the pauldron rather than rotating through the arm.
 if w<1:
  offset=c-a;tip=offset+.57*u
  p=(1-w)*f
  near=1-smoothband(norm(tip[:2]),.28,.57)
  closeface=1-smoothband(norm((a+tip-head)[:2]),.28,.47)
  reach=1-smoothband(norm(offset[:2]),.13,.38)
  risk=max(near,.95*closeface,.7*reach)
  c[2]+=p*risk*max(0.,.283-offset[2])
  # Follow the load outwards, while retaining the metal-on-metal contact pose.
  u=unit(u+p*risk*Z*max(0.,(.446-(c-a)[2])/.57-u[2]))
  # Transport the folded arm clear of the shaft as it passes behind the body.
  fold=smoothband(-u[0],.36,.78)*(1-smoothband(offset[1],-.14,.06))*p
  c[2]+=fold*max(0.,.345-offset[2])
  u=unit(u+fold*.265*Z)
  r=align(r[:,0],u)@r
 return c,r,w,f
def solvegrip(a,c,u,pole):
 # The extended forearm reaches towards the handle. The elbow then defines the
 # tangent half-plane of the closed fist. Iterate after accounting for cuff width.
 la,lb=norm(bone[15]-bone[14]),norm(bone[16]-bone[15])
 o=c-.049*u
 el,w=ik(a,o,pole,la,lb+.101)
 y=reject(el-o,u)
 if norm(y)<.0001:y=reject(pole,u)
 y=unit(y)
 for i in range(4):
  el,w=ik(a,o+.101*y,pole,la,lb)
  y=unit(reject(el-o,u)+.002*y)
 z=unit(np.cross(u,y))
 Q=np.stack((u,y,z),axis=1)
 return el,w,Q,w+Q@[.049,-.101,0]
def fix(k,d):
 k=k.removesuffix('2')
 reprise=(k=='fort' and d['Dawn'][31,1,3]>1.22) or (k=='feint' and d['Dawn'][42,0,0]>.15)
 n=len(d['Dawn'])
 prepared=[]
 for t in range(n):
  T=d['Ivory'][t];D=d['Dawn'][t]
  a=xy(T[14],bone[14]);b=xy(T[15],bone[15])
  c,r,w,f=target(t,k,D,T,reprise)
  u=r[:,0]
  # The bend leads slightly outwards to keep the upper arm clear of the ribs.
  pole=lerp(unit(A([-.69,-1.,.82])),unit(A([-.85,-.25,.47])),w)
  el,wr,Q,base=solvegrip(a,c,u,pole)
  angle=np.arctan2(r[:,2]@Q[:,1],r[:,1]@Q[:,1])
  prepared.append((a,b,c,r,w,f,pole,angle))
 # Smooth the angle around the shaft, never the contact trajectory.
 angles=np.unwrap([q[-1] for q in prepared])
 angles=gaussian_filter1d(angles,1.36,mode='nearest')
 for t,(a,b,c,r,w,f,pole,_) in enumerate(prepared):
  T=d['Ivory'][t];u=r[:,0]
  Q=r@Rx(np.rad2deg(angles[t]))
  off=Q@[.049,-.101,0]
  el,wr=ik(a,c-off,pole,norm(bone[15]-bone[14]),norm(bone[16]-bone[15]))
  base=wr+off
  # Keep recorded hammer contacts exact. Solve the forearm up to reach limit.
  if f<1 and norm(c-base)<.004:
   base=lerp(c,base,f)
  R=T[14,:3,:3]
  T[14]=bind(align(b-a,el-a)@R,bone[14],a)
  B=bone[16]-bone[15]
  T[15]=bind(align(Ry(90)@B,wr-el)@Ry(90),bone[15],el)
  T[16]=bind(Q@Ry(90),bone[16],wr)
  # The wrapped fingers and pommel share a centreline; the cuff may rotate
  # around it, as it does in a sword grip. Do not roll the striking face.
  d['Dawn'][t]=frame(r,base)
  d['glove'][t]=frame(Q,base)@grips['glove']
