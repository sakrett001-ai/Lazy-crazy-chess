"""Check the assembled hammer hand against the wrist, shoulder and head.
The distances are to joint-centred spheres, not full mesh collision tests.
Use after director.py and reprise.py, on the final pose caches.
"""
from motion import WORK, bone, xy, Y, X
from direct import projection
import numpy as np, json

def audit(name,d,c):
    face_near=0
    distances=[]
    mesh=np.load(WORK/'geometry/Dawn.npz')['v']
    verts=mesh[mesh[:,0]>.4,:3].astype(float)
    for i,(T,D,H) in enumerate(zip(d['Ivory'],d['Dawn'],d['glove'][:,0])):
        a=xy(T[14],bone[14]);el=xy(T[15],bone[15]);wr=xy(T[16],bone[16])
        face=xy(T[4],bone[4])+Y*.087
        head=verts@D[:3,:3].T+xy(D)
        shaft=D[:3,0]
        def ds(p):
            foot=xy(D)+np.clip((p-xy(D))@shaft,-.215,.48)*shaft
            return np.linalg.norm(foot-p)
        def dh(p):return np.sqrt(np.min(np.sum((head-p)**2,axis=1)))
        distances.append([ds(a),ds(el),ds(face),dh(a),dh(el),dh(face),
                          np.linalg.norm(wr-xy(H,[-.049,.101,0])),
                          np.linalg.norm(xy(H)-xy(D)),
                          np.linalg.norm(shaft-H[:3,0])])
        if name=='walk':
            proj=projection(c['frames'][i]['camera'])
            target=proj(face)
            screen=(proj(head)-target)*[16/9,1]
            size=np.linalg.norm((proj(face+Y*.09)-target)*[16/9,1])
            face_near+=int(np.min(np.sum(screen**2,axis=1))<size**2)
    dist=np.array(distances)
    lo,hi=dist.min(0),dist.max(0)
    assert (lo[:6]>[.145,.102,.128,.158,.12,.155]).all(),(name,lo)
    assert (hi[6:]<[.004,.00001,.00001]).all(),(name,hi)
    assert face_near==0,(name,face_near)
    stats=dict(frames=len(dist),shaft_shoulder_mm=lo[0],shaft_elbow_mm=lo[1],
               shaft_face_mm=lo[2],hammer_shoulder_mm=lo[3],
               hammer_elbow_mm=lo[4],hammer_face_mm=lo[5],
               max_wrist_error_mm=hi[6],max_grip_offset_mm=hi[7])
    if name=='walk':stats['face_occlusion_frames']=face_near
    return {k:(round(1000*v,3) if k.endswith('_mm') else v) for k,v in stats.items()}
if __name__=='__main__':
    clips=('walk','ram','fort','feint','fort2','feint2')
    diagnostics={k:audit(k,dict(np.load(WORK/(k+'.npz'))),json.loads((WORK/(k+'.json')).read_text())) for k in clips}
    print(json.dumps(diagnostics,indent=2))
