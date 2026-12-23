"""Backward fall with continuous skeletal links and mesh-aware support, in metres.
The incoming clip supplies the blow and the first frames of the reaction. The
pelvis, heels and shoulders have separate impact times, then the head settles.
"""
from solve import kit,WORK,A,np,frame,Rot,Rx,Ry,Rz,Y,E,norm,unit,align,ik,xy,pulse,smooth,lerp,curve

def _turn(a,b,t):
    if t<=0:return a
    if t>=1:return b
    return Rot.from_rotvec(t*Rot.from_matrix(b@a.T).as_rotvec()).as_matrix()@a

def fix(k,d):
    if k not in ('ram','fort'):return
    pawn=k=='ram'
    key='BP' if pawn else 'BB'
    f,land=(59,77) if pawn else (165,185)
    m=d[key];B=np.load(WORK/'geometry'/(key+'.bones.npy'))
    v=kit(key)['v']
    # One support function per rigid part, including the current armour.
    pts=[v[v[:,9]==j,:3].astype(float) for j in range(19)]
    def height(j,R):
        return .002-float((pts[j]@R[1]).min()) if len(pts[j]) else 0.
    start=f+3
    H=m[start].copy()
    F=Ry(-89 if pawn else -94)
    down=F@Rx(-90)
    # Keep the incoming velocity in X, brake only when armour hits the floor.
    if pawn:
        path=[(start,*H[0,:3,3]),(65,1.54,1.015,-.23),(69,1.91,.95,-.257),
              (74,2.27,.53,-.25),(77,2.47,.17,-.23),(80,2.58,.215,-.22),
              (84,2.65,.17,-.217),(90,2.69,.17,-.215)]
    else:
        path=[(start,*H[0,:3,3]),(172,1.99,.795,.35),(177,2.21,.65,.31),
              (181,2.365,.46,.28),(185,2.496,.15,.24),(188,2.56,.193,.23),
              (192,2.605,.155,.22),(199,2.62,.155,.21)]
    track=curve(path,len(m))
    for t in range(start+1,len(m)):
        a=m[t]
        def ramp(first,last):
            return float(smooth((t-first)/(last-first)))
        delay=1 if pawn else 3
        u=ramp(start,land)
        w=ramp(start+2,land+delay)
        arm=ramp(start+1,land+delay+1)
        # Pivot through the hip socket. Back and helmet follow with lag.
        hip=track[t].copy()
        Q=_turn(H[0,:3,:3],down,u)
        R=_turn(H[1,:3,:3],down@Rx(-.8 if pawn else -1.15),w)@Rx(4.3*pulse(t,land+delay,land+delay+2,land+delay+6))
        skirt=_turn(H[11,:3,:3],down,u)
        sash=_turn(H[12,:3,:3],down@Rx(-7)@Rz(-13),u)
        waist=Q@B[1]
        hip[1]=max(hip[1],max(height(1,R),height(11,skirt))-waist[1],height(12,sash)-(Q@B[12])[1])
        a[0]=frame(Q,hip)
        a[1]=frame(R,hip+waist)
        a[11]=frame(skirt,xy(a[0],B[11]))
        a[12]=frame(sash,xy(a[0],B[12]))
        neck=xy(a[1],B[2])
        yaw=(23 if pawn else 36)*ramp(land-6,land+delay+8)
        def head(ang):return F@Rx(ang)@Ry(yaw)
        l,r=-130.,-65.
        for _ in range(12):
            s=(l+r)*.5
            if height(2,head(s))>neck[1]:l=s
            else:r=s
        nod=4*pulse(t,land+delay+2,land+delay+4,land+delay+8)
        a[2]=frame(_turn(H[2,:3,:3],head(r+nod),ramp(start+2,land+delay+2)),neck)
        # Knees always hinge forward. The soles roll back onto the heels.
        for ix,side in [(13,-1),(16,1)]:
            knee,foot=ix+1,ix+2
            o=xy(a[0],B[ix]);front=side==1
            end=land+(2 if pawn and front else -1)
            ufoot=ramp(start,end+5)
            toe=25 if front else 13
            ang=-99 if front else -84
            heel=_turn(H[foot,:3,:3],F@Rx(ang)@Ry(side*toe),ramp(start+1,end+3))
            length=norm(B[knee])+norm(B[foot])
            # Continue the heel velocity from the capture animation; no snap
            # back onto the floor in the middle of the launch.
            h0=H[foot,1,3]-height(foot,H[foot,:3,:3])
            if pawn:
                lift=(.38 if front else .52)*pulse(t,start-4,land-8,end)
                a0=(.38 if front else .52)*pulse(start,start-4,land-8,end)
                lift+=(h0-a0)*(1-ramp(start,land-8))
            else:
                lift=h0*(1-ramp(start,start+4))
            lift+=(.052 if front else .028)*pulse(t,end,end+2,end+5)
            y=height(foot,heel)+lift
            # Unequal splay and residual knee flexion at rest.
            z=.23 if front else -.165
            reach=length-(.009 if front else .043)
            dx=np.sqrt(max(.02,reach**2-z*z-(.17-y)**2))
            target=hip+F@[side*abs(B[ix,0])+z,0,dx]
            point=lerp(H[foot,:3,3],target,ufoot)
            point[1]=y
            pole=lerp(H[knee,:3,3]-H[ix,:3,3],F@[side*.20,.07+.93*ufoot,1.-ufoot],ramp(start,start+5))
            j,p=ik(o,point,pole,norm(B[knee]),norm(B[foot]))
            face=_turn(H[foot,:3,:3],down@Ry(9*side),ufoot)
            for part,beg,endv in [(ix,o,j),(knee,j,p)]:
                a[part]=frame(align(-face[:,1],endv-beg)@face,beg)
            a[foot]=frame(heel,p)
        # Place forearms at different angles. Roll the weapons with the hands.
        for ix,side in [(3,-1),(7,1)]:
            elbow,hand,obj=ix+1,ix+2,ix+3
            S=xy(a[1],B[ix]);right=ix==3
            if right:
                final=Ry(-193 if pawn else -201)@Rx(90+(2.56 if pawn else 4.8))
                glove=final@Rx(-39 if pawn else -56)
            else:
                final=F@Rx(-90)@Rz(-6)@Ry(42 if pawn else 0)
                glove=final
            item=_turn(H[obj,:3,:3],final,ramp(start,land+delay))
            glove=_turn(H[hand,:3,:3],glove,arm)
            # Maintain rigid grip offsets and keep both the pommel and
            # spear butt clear while their long axes rotate to horizontal.
            dr=glove@B[obj]

            h2=.069 if not right and not pawn else max(.078,max(height(obj,item),.081)-dr[1])
            # In final horizontal pose, bend each elbow to a distinct angle.
            def flatlink(beg,delta,length,h):
                y=h-beg[1]
                return beg+unit(F@delta)*np.sqrt(max(.0001,length*length-y*y))+Y*y
            floor2=h2
            h_elbow=max(.085 if right else (.078 if pawn else .074),S[1]-.099)
            h2=max(h2,h_elbow-.03)
            j=flatlink(S,[side*(.31 if right else .14),0,.09 if right else .28],norm(B[elbow]),h_elbow)
            P=flatlink(j,[side*(.25 if right else .22),0,-.195 if right else .26],norm(B[hand]),h2)
            to=lerp(S+H[hand,:3,3]-H[ix,:3,3],P,arm)
            to[1]=max(to[1],floor2)
            # IK bend pole follows the natural outward sweep.
            aim=lerp(H[elbow,:3,3]-H[ix,:3,3],j-S,arm)
            joint,wrist=ik(S,to,aim,norm(B[elbow]),norm(B[hand]))
            for part,beg,endv in [(ix,S,joint),(elbow,joint,wrist)]:
                ref=_turn(H[part,:3,:3],down,arm)
                a[part]=frame(align(-ref[:,1],endv-beg)@ref,beg)
            a[hand]=frame(glove,wrist)
            a[obj]=frame(item,wrist+dr)
        # The next pass centres the gauntlet on the grip. Its old wrist
        # matrix must not feed back into the position of the body.
        low=min(a[j,1,3]-height(j,a[j,:3,:3]) for j in range(1,19) if j not in (5,9) and len(pts[j]))
        if low<0:a[:,:3,3]-=Y*low

def cameras(k,c):
    """Reframe the longer supine silhouette through both final cuts."""
    if k not in ('fort','ram') or c.get('fallen_framing'):return c
    c['fallen_framing']=True
    for t,cue in enumerate(c['frames']):
        a=cue['camera']
        if k=='fort' and t>=172:
            if t<193:
                u=float(smooth((t-172)/12))
                a['target'][0]+=.42*u
                a['target'][1]-=.03*u
                a['eye'][2]+=.41*u
                a['eye'][1]+=.47*u
                a['fov']+=1.45*u
            else:
                u=float(smooth((t-193)/29))
                a['target'][0]+=.46
                a['target'][1]-=.02
                a['eye'][2]+=.69+.26*u
                a['eye'][1]+=.35
                a['fov']+=2.5
        if k=='ram' and 67<=t<109:
            u=float(smooth((t-67)/8))
            a['target'][0]+=.27*u
            a['eye'][2]+=.30*u
            a['eye'][1]+=.35*u
            a['fov']+=1.35*u
    return c
