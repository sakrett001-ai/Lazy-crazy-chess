"""Rebuild both cinematic opponents from the original compact mesh buffers."""
from pathlib import Path
import numpy as np
import atelier
import gauntlet

ROOT = Path(__file__).resolve().parent


def prepare(key):
    with np.load(ROOT / 'stock' / f'{key}.npz', allow_pickle=False) as raw:
        v, i = atelier.enhance(key, raw['v'], raw['i'])
    v, i = gauntlet.enhance(key, v, i)
    v = np.asarray(v, dtype='<f4')
    i = np.asarray(i, dtype='<i4').reshape(-1, 3)
    if (v.ndim != 2 or v.shape[1] != 19 or not np.isfinite(v).all()
            or not i.size or i.min() < 0 or i.max() >= len(v)):
        raise ValueError(f'Invalid mesh for {key}')
    output = ROOT / 'work' / 'geometry' / f'{key}.npz'
    output.parent.mkdir(exist_ok=True, parents=True)
    np.savez_compressed(output, v=v, i=i)
    print(f'{key}  {len(v)} vertices, {len(i)} triangles')


if __name__ == '__main__':
    for opponent in ('BB', 'BP'):
        prepare(opponent)
