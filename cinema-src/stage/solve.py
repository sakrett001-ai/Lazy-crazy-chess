from bouts import *
from functools import lru_cache
@lru_cache(None)
def kit(name):return dict(np.load(WORK/'geometry'/(name+'.npz')))
def minimum(k,m):
 a=kit(k)['v']
 if m.ndim==2:return np.min(a[:,:3]@m[1,:3]+m[1,3])
 idx=a[:,9].astype(int)
 return np.min(np.sum(m[idx,1,:3]*a[:,:3],1)+m[idx,1,3])
def make(k):
 n=acts[k][0]
 w,b,s,h,u,fs,gs=score(k)
 W=curve(w,n)
 if k=='walk':
  W[:,2]+=.029*np.cos((np.arange(n)-15)*np.pi/9)
  W[:,4]=np.cos((np.arange(n)-5)*np.pi/18)*11
  W[:,1]=np.sin(np.arange(n)*np.pi/18)*.036
 S=stamp(s,n,sh);M=stamp(h,n,hammer)
 for e in events(k):
  if e['kind']=='shield':
   f=e['frame'];W[:,0]-=A([pulse(j,f-17,f,f+12)*(.29 if k=='ram' else .18) for j in range(n)])
 feet=anchors(W,90,True,1,k=='walk',fs)
 key='BP' if k=='ram' else 'BB'
 if b is not None:
  O=curve(b,n);cmd=stamp(u,n,sword)
  bind0=np.load(WORK/'geometry'/(key+'.bones.npy'))
  for e in events(k):
   f=e['frame'];a=e['kind'];ts=np.arange(n)
   def adjust(off,x,z):
    q=A([pulse(i,f-x,f,f+z) for i in ts])
    O[:,:2]+=q[:,None]*off
   if a=='shield':adjust([.46 if k=='ram' else (.20 if f==170 else .37),0],15,12)
   elif a=='ram':adjust([-.10 if k=='ram' else -.073,0],7,4)
   elif a=='fake':adjust([.24,.0],8,6)
   elif a=='body':adjust([.15,.15],7,10)
   elif a=='finish' and k=='feint':adjust([.18,.14],9,11)
   elif a=='finish' and k=='fort':adjust([.18,.13],13,6)
   elif a=='parry' and k!='ram':adjust([.1,.09],7,6)
   elif a=='dodge' and f<100:adjust([-.08,.35],6,6)
  legs=anchors(O,-90,False,1.12,False,gs)
  if key=='BP':
   for a,bx in legs:a[:,1]+=curve([(59,0),(65,.32),(70,.42),(76,.09),(80,.16),(90,0)],n)[:,0]
 frames=[]
 for i in range(n):
  row=rook_base(i,W[i],feet,S[i],M[i])
  if k!='walk':
   B=other(i,key,bind0,O[i],legs,cmd[i]);row[key]=B
  frames.append(row)
 d={s:np.stack([v[s] for v in frames])for s in frames[0]}
 return d,W,None if k=='walk' else O
def stats(k,d):
 if k=='walk':return
 key='BP' if k=='ram' else 'BB'
 for ev in events(k):
  f=ev['frame'];e=ev['kind']
  if e not in ['ram','body','parry','shield','finish','dodge','fake']:continue
  a=d[key][f]
  T=d['Guard'][f];G=xy(T);q=xy(d['Ivory'][f,2],bone[2]);b=xy(a[1],[0,.09,0])
  s=xy(a[6],[0,1.011 if key=='BB' else 1.42,0]);m=xy(d['Dawn'][f],[.586,0,0])
  print(f,e,'b',np.round(b,2),'M→b',(m-b).round(2),'B in shield',xy(np.linalg.inv(T),b).round(2),'sword→w',(s-q).round(2),'tip in shield',xy(np.linalg.inv(T),s).round(2))
 for o in ['Guard','Dawn',key]:
  v=kit(o)['v'];idx=v[:,9].astype(int)
  if o in ['Dawn','Guard']:
   y=(d[o][:,1,:3]@v[:,:3].T+d[o][:,1,3,None]).min(1)
  else:y=np.array([minimum(o,m) for m in d[o]])
  print(o,'floor', round(y.min(),3),y.argmin(),len(y[y<-.02]),'end',round(y[-1],3))
if __name__=='__main__':
 for k in acts:
  d,W,O=make(k);stats(k,d);np.savez(WORK/(k+'-temp.npz'),**d)
