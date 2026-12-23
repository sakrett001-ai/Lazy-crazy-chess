"""Convert the Ivory / Onyx rigs from Rooks-Grip-Lab/rise to the game pack.
Usage: python scripts/pack-rooks.py path/to/rise
The distributed pack is sufficient for builds. Requires numpy to reimport.
"""
from pathlib import Path
import json, sys, struct, gzip
import numpy as np

def actor(path, name):
    joints = json.loads((path/(name+'.bones')).read_text())
    assert len(joints)==21 and list(joints)[8::8]==['PalmL','PalmR']
    with np.load(path/(name+'.npz'),allow_pickle=False) as mesh:
        v = mesh['v']
        tri = mesh['i'].reshape(-1,3)
    # Original closed hands are separate connected components. Leave the cuffs.
    fixed = np.isin(v[:,11].astype(int),[8,16])
    assert (fixed[tri].any(1)==fixed[tri].all(1)).all()
    tri = tri[~fixed[tri].any(1)]
    remap, idx = np.unique(tri.ravel(),return_inverse=True)
    v = v[remap]
    assert np.isfinite(v).all() and (np.abs(v[:,:3])<3).all()
    assert np.allclose(v[:,15:19].sum(1),1)
    assert v[:,11:15].min()>=0 and v[:,11:15].max()<21
    # Position in tenths of a millimetre, normals as snorm8.
    # Store gamma-encoded albedo so darker colours retain tonal precision.
    pos = np.rint(v[:,:3]*10000).astype('<i2')
    normals = np.rint(v[:,3:6].clip(-1,1)*127).astype('i1')
    colors = np.rint(np.column_stack([np.sqrt(v[:,6:9]),v[:,9]]).clip(0,1)*255).astype('u1')
    bones = v[:,11:15].astype('u1')
    weights = np.rint(v[:,15:19]*255).astype('i2')
    weights[np.arange(len(v)),v[:,15:19].argmax(1)] += 255-weights.sum(1)
    assert weights.min()>=0 and weights.max()<=255
    # Difference coding, wrapping on unsigned overflow. Plane order compresses
    # constant weights and colours without changing topology.
    parts = [struct.pack('<II',len(v),len(tri)),np.array(list(joints.values()),dtype='<f4').tobytes()]
    for a in [pos,normals,colors,bones,weights.astype('u1'),idx.astype('<u4').reshape(-1,1)]:
        db = np.diff(a,axis=0,prepend=np.zeros_like(a[:1]))
        parts.append(db.view('u1').T.tobytes())
    print(name,len(v),'vertices',len(tri),'triangles')
    return b''.join(parts)

if __name__=='__main__':
    out = Path(__file__).resolve().parents[1]/'assets'/'rooks.bin.gz'
    out.parent.mkdir(exist_ok=True)
    packed = b'LC07'+b''.join(actor(Path(sys.argv[1]),k) for k in ('Ivory','Onyx'))
    out.write_bytes(gzip.compress(packed,compresslevel=7,mtime=0))
    print(len(packed),'bytes,',out.stat().st_size,'compressed')
