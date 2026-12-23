from solve import *
import sys,cv2,os
sys.path.insert(0,str(WORK.parent/'art'))
import render as r
def register(d):
 def read():
  for k in d:
   obj=kit(k);v,i=obj['v'],obj['i']
   if k in ['BB','BP']:
    oak=cv2.imread(str(WORK/'geometry'/(k+'.png')))
    tex=r.ctx.texture((oak.shape[1],oak.shape[0]),3,oak[:,:,::-1].tobytes());tex.repeat_x=tex.repeat_y=False;tex.build_mipmaps();tex.use(3);r.ctx._oak=tex
   yield k,v,i
 r.setup(read())
def static(k,d):
 n=len(d['Dawn']);f=[]
 for j in range(n):
  t=(d['Ivory'][j,0]@np.r_[bone[0],1])[0];p=t if k=='walk' else .5*(t+d[('BP' if k=='ram' else 'BB')][j,0,0,3])
  f.append({'camera':dict(eye=[p+.4,1.28,4.28],target=[p,1.05,.12],fov=35.)})
 return dict(frames=f,events=events(k))
if __name__=='__main__':
 k=sys.argv[1];test=sys.argv[2]=='test';mode=sys.argv[2]
 d=dict(np.load(WORK/(k+('-temp' if test else '')+'.npz')));register(d)
 cuts=static(k,d) if test else json.loads((WORK/(k+'.json')).read_text())
 out=WORK/(k+mode);out.mkdir(exist_ok=True)
 inds=list(map(int,sys.argv[3:])) if mode!='frames' else range(*map(int,sys.argv[3:]))
 for i in inds:
  img=r.drawFrame(i,d,cuts)
  if mode not in ['test','raw']:
   from flair import paint
   img=paint(img.copy(),i,d,cuts)
  if mode=='frames':img=cv2.resize(img,(1280,720),interpolation=cv2.INTER_AREA)
  assert cv2.imwrite(str(out/('%03d.png'%i)),img,[cv2.IMWRITE_PNG_COMPRESSION,1])
  if i%50==0:print(i,flush=True)
