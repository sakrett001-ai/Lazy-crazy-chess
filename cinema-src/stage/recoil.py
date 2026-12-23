"""Convert normal impulses to small additive angular displacements. Keep the feet planted."""
from solve import *
def recoil(k,d,events,hits=None):
 if k=='walk':return
 if hits is None:hits=json.loads((WORK/'duel_impulses.json').read_text())[k]
 for ev in events:
  f=ev['frame']
  if str(f) not in hits:continue
  hit=hits[str(f)];J=hit['impulse']
  assert hit['kind']==ev['kind']
  black=ev['kind']=='ram' or (ev['kind']=='finish' and k=='fort')
  key='BP' if k=='ram' else 'BB'
  lever=.40 if black else .28
  # Effective inertia of the torso and bracing arm. A thrust into armour
  # produces a smaller displacement than a direct shield charge.
  peak=min(.116, J*lever*.095/(18 if black else 2.65))
  ev.update(impulse_Ns=J,peak_pitch_deg=float(np.rad2deg(peak)))
  for j in range(f+1,min(f+10,len(d['Dawn']))):
   a=peak*pulse(j,f,f+3,f+10)
   if black:
    hip=d[key][j,0,:3,3]
    P=bind(rot(Z,-a),hip,hip)
    d[key][j,1:13]=P@d[key][j,1:13]
   else:
    hip=xy(d['Ivory'][j,0],bone[0])
    P=bind(rot(Z,a),hip,hip)
    for sl in [slice(1,10),slice(13,18)]:d['Ivory'][j,sl]=P@d['Ivory'][j,sl]
    for obj in ['Guard','glove','Dawn','roundgrip']:d[obj][j]=P@d[obj][j]
