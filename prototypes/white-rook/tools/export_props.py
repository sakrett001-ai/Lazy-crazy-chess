# Молот и щит белой ладьи в положении удержания (wr_hold_v2.blend) — отдельный GLB, вершины в осях модели.
import bpy,sys
src,out=sys.argv[-2],sys.argv[-1]
bpy.ops.wm.open_mainfile(filepath=src)
props=[o for o in bpy.data.objects if o.type=='MESH' and (o.name.startswith('hammer') or o.name.startswith('shield'))]
bpy.ops.object.select_all(action='DESELECT')
for o in props: o.hide_set(False); o.hide_viewport=False; o.select_set(True)
bpy.context.view_layer.objects.active=props[0]
mats=sorted({s.material.name for o in props for s in o.material_slots if s.material})
print('PROPS',len(props),'mats',mats,'verts',sum(len(o.data.vertices) for o in props))
bpy.ops.export_scene.gltf(filepath=out,use_selection=True,export_apply=True,export_yup=True,export_animations=False,export_skins=False,export_morph=False,export_extras=False,export_cameras=False,export_lights=False)
