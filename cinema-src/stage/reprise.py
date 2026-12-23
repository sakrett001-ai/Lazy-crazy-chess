"""Two alternative entries. Rejoin the original exchange on a camera cut."""
import solve,impact,sys,os,subprocess
from director import *
from copy import deepcopy
from pathlib import Path
sys.path.insert(0,str(WORK.parent.parent/'sfx'))
import cues
def replace(head,tail,cut):
 if isinstance(head,str):return head+' '+' '.join(a for a in tail.split() if int(a.split(':')[0])>=cut)
 return head+[p for p in tail if (p[0] if isinstance(p,(tuple,list)) else p)>=cut]
def change(k):
 w,b,s,h,u,fs,gs=score(k)
 if k=='fort':
  # Rook crosses four metres, changes from a high swing into a bind.
  w=replace([[0,-3.24,.21,.86,11,-15,5],[7,-2.98,.14,.67,33,-16,4],[18,-1.94,.12,.74,22,6,5],[25,-1.37,.11,.80,8,-19,2],[31,-1.01,.05,.72,22,30,-6],[35,-1.17,.15,.66,4,12,-5]],w,43)
  b=replace([[0,1.37,.07,.90,1,5,5],[11,1.35,.08,.77,14,20,4],[19,1.50,.16,.68,4,-20,4],[25,1.08,.23,.77,12,-31,-4],[31,.79,.30,.68,23,27,-3],[35,.98,.11,.61,-8,-11,4]],b,43)
  s=replace('0:walkB 9:run 19:charge 26:wide 31:open 36:high',s,41)
  h=replace('0:rest 10:run 18:load 25:top 31:lock 35:side',h,39)
  u=replace('0:idle 11:high 20:low 26:riposte 31:beat 36:stun',u,43)
  fs=replace([4,14,24,31,37],fs,43);gs=replace([9,19,28,35],gs,43)
 else:
  # Flurry after a high parry: feint to the knees, jab at lower edge,
  # reverse and cut high. The second blocked cut forces a retreat.
  w=replace(w[:3]+[[33,-1.02,.05,.71,12,-36,-3],[42,-.93,.00,.82,17,22,-12],[47,-1.05,.00,.72,-4,10,-7],[55,-1.06,-.10,.68,8,-17,-7],[63,-1.05,-.07,.59,22,-20,-2],[68,-1.17,-.08,.65,7,-11,-16],[73,-1.15,-.09,.76,13,-18,-14],[77,-1.10,-.10,.79,16,-23,-5],[81,-1.34,-.16,.73,-13,-5,-4]],w,91)
  b=replace(b[:5]+[[36,1.17,.11,.77,12,-26,-6],[42,.81,.26,.79,18,23,4],[47,.96,.29,.71,-17,4,-2],[54,1.27,.10,.68,17,-24,0],[59,1.06,-.19,.61,23,-19,6],[63,.88,-.26,.53,33,28,4],[67,1.01,-.22,.67,6,-12,5],[72,1.07,-.15,.86,3,-26,2],[77,.85,-.17,.80,27,32,-4],[82,1.24,.08,.82,8,-9,-11]],b,91)
  s=replace('0:rest 14:run 29:rest 37:wide 42:open 51:high 59:low 63:wall 68:hit 73:charge 77:cover 81:hit',s,92)
  h=replace('0:guard 15:rest 27:load 36:aim 42:lock 48:flail 57:run 63:load 70:side 77:run 82:retreat',h,92)
  u=replace('0:line 7:low 15:run 26:back 34:wind 42:beat 47:displace 52:high 56:low 60:back 63:lunge 67:displace 72:wind 77:beat 82:riposte',u,91)
  fs=replace([14,25,37,45,54,64,72,81],fs,91);gs=replace([4,12,20,29,39,47,56,62,69,77,86],gs,91)
 return w,b,s,h,u,fs,gs
def main(k):
 out=k+'2';cut=40 if k=='fort' else 86
 n,ev=acts[k]
 if k=='fort':
  hits=[(3,'step',-.5),(7,'rush',-.44),(14,'step',-.4),(21,'fake',.26),(24,'step',-.19),(27,'swing',-.1),(31,'parry',0.),(36,'step',.13)]
  cams=[(0,[-4.08,.37,2.55,-2.79,1.05,.16,40],[-2.15,.94,2.67,-1.92,1.14,.14,39]),(16,[-.61,1.07,4.45,-.18,1.03,.06,35],[.72,.37,3.95,-.08,1.2,.06,40]),(26,[1.32,1.55,2.86,-.04,1.46,.16,32],[.19,.62,2.95,-.06,1.39,.11,32])]
 else:
  hits=ev[:5]+[(42,'parry',.08),(47,'step',.21),(51,'fake',.27),(56,'step',.25),(60,'slice',.15),(63,'shield',-.19),(68,'step',-.32),(73,'swing',.22),(77,'shield',-.22),(82,'step',-.34)]
  cams=[(0,[1.05,.55,4.86,1.25,1.04,.03,35],[1.17,1.40,4.23,.42,1.04,.04,37]),(24,[-.52,.35,3.82,.08,1.10,.12,41],[.42,.56,3.85,.00,1.05,.17,39]),(37,[-.47,1.49,2.73,-.16,1.56,.27,32],[.78,.97,2.97,-.01,1.51,.26,32]),(49,[1.17,2.79,3.40,.02,.96,.0,37],[-.38,1.21,3.29,-.12,.98,.0,35]),(68,[.03,.41,3.34,-.12,1.20,.04,38],[-1.53,.81,3.78,-.23,1.13,-.09,38])]
 acts[k]=n,replace(hits,ev,cut)
 blocks[k]=replace(cams,blocks[k],cut)
 solve.score=change
 d,_,_=make(k);e=apply(k,d)
 impact.OUT=WORK/'variations'
 hit=impact.test(k,d,e)
 recoil(k,d,e,hit)
 c=camera(k,e)
 # Retain the main body of the take bit-for-bit after the join.
 tail=dict(np.load(WORK/(k+'.npz')))
 for name in d:d[name][cut:]=tail[name][cut:]
 np.savez(WORK/(out+'.npz'),**d)
 (WORK/(out+'.json')).write_text(json.dumps(c,indent=1))
 (impact.OUT/(out+'-impulses.json')).write_text(json.dumps(hit,indent=2))
 (impact.OUT/(k+'.json')).write_text(json.dumps(c))
 sound=cues.render(k,impact.OUT,impact.OUT)
 (impact.OUT/(out+'-sound.json')).write_text(json.dumps(sound,indent=1))
 print(out,[(q['kind'],q.get('deviation_mm')) for q in e if q['frame']<cut and 'deviation_mm'in q])
if __name__=='__main__':
 for k in ['fort','feint']:main(k)
