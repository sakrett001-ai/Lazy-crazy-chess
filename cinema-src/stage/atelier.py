"""Lofted armour and portrait meshes. Local bone coordinates in mm, Y up."""
import numpy as np
from scipy.interpolate import PchipInterpolator, CubicSpline
from scipy.spatial.transform import Rotation
A=np.array
pi=np.pi
def rgb(h):
 return (np.array([int(h[j:j+2],16) for j in (0,2,4)])/255.)**2.08
def unit(v):return v/np.maximum(.0000001,np.linalg.norm(v,axis=-1,keepdims=True))
def seq(t,n):
 t=A(t,float)
 return CubicSpline(np.arange(len(t)),t,bc_type='natural')(np.linspace(0,len(t)-1,n))
def compact(v,i,remove):
 f=i.reshape(-1,3)
 q=f[~np.isin(v[f[:,0],9],remove)]
 u,inv=np.unique(q.flatten(),return_inverse=True)
 return v[u],inv.reshape(-1,3)
class Mesh:
 def __init__(self):
  self.bone=2;self.rows=[];self.tri=[];self.off=0;self.mat=-2
 def grid(self,xyz,col,loop=True,invert=False,normal=None):
  h,w,_=xyz.shape
  x=xyz/1000
  a=np.zeros((h,w,19));a[:,:,:3]=x
  dx=np.roll(x,-1,1)-np.roll(x,1,1) if loop else np.gradient(x,axis=1)
  dy=np.gradient(x,axis=0)
  n=unit(np.cross(unit(dx),unit(dy))) if normal is None else normal
  a[:,:,3:6]=-n if invert else n
  a[:,:,6:9]=rgb(col) if isinstance(col,str) else col
  a[:,:,9]=self.bone;a[:,:,13]=1;a[:,:,17:]=[-1,self.mat]
  ind=np.arange(h*w).reshape(h,w)+self.off
  f=ind[:-1];g=ind[1:];fp=np.roll(f,-1,1);gp=np.roll(g,-1,1)
  b=np.stack([f,fp,g,fp,gp,g],axis=2)
  if not loop:b=b[:,:-1]
  b=b.reshape(-1,3)
  self.rows.append(a.reshape(-1,19));self.tri.append(b[:,::-1] if invert else b)
  self.off+=h*w
 def loft(self,profile,c,n=24,mod=None,start=-pi,end=pi,cx=0):
  loop=end-start>=2*pi-1e-5
  t=np.linspace(start,end,n,endpoint=not loop)[None,:]
  y,w,d,z=A(profile,float).T[:,:,None]
  p=np.stack([cx+np.sin(t)*w,y+t*0,z+d*np.cos(t)],-1)
  if mod is not None:p=mod(p,t)
  self.grid(p,c,loop)
 def oval(self,pt,scale,col,n=14,rot=(0,0,0)):
  t=np.linspace(-pi,pi,n,endpoint=False)[None,:];b=np.linspace(-pi*.4999,pi*.4999,n//2+2)[:,None]
  p=np.stack([np.cos(b)*np.sin(t),np.sin(b)+t*0,np.cos(b)*np.cos(t)],-1)
  r=Rotation.from_euler('xyz',rot,degrees=True).as_matrix().T
  self.grid((p*scale)@r+pt,col,normal=unit(p/scale)@r)
 def sweep(self,path,rad,col,ref=(0,0,1),n=8,m=12,scale=1.):
  p=seq(path,m)
  if np.ndim(rad)==0:r=np.ones(m)*rad
  else:r=np.maximum(.08,seq(rad,m))
  tangent=unit(np.gradient(p,axis=0))
  v=unit(np.cross(tangent,ref))
  for i in range(1,len(v)):
   if np.dot(v[i-1],v[i])<0:v[i]*=-1
  w=np.cross(v,tangent)
  t=np.arange(n)[None,:,None]*(2*pi/n)
  q=(v[:,None]*np.sin(t)+w[:,None]*scale*np.cos(t))*r[:,None,None]+p[:,None]
  self.grid(q,col)
 def finish(self,v,i):
  return np.vstack([v,*self.rows]).astype('f'),np.vstack([i.reshape(-1,3),np.vstack(self.tri)+len(v)]).astype('i')
skin='D49272';shade='A55F50';edge='613535';ink='221928';hair='231B22';lock='35252A';strand='50323A'
iron='475264';onyx='252436';black='171421';satin='342431';wine='6B1B30';red='A62B38';copper='9C5B35';brass='CE9556';gold='F4CE80'
# Height, frontal width, occiput, foremost point
profiles=A([[42,7,62,78],[45,22,40,91],[52,37,5,99],[64,51,-32,101],[79,62,-49,99],[91,68,-66,101],[107,72,-82,100],[126,76,-93,102],[140,79,-97,102],[154,78,-99,98],[169,78,-99,103],[183,77,-98,106],[202,77,-95,104],[224,73,-91,95],[246,60,-75,78],[264,40,-58,51],[272,20,-32,31],[274,3,-9,7]],float)
def face(m,pawn):
 pr=profiles.copy()
 if pawn:
  pr[:7,1]*=1.06;pr[:,3]-=1.5
 interp=PchipInterpolator(pr[:,0],pr[:,1:])
 def front(x,y):
  w,back,fore=np.moveaxis(interp(y),-1,0);a=abs(x)
  f=fore-.5*(fore-back)*(1-np.sqrt(np.maximum(0,1-(x/w)**2)))
  return f-7.5*np.exp(-((a-34)/22)**2-((y-152)/13)**2)+5*np.exp(-((a-47)/16)**2-((y-132)/15)**2)+4*np.exp(-(x/12)**2-((y-157)/26)**2)+2*np.exp(-((a-26)/20)**2-((y-169)/7)**2)
 y=np.unique(np.r_[np.linspace(42,274,46),pr[:,0]])[:,None]
 w,b,f=np.moveaxis(interp(y),-1,0);t=np.arange(60)*pi/30
 x=w*np.sin(t);z=np.where(np.cos(t)>0,front(x,y),(b+f)*.5+(f-b)*.5*np.cos(t))
 a=abs(x);sty=rgb(skin if not pawn else 'BD7E60')*(1-.27*np.exp(-((a-31)/26)**2-((y-153)/14)**2)-.13*np.exp(-((a-45)/22)**2-((y-110)/17)**2)-(.14 if not pawn else .34)*np.clip((94-y)/24,0,1)+0*x)[...,None]
 m.grid(np.stack([x,y+0*x,z],-1),sty)
 m.loft([(-21,51,48,-2),(18,49,52,-7),(62,52,60,-5),(109,48,54,-2)],'AF6B53')
 def trace(xy,width,c,add=2):
  m.sweep([[x,y,front(x,y)+add]for x,y in xy],width,c,n=7,m=14,scale=.57)
 # Nose bridge and tip
 nos=A([[108,5,104],[111,11,113],[116,14,129],[121,13,131],[134,10.5,123],[149,8,114],[161,8,108],[170,11,105]])
 y,w,z=seq(nos,21).T[:,:,None];t=np.linspace(-1,1,15)[None]
 x=w*t;z=(front(x,y)-.7)*abs(t)**1.35+z*(1-abs(t)**1.35)
 m.grid(np.stack([x,y+x*0,z],-1),skin,False)
 for s in [-1,1]:
  m.oval([s*10.8,114,105],[6.4,5.0,7.4],'BC735C')
  m.oval([s*10,111,110],[3.9,1.3,2.4],edge,12,(3,-s*16,0))
  m.oval([s*76,134,0],[11,26,14],'BE775E',16,(6,0,-s*7))
  m.oval([s*82,136,6],[5,16,9],'884039',12)
  def line(q,d,c,add=2):trace([(s*x,y)for x,y in q],d,c,add)
  # Almond with tapered ends, dark iris, upper lid and diagonal brow.
  X=np.linspace(13,57,22);u=(X-13)/44
  top=149+6*u+4.3*np.sin(pi*u);lo=149+6*u-6.3*np.sin(pi*u)
  yr=lo[None]+(top-lo)[None]*np.linspace(0,1,5)[:,None]
  z=front(X,yr)+1.5+1.7*np.sin(pi*u)
  m.grid(np.stack([s*X+yr*0,yr,z],-1),'FBE3C2',False,s<0)
  m.oval([s*30,151,front(30,151)+2.4],[6.1,5.6,2.6],ink,16,(0,s*17,0))
  m.oval([s*30,150,front(30,151)+4.45],[3.6,3,1],'8B5732' if pawn else '598087',12,(0,s*17,0))
  m.oval([s*29,152,front(29,152)+5.25],[2,3,1],ink,10)
  m.oval([s*28,153,front(28,153)+6],[1.3,1.2,.8],'FFF6D0',8)
  line([(12,148),(23,153.8),(35,156.5),(46,157),(56,155),(61,158)],[.4,1.6,2.4,2.,1.3,.1],ink,4.5)
  line([(14,149),(28,145),(41,147),(54,153)],[.45,.85,1.,.15],edge,3)
  line([(15,143),(31,138),(47,142),(55,149)],[.3,.75,.9,.1],shade,1.3)
  line([(8,159),(18,162),(31,167),(46,171),(55,170),(66,164)],[1.2,4.1,4.9,4.4,3.1,.3],hair,3)
  line([(12,164),(27,171),(48,175),(62,169)],[.4,1.6,1.25,.08],lock,2)
  if pawn:
   line([(17,112),(30,99),(33,86)],[.1,1,.2],shade)
   line([(49,157),(58,158),(64,160)],[.15,.7,.15],edge)
   line([(53,168),(46,147),(47,129)],[.2,1,.18],shade)
  line([(0,91),(7,93),(16,91),(27,87)],[3.4,3.2,2.7,.18],'9E5548',1.8)
  line([(0,89),(10,89),(22,88),(28,86)],[1.35,1.7,1.3,.1],'56282B',4)
  line([(0,85),(11,85),(23,87)],[2.1,2.4,.1],'E5997C',2.4)
  line([(0,80),(10,80),(18,83)],[1.15,1,.2],'905042',1.5)
def hairpiece(m,pawn):
 # Layered swept-back locks, raised strand highlights.
 m.oval([0,181,-40],[89,87,84],hair,24)
 for s in [-1,1]:
  m.oval([s*75,182,-14],[23,63,72],hair,18)
  m.sweep([[s*68,214,70],[s*76,183,61],[s*79,142,36],[s*72,120,38]],[21,14,10,.25],lock,(1,0,0),scale=.65)
 if pawn:return
 m.oval([0,221,4],[93,62,107],hair,24)
 for j in range(-2,3):
  m.sweep([[(j*16),218,104],[j*18+4,257,89],[j*22+12,281-2*abs(j),29],[j*24,268,-46],[j*26,237,-87]],[5,18,18,24,11],hair if j%2 else lock,(1,0,0))
 for s in [-1,1]:
  def curl(path,rad,c,normal):
   q=A(path,float);q[:,0]*=s
   f=A(normal,float);f[0]*=s
   m.sweep(q,rad,c,f,n=10,m=17,scale=.95)
   r=A(rad);r=np.interp(np.linspace(0,1,len(q)),np.linspace(0,1,len(r)),r)
   p=q+.94*f*r[:,None]
   m.sweep(p,[.1,1.25,2.4,1.2,.12],strand,f,n=5,m=14,scale=.65)
  for j in range(4):
   curl([[3+j*6,215+j*9,95-j*5],[29+j*7,230+12*j,92-5*j],[59+j*6,217+12*j,76-6*j],[79+j*5,197+10*j,53-j*7],[91+j*3,172+j*9,10-j*10],[86+j*2,163+6*j,-32-j*11]],[6,16,20,20,14,1],lock if j%2==0 else hair,(.46,.05,.9))
  for j in range(4):
   curl([[38+13*j,260-j*6,64-j*18],[57+11*j,260-j*10,5-j*16],[67+11*j,221-j*12,-55-j*7],[70+10*j,174-j*14,-87],[82+9*j,146-j*13,-64],[72+j*8,126-j*13,-23],[82+9*j,104-j*9,-2]],[8,23,23,17,21,16,.12],hair if j%2 else lock,(.94,.17,-.2))
  for j in range(3):
   curl([[24+j*18,223,-88],[32+j*18,182,-106],[20+j*18,142,-95],[39+j*18,114,-76],[39+j*18,90,-62],[27+22*j,77,-87]],[19,22,23,19,18,.1],lock if j!=1 else hair,(.32,.05,-.94))
  curl([[s*8,225,103],[27,240,110],[50,234,103],[67,212,90],[68,190,85],[62,176,87]],[1,9,12,7,4,.1],lock,(.23,.04,.97))
  curl([[50,227,95],[68,209,87],[70,184,76],[67,159,75]],[3,7,3,.1],hair,(.52,.05,.81))
 # A split garnet quill returning over the sword shoulder.
 pts=[[-87,187,34],[-107,231,-16],[-138,265,-70],[-157,273,-119],[-171,262,-148],[-182,234,-176]]
 p=seq(pts,37)
 for s in [-1,1]:
  off=np.linspace(0,1,len(p))
  rad=(1+.055*np.sin(139*off))*np.sin(off*pi)**.76*25
  rad[[6,17,24,29,31]]*=.61
  xyz=p[None]+np.linspace(0,1,4)[:,None,None]*rad[None,:,None]*(A([-.2,s,.15])+(p[2]-p[1])*.105)
  m.grid(xyz,'AE2838' if s>0 else '7F102E',False,s<0)
 m.sweep(pts,[4,3,2.5,1.5,.1],'D36644',(1,0,0))
 m.oval([-98,192,32],[9,14,14],brass,15)
 m.oval([-104,192,32],[7,10,10],red,14)
def helmet(m):
 m.mat=-1
 def edgeform(p,t):
  p[:,:,1]+=np.maximum(0,np.cos(t))**5*42.0*np.clip((335-p[:,:,1])/138,0,1)
  return p
 m.loft([(143,125,146,-8),(148,125,148,-8),(160,113,136,-7),(177,106,129,-4),(204,104,125,-3),(222,104,124,-3),(242,102,120,-5),(260,94,111,-6),(286,74,87,-5),(303,47,58,-4),(315,17,23,0),(320,1,2,0)],iron,32,edgeform)
 m.loft([(141,125,147,-8),(145,129,150,-8),(149,127,150,-8),(151,124,146,-8)],copper,32,edgeform)
 m.loft([(143,128,151,-8),(146,129,152,-8)],gold,32,edgeform)
 m.loft([(170,111,134,-6),(182,109,131,-5)],onyx,32,edgeform)
 m.loft([(178,111,133,-5),(182,109,132,-5)],brass,32,edgeform)
 m.sweep([[0,183,140],[0,222,129],[0,272,111],[0,307,65],[0,326,1],[0,305,-65],[0,264,-111],[0,209,-130],[0,144,-155]],[6,9,8,6,6,7,8,7,5],brass,ref=(1,0,0),m=24)
 for s in [-1,1]:
  m.sweep([[s*88,175,61],[s*100,162,32],[s*103,118,17],[s*90,63,12],[s*66,51,56]],[16,18,17,13,8],onyx,ref=(0,0,1),scale=1.8)
  m.sweep([[s*98,177,43],[s*103,138,48],[s*102,108,39],[s*77,60,68]],[4,4,3,1],copper,ref=(1,0,0))
  m.oval([s*116,148,14],[7,11,12],brass)
  for i in range(5):
   a=.31+i*.47
   m.oval([s*111*np.sin(a),175+max(0,np.cos(a))**5*42,134*np.cos(a)-5],[3.8]*3,brass,10)
def enhance(key,v,i):
 m=Mesh();pawn=key=='BP'
 face(m,pawn);hairpiece(m,pawn)
 if pawn:helmet(m)
 attire(m,pawn)
 return m.finish(*compact(v,i,[0,1,2,3,7,11,12,13,14,15,16,17,18]))

def attire(m,pawn):
 # Shoulder articulation, costume and the lead arm.
 spine=197 if pawn else 255
 m.bone=1;h=433 if pawn else 392
 m.mat=-2
 m.loft([(-82,139,104,0),(-18,142,107,0),(21,141,106,0),(76,131,103,1),(139,143,115,1),(209,165,127,4),(h-109,185,134,8),(h-68,198,123,6),(h-38,207,95,-2),(h-24,173,82,-3),(h+6,84,73,-6),(h+12,54,57,0)],'302637' if not pawn else '382632')
 # High standing collar.
 m.loft([(h-24,94,84,-7),(h+5,82,79,-5),(h+52,84,84,-4),(h+59,80,81,-4),(h+55,67,68,-4)],wine if pawn else onyx)
 m.loft([(h+49,85,85,-4),(h+54,86,86,-4)],brass)
 m.loft([(h-4,98,88,-3),(h+4,92,87,-3),(h+12,88,83,-3)],'181826')
 m.loft([(h+6,95,86,-3),(h+10,93,85,-3)],copper)
 m.mat=-1
 if pawn:
  def point(p,t):
   p[:,:,1]-=28*np.abs(np.sin(t))*np.maximum(0,1-np.abs(p[:,:,1]-130)/235)
   p[:,:,2]+=np.maximum(0,np.cos(t))**12*12
   return p
  for y,rx,rz in [(61,158,124),(112,164,131),(165,171,139)]:
   m.loft([(y-9,rx-8,rz-3,0),(y,rx,rz,0),(y+14,rx-2,rz,0),(y+83,rx+5,rz+3,0)],'434854',28,point)
   m.loft([(y-3,rx,rz,0),(y+1,rx+1,rz+1,0),(y+5,rx+1,rz+1,0)],copper,28,point)
  m.loft([(220,176,144,0),(230,183,152,0),(289,194,151,0),(333,205,145,4),(371,183,115,0),(395,155,100,0),(415,100,85,0)],iron,32,point)
  m.loft([(226,183,152,0),(232,185,154,0)],brass,32,point)
  m.sweep([[0,206,153],[0,234,166],[0,322,164],[0,385,121],[0,416,86]],3,brass,(1,0,0))
  for s in [-1,1]:
   m.sweep([[0,315,170],[s*86,342,130],[s*111,381,86],[s*115,407,36],[s*101,390,-72],[s*66,321,-146]],[5,10,15,19,16,12],'4C3031',(0,0,1),scale=.56)
   for x,y,z in [(114,374,98),(79,341,142),(131,259,106),(89,229,137),(47,222,151)]:m.oval([x*s,y,z],[6,6,5],brass,10)
 else:
  # Darted black doublet. Two rows of toggle fasteners and brass piping.
  for s in [-1,1]:
   m.sweep([[s*27,42,108],[s*26,120,115],[s*22,203,134],[s*23,275,145],[s*26,334,130],[s*29,377,84],[s*20,405,76],[s*10,444,81]],2.8,brass)
   m.sweep([[s*99,45,79],[s*107,114,79],[s*154,234,74],[s*160,308,90],[s*103,369,69]],5,black)
   for y,z in [(67,109),(114,115),(159,124),(204,135),(249,143),(294,143),(337,131)]:
    m.sweep([[0,y,z+1],[s*22,y+1,z+4],[s*38,y+4,z-3]],3.7,copper)
    m.oval([s*34,y+4,z],[6.2,6.2,7.2],gold,9)
  m.oval([0,375,94],[13,18,8],brass)
  m.oval([0,375,100],[9,12,6],red)
 for s in [-1,1]:
  m.bone=3 if s<0 else 7
  m.mat=-2
  m.loft([(-350,44,46,0),(-325,57,59,-2),(-308,68,66,0),(-291,56,58,0),(-277,63,65,0),(-260,57,61,1),(-240,63,65,0),(-174,73,72,-1),(-137,79,83,0),(-110,77,77,-1),(-48,79,82,0),(0,75,76,0),(42,59,62,0),(65,19,18,0)],'292334' if not pawn else '392835')
  if s<0 or pawn:
   for a in np.arange(8)*pi/4:
    m.sweep([[np.sin(a)*q,y,np.cos(a)*q]for y,q in [(-73,80),(-142,81),(-206,68),(-252,60)]],[9,12,9,2],wine if pawn else '841D36',(np.sin(a),0,np.cos(a)),m=6,scale=.30)
   m.mat=-1
   for j in range(2):
    y=-126+j*51;r=95+j*9
    m.loft([(y,r,r+4,0),(y+23,r+1,r+5,0),(y+55,r-6,r,0),(y+98,r-16,r-14,0)],'414755',20)
    m.loft([(y-3,r,r+5,0),(y,r+4,r+8,0),(y+7,r+2,r+7,0)],brass,20)
   m.loft([(-33,115,114,0),(1,115,113,0),(47,96,96,0),(73,65,70,0),(84,22,25,0),(85,1,1,0)],iron if pawn else '4F5567')
   m.loft([(-39,118,116,0),(-33,119,118,0),(-26,115,115,0)],brass)
   m.loft([(-24,116,115,0),(-20,116,116,0)],copper)
   for j in range(12):
    a=j*pi/6;m.oval([np.sin(a)*116,-8,np.cos(a)*114],[4.3]*3,gold,8)
   m.oval([s*111,12,0],[10,39,39],copper,18)
   m.oval([s*119,12,0],[8,32,32],brass,18)
   m.oval([s*125,12,0],[7,25,25],wine,18)
   m.oval([s*131,12,0],[5,13,13],red,12)
  else:
   m.loft([(-109,80,80,0),(-90,84,83,0),(-74,79,83,0)],wine,20)
   for j in [-111,-80]:m.loft([(j,82,82,0),(j+4,82,84,0)],brass,20)
  m.mat=-1
  m.oval([0,-330,-3],[57,59,60],onyx)
  m.loft([(-317,67,65,0),(-307,69,68,0)],copper,16)
  m.oval([s*57,-331,-10],[11,33,36],iron)
  m.oval([s*66,-331,-10],[6,19,19],brass)
 lower(m,pawn,spine)
def lower(m,pawn,spine):
 m.bone=11;m.mat=-2
 # Short articulated tunic over two moving thighs.
 def drape(p,t):
  p[:,:,1]+=np.clip((-p[:,:,1]-67)/122,0,1)*np.cos(t)**6*(54 if pawn else 41)
  return p
 y=-spine-117
 m.loft([(y,205,160,0),(-spine+6,187,147,0),(-93,163,122,0),(-10,150,117,0),(51,136,106,0)],'27232F' if pawn else '312939',32,drape)
 m.loft([(y-3,207,161,0),(y+14,207,162,0),(y+21,204,160,0)],'8B2331',32,drape)
 m.loft([(y-1,208,163,0),(y+4,208,163,0)],copper,32,drape)
 m.loft([(-39,158,124,0),(-29,161,128,0),(11,155,121,0),(23,151,119,0)],'41282B')
 m.mat=-1
 for j,q in [(-34,160),(13,155)]:
  m.loft([(j,q+3,q-29,0),(j+5,q+3,q-29,0)],brass)
 m.sweep([[-39,-32,128],[-39,16,128],[39,16,128],[39,-32,128],[-39,-32,128]],5,brass,m=18)
 m.oval([0,-7,132],[25,17,8],copper);m.oval([0,-7,139],[14,13,7],wine)
 for t in np.arange(1,12)*pi/6:
  m.oval([np.sin(t)*160,-8,np.cos(t)*126],[5]*3,gold,8)
 if not pawn:
  m.bone=12;m.mat=-2
  # Split tail cut with a garnet lining, swept back to clear the sword thigh.
  def sheet(k):
   b=np.linspace(0,1,17)[:,None]
   a=np.linspace(.14,2.54,13)[None,:]
   off=93+21*b+6*np.sin(a*5+b*2)
   x=-np.sin(a)*off+12*b
   z=np.cos(a)*(116+78*b)-68*b
   y=-28-b*(542+88*np.cos(a*2.25))
   return np.stack([x+k,y,z],-1)
  m.grid(sheet(1),wine,False);m.grid(sheet(-2),'2D2435',False,True)
  m.sweep(sheet(-3)[:,0,:].tolist(),3.7,brass,(1,0,0),m=16)
  m.sweep(sheet(-3)[-1,:,:].tolist(),4,red,(0,1,0),m=16)
 for s in [-1,1]:
  m.bone=13 if s<0 else 16
  m.mat=-2
  m.loft([(-515,43,48,0),(-490,66,67,0),(-449,62,62,-2),(-427,78,76,0),(-413,68,70,0),(-391,77,76,2),(-353,72,77,0),(-282,82,83,0),(-182,95,99,1),(-72,96,99,0),(1,93,101,0),(52,64,78,0),(73,40,42,0)],'302636',20)
  m.oval([0,-485,8],[68,77,73],'352938',16)
  if pawn:
   m.loft([(-247,112,115,0),(-231,114,118,0),(-28,103,106,0)],'382430',18)
   m.loft([(-245,115,117,0),(-224,116,120,0)],'8C2635',18)
   m.mat=-1
   for j in range(3):
    y=-195+j*67
    r=123-j*3
    for off,dy,col in [(0,90,'48505C'),(3,7,brass)]:
     m.loft([(y,r+off,r+off,0),(y+dy,r+off-dy*.08,r+off-dy*.08,0)],col,15,start=s*1.14-1.23,end=s*1.14+1.23)
    for a in [.17,2.18]:
     m.oval([s*r*np.sin(a),y+19,r*np.cos(a)],[5]*3,gold,8)
  # Riding boots with a connected knee, padded upper, braced shin, heel and toe.
  m.bone+=1;m.mat=-2
  m.loft([(-426,46,47,0),(-392,53,59,-6),(-362,50,49,0),(-344,55,55,0),(-317,48,48,0),(-255,55,64,-5),(-172,69,83,-10),(-98,69,71,-7),(-49,59,60,1),(12,55,62,0)],'322632',18)
  m.mat=-1
  m.loft([(-111,78,80,-3),(-95,74,82,-3),(-65,75,78,-2),(-53,74,77,-2)],'492E2D',18)
  for j in [-109,-61]:m.loft([(j,78,83,-3),(j+6,79,83,-3)],copper,18)
  m.oval([0,-1,51],[63,68,40],iron if pawn else '48373E',16)
  m.oval([0,-3,78],[43,53,18],onyx,16)
  m.oval([0,-2,92],[9,15,6],brass,10)
  m.oval([s*65,-1,0],[14,33,32],copper);m.oval([s*73,-1,0],[11,24,24],iron)
  m.loft([(-347,54,62,0),(-238,61,68,0),(-117,70,77,0)],iron if pawn else '433440',12,start=-1.06,end=1.06)
  m.loft([(-384,55,65,0),(-367,57,63,0)],copper,18)
  m.bone+=1;m.mat=-2
  m.loft([(-96,62,134,56),(-90,66,143,59),(-81,65,144,59),(-76,64,143,59)],black,22)
  m.loft([(-81,63,138,58),(-55,62,134,56),(-35,59,110,38),(-12,54,79,16),(25,48,57,0),(50,44,53,0)],'372732',22)
  m.mat=-1
  m.loft([(-77,65,147,57),(-71,64,146,57)],'885442',22)
  m.loft([(-72,64,146,57),(-52,64,139,56),(-32,61,114,39)],'434051',12,start=-1.17,end=1.17)
  m.oval([s*52,2,1],[10,23,21],iron);m.oval([s*60,2,1],[6,12,10],copper)
