# Поза из pose_<name>.blend: кватернионы позы костей (оси кости Blender), головы костей в мире, значения корректирующих форм.
import bpy,sys,json
src,out=sys.argv[-2],sys.argv[-1]
bpy.ops.wm.open_mainfile(filepath=src)
bpy.context.view_layer.update()
arm=bpy.data.objects['rook_rig']
pose={}
for pb in arm.pose.bones:
    if pb.rotation_mode!='QUATERNION': q=pb.matrix_basis.to_quaternion()
    else: q=pb.rotation_quaternion
    l=pb.location
    if abs(q.w-1)>1e-7 or l.length>1e-7: pose[pb.name]={'q':[q.w,q.x,q.y,q.z],'loc':list(l)}
heads={pb.name:list(arm.matrix_world@pb.head) for pb in arm.pose.bones}
dg=bpy.context.evaluated_depsgraph_get()
keys={}
for o in bpy.data.objects:
    if o.type=='MESH' and o.data.shape_keys:
        oe=o.evaluated_get(dg)
        for kb in o.data.shape_keys.key_blocks:
            if kb.name.startswith('corr'): keys.setdefault(kb.name,{})[o.name]=round(kb.value,5)
json.dump({'pose':pose,'heads':heads,'keys':keys,'modes':sorted({pb.rotation_mode for pb in arm.pose.bones})},open(out,'w'))
print('POSE',len(pose),'keys',{k:list(v.values())[0] for k,v in keys.items()})
