"""Rigid enarmes: the hand and the padded brace are solved as two constraints on the forearm."""
from pathlib import Path
import json
import numpy as np
root=Path(__file__).resolve().parent
bones={'Ivory':np.array(list(json.loads((root/'rig/release/rise/Ivory.bones').read_text()).values()))}
U=np.array([-.78,np.sqrt(1-.78**2),0])
P=np.array([U[1],.78,0])
Z=np.array([.0,.0,1.])
# Uniform coordinates on the inside face. H grip, W wrist, B centre of forearm band.
H=np.array([-.095,.218,-.179]);W=H-.054*P-.098*U; B=W-.200*U
G=np.stack([P,-U,-Z],axis=1)
def frame(M,t):
 a=np.eye(4);a[:3,:3]=M;a[:3,3]=t;return a
def elbow_local(name):
 n=bones[name]
 return W-U*np.linalg.norm(n[7]-n[8])
