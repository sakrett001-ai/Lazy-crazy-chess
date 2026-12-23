"""Local cel renderer. Input meshes and world matrices are supplied by shoot.py."""
from pathlib import Path
import math,os
import numpy as np, cv2, moderngl as gl
here=Path(__file__).resolve().parent
def ortho(x):
 return x/np.linalg.norm(x)
def view(e,c):
 z=ortho(e-c);x=ortho(np.cross([0,1,0],z));y=np.cross(z,x);m=np.eye(4);m[:3,:3]=np.stack((x,y,z));m[:3,3]=-m[:3,:3]@e
 return m
def bytes_m(m):return m.swapaxes(-1,-2).astype('f').tobytes()
def setup(meshes):
 global ctx,main,shadow,sp,vp,post,world,geo,flat,quad,W,H,shadowmap
 cv2.setNumThreads(2);W=int(os.getenv('W',1280));H=W*9//16
 ctx=gl.create_standalone_context(backend='egl')
 world=ctx.texture((W,H),4,dtype='f2');world.filter=(gl.NEAREST,gl.NEAREST); world.repeat_x=world.repeat_y=False
 shadowmap=ctx.depth_texture((1536,1536));shadowmap.compare_func='<='
 shadow=ctx.framebuffer(depth_attachment=shadowmap)
 main=ctx.framebuffer([world],ctx.depth_renderbuffer((W,H)))
 post=ctx.simple_framebuffer((W,H),3)
 sky=cv2.imread(str(here/'dusk.png'));stage=ctx.texture((sky.shape[1],sky.shape[0]),3,sky[:,:,::-1].tobytes());stage.use(2)
 vert=(here/'cel.vert').read_text()
 vp=ctx.program(vertex_shader=vert,fragment_shader=(here/'cel.frag').read_text())
 sp=ctx.program(vertex_shader=vert,fragment_shader='#version 330\nvoid main(){}')
 fragment=(here/'post.glsl').read_text()
 flat=ctx.program(vertex_shader='#version 330\nout vec2 uv;void main(){uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(uv*2.-1.,0.,1.);}',fragment_shader=fragment)
 quad=ctx.vertex_array(flat,[]);flat['subjects']=0;flat['sky']=2;flat['pixel']=(1/1280,1/720)
 ctx._skythumb=stage
 geo=[]
 ctx.streams={}
 def add(name,v,i):
  if v.shape[1]==17:v=np.column_stack([v,np.full((len(v),2),-1.)])
  a,b=ctx.buffer(v.astype('f').tobytes()),ctx.buffer(i.astype('u4').tobytes())
  if name in ("Guard","Spine","Flecks"):ctx.streams[name]=(a,v)
  geo.append((name,ctx.vertex_array(vp,[(a,'3f 3f 3f 4f 4f 2f','pt','norm','color','joint','wt','texCoord')],b),ctx.vertex_array(sp,[(a,'3f 24x 4f 4f 8x','pt','joint','wt')],b)))
 for name,v,i in meshes:add(name,v,i)
 v=np.zeros((4,17));v[:,0]=[-7,7,7,-7];v[:,2]=[-5.6,-5.6,6,6];v[:,1]=-.005;v[:,4]=1;v[:,13]=1
 add('Floor',v,np.array([0,1,2,0,2,3]))
def drawFrame(frame,d,cuts):
 c=cuts['frames'][frame]['camera'];e=np.array(c['eye']);p=np.array(c['target'])
 b=1/math.tan(math.radians(c['fov'])/2)
 projection=np.array([[b*H/W,0,0,0],[0,b,0,0],[0,0,-1.002,-.1001],[0,0,-1,0]])
 light=np.array([-.68,1.,.45])*5;sv=np.diag([1/3.8,1/3.,-1/10.,1.])@view(light+[0,1,0],np.array([0,1,0]))
 ctx.enable(gl.DEPTH_TEST)
 matrix=np.tile(np.eye(4),(32,1,1));blank=bytes_m(matrix)
 shadow.use();shadow.clear(depth=1);sp['vp'].write(bytes_m(sv));mats=[]
 for k,va,ss in geo[:-1]:
  m=d[k][frame].reshape(-1,4,4);matrix[:len(m)]=m;raw=bytes_m(matrix);mats.append(raw);sp['bones'].write(raw);ss.render()
 main.use();main.clear(0,0,0,30,depth=1)
 vp['vp'].write(bytes_m(projection@view(e,p)));vp['eye']=tuple(e);vp['svp'].write(bytes_m(sv));vp['depth']=1;vp['oak']=3;shadowmap.use(1)
 evt=min(cuts['events'],key=lambda a:abs(a['frame']-frame));delay=frame-evt['frame'];vp['hit']=tuple(evt['point']);vp['intensity']=0.75*math.exp(-.64*delay) if 0<=delay<7 and evt['kind'] in ['shield','parry','ram','body','finish'] else 0
 vp['mode']=0
 for (k,va,ss),raw in zip(geo,mats):vp['bones'].write(raw);va.render()
 vp['bones'].write(blank);vp['mode']=1;geo[-1][1].render()
 ctx.disable(gl.DEPTH_TEST);post.use();world.use(0)
 flat['t']=frame/30
 flat['shift']=float(np.clip((p[0]-e[0])*.044,-.145,.145)),float(np.clip((e[1]-p[1])*.060-.02,-.117,.104))
 quad.render(vertices=3)
 out=np.frombuffer(post.read(components=3),np.uint8).reshape(H,W,3)[::-1,:,::-1]
 return out
