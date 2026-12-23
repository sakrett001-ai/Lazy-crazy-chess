"""Pack the animated buffers into native Godot playback files. SI, Y up, 30 fps.
Run: python portable/build_stage.py   (optional --source, --sound, --out)
"""
from pathlib import Path
import argparse
import itertools
import wave
import json
import hashlib
import shutil
import numpy as np

ROOT=Path(__file__).resolve().parent
IN=ROOT.parent/'stage'/'work'
OUT=ROOT/'Godot'/'data'
SOUND=ROOT.parent/'sfx'
KEYS=['ram','fort','feint','walk']
LABELS=['Ладья против пешки','Ладья против слона','Слон против ладьи','Обычный ход']
FPS=30
def load_geometry(path):
    data=np.load(path, allow_pickle=False)
    v=np.array(data['v'],np.float64)
    i=np.array(data['i'],np.int64).reshape(-1,3)
    if v.shape[1]!=19 or i.min()<0 or i.max()>=len(v) or not np.isfinite(v).all():
        raise ValueError(f'Invalid geometry {path}')
    if abs(v[:,9:13]-v[:,9:13].round()).max()>1e-5 or v[:,9:13].min()<0:
        raise ValueError(f'Joint indices must be nonnegative integers {path}')
    if v[:,13:17].min() < -1e-5 or abs(v[:,13:17].sum(1)-1).max()>.001:
        raise ValueError(f'Weight sum invalid {path} {v[:,13:17].sum(1).min()}')
    v[:,13:17]/=v[:,13:17].sum(1,keepdims=True)
    v[:,9:13][v[:,13:17]==0]=0
    normals=v[:,3:6]
    missing=np.linalg.norm(normals,axis=1)<1e-8
    normals[missing]=[0.,1.,0.]
    normals/=np.linalg.norm(normals,axis=1,keepdims=True)
    v[:,6:9]=np.clip(v[:,6:9],0.,1.)
    return v,i

def split_matrices(A):
    """A = R diag(s) Q. Avoid an approximation when there is shear.
    Two independent local transforms are supplied in bind order.
    SVD signs are irrelevant at a frame, but choose the nearest proper
    signed permutation to make editable curves continuous across frames.
    """
    shape=A.shape[:-2]
    flat=A.reshape(-1,4,4)
    parent=flat.copy()
    child=np.broadcast_to(np.eye(4),flat.shape).copy()
    r=flat[:,:3,:3];g=r.transpose(0,2,1)@r
    mask=(abs(g[:,[0,0,1],[1,2,2]]).max(1)>1.e-6)|(np.linalg.det(r)<0.)
    if mask.any():
        u,d,vt=np.linalg.svd(r[mask])
        for f in (u,vt):
            ix=np.linalg.det(f)<0
            d[ix,2]*=-1
            if f is vt: f[ix,2,:]*=-1
            else: f[ix,:,2]*=-1
        # Keep the right-hand factor close to identity.
        perms=[]
        for perm in itertools.permutations(range(3)):
            for signs in itertools.product([-1,1],repeat=3):
                m=np.eye(3)[list(perm)]*signs
                if np.linalg.det(m)>0:perms.append(m)
        order=np.array(perms)
        choose=order[np.argmax(np.einsum('pji,nij->np',order,vt),axis=1)]
        child[mask,:3,:3]=choose@vt
        parent[mask,:3,:3]=r[mask]@child[mask,:3,:3].transpose(0,2,1)
    if np.min(np.abs(np.linalg.det(parent[:,:3,:3])))<1.e-10:
        raise ValueError("Singular channel, expected positive scales")
    assert np.max(abs(parent@child-flat))<1.e-8
    return parent.reshape(*shape,4,4),child.reshape(*shape,4,4)

def evaluate(track,v):
    result=np.zeros((len(track),len(v),3),float)
    for k in range(4):
        w=v[:,13+k]
        if w.max()<=0: continue
        t=track[:,v[:,9+k].astype(int),:3,:]
        result+=w[:,None]*(np.einsum('fnij,nj->fni',t[:,:,:,:3],v[:,:3])+t[:,:,:,3])
    return result

def save_mesh(tag,source,out):
    geo=source/'geometry'
    v,i=load_geometry(geo/(tag+'.npz'))
    meta={'vertices':len(v),'triangles':len(i),'parts':[]}
    texmask=(v[i,17] > -.5)
    if (texmask.max(1)!=texmask.min(1)).any():raise ValueError(f'Cross-material triangle on {tag}')
    if texmask.any():
        shutil.copyfile(geo/(tag+'.png'),out/(tag+'.png'))
    probe=np.unique(np.linspace(0,len(v)-1,12,dtype=int))
    mesh_file=out/(tag+'.meshbin')
    with mesh_file.open('wb') as f:
        for tex in (False,True):
            which=i[texmask[:,0]==tex]
            if not len(which):continue
            index,remap=np.unique(which.ravel(),return_inverse=True)
            a=v[index]
            srgb=np.where(a[:,6:9]<=.0031308,12.92*a[:,6:9],1.055*a[:,6:9]**(1./2.4)-.055)
            rgba=np.column_stack((srgb,np.ones(len(a))))
            # Godot front faces use the opposite winding from GL.
            ids=remap.reshape(-1,3)[:,[0,2,1]]
            for values,dtype in [(a[:,:3],'<f4'),(a[:,3:6],'<f4'),(rgba,'<f4'),
                                (a[:,17:19],'<f4'),(a[:,9:13],'<i4'),(a[:,13:17],'<f4'),(ids,'<i4')]:
                np.asarray(values,dtype=dtype).tofile(f)
            meta['parts'].append(dict(texture=tex,vertices=len(a),triangles=len(ids)))
    meta['max_joint']=int(v[:,9:13].max())
    meta['sha256']=hashlib.sha256(mesh_file.read_bytes()).hexdigest()
    meta['probe']=v[probe][:,[0,1,2,9,10,11,12,13,14,15,16]].tolist()
    return meta,v[probe]

def run(source=IN,sound=SOUND,out=OUT,keys=KEYS):
    source=Path(source);sound=Path(sound);out=Path(out)
    out.mkdir(exist_ok=True,parents=True)
    (out/'.gdignore').touch()
    stage={'fps':FPS,'actors':{},'clips':[]}
    probes={}
    paths={p.stem:p for p in (source/'geometry').glob('*.npz')}
    sky=source.parent/'art'/'dusk.png'
    if not sky.is_file():sky=IN.parent/'art'/'dusk.png'
    shutil.copyfile(sky,out/'sky.png')
    for name in keys:
        path=source/(name+'.npz')
        tracks=np.load(path,allow_pickle=False)
        info=json.loads(path.with_suffix('.json').read_text(encoding='utf8'))
        n=len(info['frames'])
        clip=dict(id=name,label=LABELS[KEYS.index(name)],frames=n,actors=[],events=info.get('events',[]),
                  cameras=[s['camera'] for s in info['frames']])
        blocks=[]
        corners=[]
        for k in sorted(set(paths)&set(tracks.files)):
            if k not in stage['actors']:
                stage['actors'][k],probes[k]=save_mesh(k,source,out)
            track=tracks[k].reshape(n,-1,4,4).astype(float)
            if not np.isfinite(track).all() or abs(track[...,3,:]-np.eye(4)[3]).max()>1.e-5:
                raise ValueError('Invalid transforms '+k)
            meta=stage['actors'][k]
            if 'bones' in meta and meta['bones']!=track.shape[1]:raise ValueError('Inconsistent bones '+k)
            meta['bones']=track.shape[1]
            if meta['max_joint']>=meta['bones']:raise ValueError('Missing bone matrix '+k)
            clip['actors'].append(k)
            A,B=split_matrices(track)
            blocks.extend([A[:,:,:3,:].reshape(n,-1),B[:,:,:3,:].reshape(n,-1)])
            probe=evaluate(track,probes[k])
            corners.append(probe)
            blocks.append(probe.reshape(n,-1))
        if not blocks: raise ValueError('No usable meshes for '+name)
        stream=np.concatenate(blocks,axis=1).astype('<f4')
        stream.tofile(out/(name+'.pose'))
        clip['stride']=stream.shape[1]
        clip['sha256']=hashlib.sha256(stream.tobytes()).hexdigest()
        points=np.concatenate(corners,axis=1)
        low=points.min(1);high=points.max(1)
        clip['focus']=((low+high)*.5).round(6).tolist()
        clip['span']=np.maximum(2.4,np.linalg.norm(high-low,axis=1)).round(6).tolist()
        clip['audio']=False
        wav=sound/(name+'.wav')
        if wav.is_file():
            with wave.open(str(wav)) as f:
                seconds=f.getnframes()/f.getframerate()
                if f.getsampwidth()!=2 or f.getnchannels() not in (1,2) or abs(n/FPS-seconds)>.04:
                    raise ValueError(f'Need 16-bit mono/stereo PCM for {n/FPS:.2f}s, got {seconds:.3f}s')
                clip['audio']=True
                clip['rate']=f.getframerate()
                clip['channels']=f.getnchannels()
                (out/(name+'.pcm')).write_bytes(f.readframes(f.getnframes()))
        stage['clips'].append(clip)
        print(name,n,clip['actors'],'sound',clip['audio'],'size',stream.nbytes)
    (out/'stage.json').write_text(json.dumps(stage,ensure_ascii=False,allow_nan=False,separators=(',',':')),encoding='utf8')

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--source',type=Path,default=IN)
    p.add_argument('--sound',type=Path,default=SOUND)
    p.add_argument('--out',type=Path,default=OUT)
    p.add_argument('--clips',nargs='+',choices=KEYS,default=KEYS)
    a=p.parse_args()
    run(a.source,a.sound,a.out,a.clips)
