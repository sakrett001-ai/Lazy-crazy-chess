"""Camera projection shared by trails and 3D camera tests."""
import numpy as np, math
def pos(A,p=(0,0,0)):
    return (A@np.r_[p,1])[...,:3]
def projection(c):
    e=np.array(c['eye'])
    z=e-np.array(c['target']);z/=np.linalg.norm(z)
    x=np.cross([0,1,0],z);x/=np.linalg.norm(x)
    y=np.cross(z,x)
    a=.5/math.tan(math.radians(c['fov'])*.5)
    return lambda p:np.array([.5,.5])+np.array([a*9/16,-a])*(((np.array(p)-e)@np.stack([x,y]).T)/np.expand_dims((e-np.array(p))@z,-1))
