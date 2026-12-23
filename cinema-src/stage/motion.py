"""Y up, +Z toward the spectators. All dimensions are metres."""
from hold import bones,frame,H,W,U,P,G,Z,elbow_local
from scipy.interpolate import PchipInterpolator
from scipy.spatial.transform import Rotation as Rot
from pathlib import Path
import numpy as np
from chart import *
E=np.eye(3);X,Y,_=E
A=np.array
def norm(a):return np.linalg.norm(a)
def unit(v):return v/max(norm(v),1.e-9)
def rot(v,d):
 x,y,z=unit(v);c=np.cos(d);s=np.sin(d)
 return E*c+(1.-c)*np.outer([x,y,z],[x,y,z])+s*A([[0,-z,y],[z,0,-x],[-y,x,0]])
def Ry(d):return rot(Y,np.deg2rad(d))
def Rx(d):return rot(X,np.deg2rad(d))
def Rz(d):return rot(Z,np.deg2rad(d))
def align(a,b):
 a=unit(a);b=unit(b);axis=np.cross(a,b)
 if norm(axis)<1e-8:return E if a@b>0 else Rx(180)
 return rot(axis,np.arccos(np.clip(a@b,-1,1)))
def xy(T,x=(0,0,0)):return T[:3,:3]@x+T[:3,3]
def bind(Q,p,v):return frame(Q,v-Q@p)
def ik(o,t,pole,a,b):
 v=t-o;d=np.clip(norm(v),abs(a-b)+.0002,a+b-.00025);u=unit(v)
 q=(d*d+a*a-b*b)/(2*d)
 return o+u*q+unit(pole-u*(u@pole))*np.sqrt(max(0,a*a-q*q)),o+u*d
def curve(values,size):
 t=np.asarray(values,float)
 return PchipInterpolator(t[:,0],t[:,1:],axis=0)(np.clip(np.arange(size),t[0,0],t[-1,0]))
def stamp(s,sz,lib):
 return curve([[int(a.split(':')[0]),*lib[a.split(':')[1]]]for a in s.split()],sz)
def pulse(t,a,b,c):
 if t<a or t>c:return 0.
 alpha=(t-a)/(b-a) if t<b else (c-t)/(c-b)
 return np.sin(np.pi*.5*alpha)**2
def lerp(a,b,u):return a+(b-a)*u
def smooth(u):return np.clip(u,0,1)**2*(3-2*np.clip(u,0,1))
def anchors(root,side,rook,stance,walk,pace):
 # Stance and swing have separate intervals. During stance the planted target is static.
 feet=[];count=len(root)
 sign=side
 h=.119 if rook else .100
 for leg in [-1,1]:
  if walk:contacts=[n for i,n in enumerate([6,24,42,60,78,93]) if i%2==(leg>0)]
  else:contacts=pace[::2] if leg<0 else pace[1::2]
  knots=[0]+list(contacts)+[count-1]
  v=np.zeros((count,3));tilt=np.zeros(count)
  def pt(t):
   ind=min(t+int(6 if walk else 3),count-1) if t>0 else 0
   x,z,y,lean,twist,yaw=root[ind]
   forward=(.20 if rook else .24)*stance
   if walk:forward=0.
   if lean< -48:forward=.65
   return A([x,h,z])+Ry(sign+yaw)@[leg*(.205 if rook else .155),0,-leg*forward if lean>=-48 else .72+leg*.045]
  for i,(a,b) in enumerate(zip(knots,knots[1:])):
   p=pt(a);q=pt(b)
   dt=min(b-a,max(6,min(19 if walk else 12,round((b-a)*.6))))
   if i==len(knots)-2 and norm(q-p)<.20:q=p
   u=np.clip((np.arange(a,b+1)-(b-dt))/dt,0.,1.)
   v[a:b+1]=p+smooth(u[:,None])*(q-p)
   step=np.minimum(.105 if walk else .19,.22*norm(q-p))
   v[a:b+1,1]+=step*np.sin(np.pi*u)**1.4
   tilt[a:b+1]=step*(95 if rook else 115)*np.sin(2*np.pi*u)*np.sin(np.pi*u)
  feet.append((v,tilt))
 return feet
# elbow depression, outward reach, shield yaw, tilt and roll
sh={'rest':(45,32,19,-5,-7),'run':(33,28,15,-8,-9),'charge':(18,13,3,1,-3),
'wall':(9,12,5,3,-3),'jam':(4,5,0,1,0),'brace':(17,13,6,12,2),'hit':(34,23,12,-8,8),
'open':(48,47,48,-11,-17),'wide':(54,64,57,-14,-21),'low':(63,34,26,-18,9),
'cover':(-22,19,3,24,1),'high':(-13,6,8,13,-8),'throw':(18,66,62,20,-18),'down':(47,48,33,-29,-18),
'walkA':(52,36,23,-9,-8),'walkB':(39,24,12,-2,-3),'break':(26,73,42,-38,25),'lost':(58,52,34,-72,0)}
# Right hand at grip relative to shoulder; angular pitch from vertical, lateral aim, roll.
hammer={'rest':(-.11,-.43,.37,22,-18,0),'walkA':(-.10,-.47,.49,21,-12,-8),'walkB':(-.13,-.55,.075,-26,-20,7),
'run':(-.15,-.29,.10,-41,-32,4),'load':(-.23,.04,-.27,-74,-34,3),'top':(-.105,.44,-.12,-39,14,0),
'bash':(-.10,-.13,.54,67,-5,0),'under':(-.16,-.39,.34,125,-14,1),'ground':(-.10,-.48,.33,127,-4,0),
'aim':(-.12,.13,.33,19,2,5),'side':(-.45,-.14,.15,86,-71,10),'drive':(.12,-.04,.63,92,5,-3),'jaw':(.15,-.14,.55,73,6,0),
'lock':(-.17,-.13,.50,27,7,8),'guard':(-.13,-.23,.45,8,-8,10),'retreat':(-.24,-.42,.18,38,-19,-5),
'hurt':(-.32,-.37,-.09,115,-27,8),'flail':(-.46,.18,-.18,60,-88,22),'dying':(-.34,-.19,-.33,106,-47,9),'drop':(-.14,-.32,.21,102,-45,14)}
sword={'guard':(-.08,-.29,.36,55,8,9),'high':(-.16,.055,.26,9,6,6),'idle':(-.14,-.46,.21,32,-9,-4),
'run':(-.14,-.25,.07,22,-21,2),'line':(-.02,-.145,.53,87,7,0),'lunge':(.06,-.066,.64,94,11,3),
'low':(.07,-.34,.45,108,10,6),'back':(-.28,.02,-.26,35,-72,11),'displace':(-.29,.06,.17,43,-39,-4),
'beat':(.18,-.06,.52,69,21,0),'riposte':(.17,.12,.20,50,32,14),'evade':(-.31,-.22,-.28,82,-72,3),
'wind':(-.22,.33,-.10,-36,4,1),'stun':(-.31,-.15,.07,51,-47,0),'lost':(-.38,-.27,-.16,91,-68,12),
'salute':(.08,-.14,.30,4,7,9),'flourish':(-.35,-.19,.26,115,-48,12),'sweep':(.31,-.24,.29,88,44,9),
'catch':(.09,-.19,.40,33,21,22),'spear':(-.09,-.28,.32,38,3,2),'jab':(.06,-.18,.52,87,7,2),
'swat':(-.21,-.20,.22,21,-34,-5),'tumble':(-.33,.11,-.16,52,-78,-7)}
bone=bones['Ivory'];ref=dict(np.load(WORK/'baseline.npz'))
grips={k:np.linalg.inv(ref[k][26,0])@ref[k][26] for k in ['glove','roundgrip']}
def basepose(row,side):
 x,z,y,lean,twist,yaw=row
 F=Ry(side+yaw);hip=A([x,y,z])
 torso=F@Rx(lean)@Ry(twist)
 return hip,F,torso
def rook_base(t,row,feet,shield,stroke):
 hip,F,T=basepose(row,90);x,z,y,lean,twist,yaw=row
 M=np.tile(np.eye(4),(22,1,1))
 pelvis=F@Rx(lean*.28)@Ry(twist*.23)
 M[0]=bind(pelvis,bone[0],hip)
 s=xy(M[0],bone[1])
 M[1:]=bind(T,bone[1],s)
 face=F@Rx(.50*lean-4)@Ry(twist*.30+2*np.sin(t*.16))
 M[4]=bind(face,bone[4],xy(M[3],bone[4]))
 for leg,(idx,(dst,tilt)) in enumerate(zip([18,10],feet)):
  sign=2*leg-1
  q=xy(M[0],bone[idx]);a,b=bone[idx+1]-bone[idx],bone[idx+2]-bone[idx+1]
  knee,ank=ik(q,dst[t],F@[sign*.37,0,1],norm(a),norm(b))
  r1=align(F@a,knee-q)@F;r2=align(F@b,ank-knee)@F
  M[idx]=bind(r1,bone[idx],q);M[idx+1]=bind(r2,bone[idx+1],knee)
  M[idx+2]=bind(F@Ry(sign*10)@Rx(tilt[t]),bone[idx+2],ank)
 # Left forearm, two-point support using the same grip geometry as Breakpoint.
 dep,out,turn,tip,roll=shield
 law=F@Ry(turn)@Rx(tip)@Rz(roll)
 shoulder=xy(M[5],bone[6])
 carry=F@Ry(out)@Rx(dep)@Z
 elbow=shoulder+carry*norm(bone[7]-bone[6])
 floor=.725*abs(law[1,1])+.28*abs(law[1,0])+.065*abs(law[1,2])+.018
 if (elbow-law@elbow_local('Ivory'))[1]<floor:
  # Raise the upper arm on its sphere to avoid the bottom edge sinking.
  target=np.clip((floor+(law@elbow_local('Ivory'))[1]-shoulder[1])/norm(bone[7]-bone[6]),-.999,.999)
  carry=unit(carry-Y*carry[1])*np.sqrt(1-target*target)+target*Y
  elbow=shoulder+carry*norm(bone[7]-bone[6])
 panel=frame(law,elbow-law@elbow_local('Ivory'))
 a=bone[7]-bone[6];b=bone[8]-bone[7]
 M[6]=bind(align(T@a,carry)@T,bone[6],shoulder)
 M[7]=bind(align(F@b,law@U)@F,bone[7],elbow)
 M[8]=bind(law@G@Ry(90),bone[8],xy(panel,W))
 # Mallet pitch and yaw. Local +X is the shaft, +Y is the tall head.
 dx,dy,dz,ang,sw,bank=stroke
 if lean>30 and dz>.20:dy+=min(.105,(lean-30)*.012)
 R=F@Ry(sw)@Rx(ang)@Rz(90)@Rx(bank)
 sh0=xy(M[13],bone[14]);target=sh0+F@[dx,dy,dz]
 a=bone[15]-bone[14];b=bone[16]-bone[15]
 wristvec=R@[.055,-.095,0]
 mid,wrist=ik(sh0,target-wristvec,F@[-.67,-1,-.57],norm(a),norm(b))
 M[14]=bind(align(T@a,mid-sh0)@T,bone[14],sh0)
 M[15]=bind(align(F@b,wrist-mid)@F,bone[15],mid)
 M[16]=bind(R@Ry(90),bone[16],wrist)
 mallet=frame(R,wrist+wristvec)
 return dict(Ivory=M,Dawn=mallet,Guard=panel,glove=mallet@grips['glove'],roundgrip=panel@frame(G,H)@grips['roundgrip'])
def other(t,key,B,row,feet,blade):
 hip,F,T=basepose(row,-90);x,z,y,lean,twist,yaw=row
 pawn=key=='BP'
 M=np.tile(np.eye(4),(19,1,1));M[0]=frame(F@Ry(twist*.27)@Rx(lean*.33),hip)
 M[1]=frame(T,xy(M[0],B[1]))
 M[2]=frame(F@Ry(twist*.31+2*np.sin(t*.16))@Rx(lean*.50-3),xy(M[1],B[2]))
 M[11]=frame(F@Ry(twist*.38)@Rx(lean*.50-5),xy(M[0],B[11]))
 M[12]=frame(F@Ry(twist*.36)@Rx(lean*.72+8*np.sin(t*.33))@Rz(-13),xy(M[0],B[12]))
 for sign,idx,(dst,tilt) in zip([-1,1],[13,16],feet):
  q=xy(M[0],B[idx]);knee,ank=ik(q,dst[t],F@[sign*.24,0,1],norm(B[idx+1]),norm(B[idx+2]))
  M[idx]=frame(align(-Y,knee-q)@F,q);M[idx+1]=frame(align(-Y,ank-knee)@F,knee)
  M[idx+2]=frame(F@Ry(sign*8)@Rx(tilt[t]),ank)
 for sign,idx in [(-1,3),(1,7)]:
  sh0=xy(M[1],B[idx])
  if idx==3:
   dx,dy,dz,a,b,c=blade
   equip=F@Ry(b)@Rx(a)@Rz(c)
   hand=equip@Rx(-56 if not pawn else -39)
   target=sh0+F@[dx,dy,dz]
  else:
   if pawn:
    hand=F@Ry(18+twist*.5)@Rx(15-max(0,-lean)*.87)
    target=sh0+F@A([.15+twist*.006,-.24,.37])
   else:
    sw=blade[2]-.2
    hand=F@Rx(27+lean*.55)
    target=sh0+F@[.21+max(0,sw)*.56,-.36+sw*.26+lean*.002,.08-1.08*sw]
   equip=hand
  target[1]=max(target[1],.128 if idx==3 else (.407 if pawn else .122))
  mid,wrist=ik(sh0,target,F@[sign*.70,-1,-.61],norm(B[idx+1]),norm(B[idx+2]))
  M[idx]=frame(align(-Y,mid-sh0)@F,sh0);M[idx+1]=frame(align(-Y,wrist-mid)@F,mid)
  M[idx+2]=frame(hand,wrist);M[idx+3]=frame(equip,xy(M[idx+2],B[idx+3]))
 return M
