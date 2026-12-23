"""Self-contained Blender edit with four fight/approach clips and packed soundtrack.
Run with Blender 4.3.2 in background:
blender -b --factory-startup -t 4 --python-exit-code 1 -P portable/import_duels.py
"""
from pathlib import Path
import sys,json,math,hashlib
import bpy
from mathutils import Matrix
import numpy as np
ROOT=Path(__file__).resolve().parent
sys.path.insert(0,str(ROOT))
sys.dont_write_bytecode=True
from build_stage import load_geometry,split_matrices,evaluate,IN,SOUND,FPS,KEYS,LABELS
WORK=IN
SFX=SOUND
OUT=ROOT
FILE=OUT/'Duels.blend'
B=np.array([[1.,0.,0.,0.],[0.,0.,-1.,0.],[0.,1.,0.,0.],[0.,0.,0.,1.]])
C=B[:3,:3]
LINEAR=bpy.types.Keyframe.bl_rna.properties['interpolation'].enum_items['LINEAR'].value
HOLD=bpy.types.Keyframe.bl_rna.properties['interpolation'].enum_items['CONSTANT'].value
chapters=[]
paths={p.stem:p for p in (WORK/'geometry').glob('*.npz')}
all_keys=[]
length=0
for name in ['walk','ram','fort','feint']:
    info=json.loads((WORK/(name+'.json')).read_text())
    num=len(info['frames'])
    data=np.load(WORK/(name+'.npz'),allow_pickle=False)
    channels={k:data[k].reshape(num,-1,4,4).astype('d') for k in data.files if k in paths}
    all_keys+=list(channels)
    chapters.append(dict(id=name,title=LABELS[KEYS.index(name)],start=length+1,end=length+num,
                         cameras=[v['camera'] for v in info['frames']],events=info['events'],channels=channels))
    length+=num
times=np.arange(1,length+1,dtype='f')
def begin(ob,title):
    action=bpy.data.actions.new(title)
    ob.animation_data_create().action=action
    return action
def curves(action,group,path,values,t=times,kind=LINEAR):
    a=np.asarray(values,dtype='f').reshape(len(t),-1)
    key=np.empty((len(a),2),dtype='f')
    key[:,0]=t
    interp=np.full(len(a),kind,dtype='i')
    for index in range(a.shape[1]):
        curve=action.fcurves.new(path,index=index,action_group=group)
        points=curve.keyframe_points
        points.add(len(a))
        key[:,1]=a[:,index]
        points.foreach_set('co',key.ravel())
        points.foreach_set('interpolation',interp)
        curve.update()
def quats(R):
    x=np.array([tuple(Matrix(y).to_quaternion()) for y in R])
    x*=np.cumprod(np.r_[1.,np.where((x[:-1]*x[1:]).sum(1)<0.,-1.,1.)])[:,None]
    return x
def trs(action,tag,track,path='',step=False):
    rot=track[:,:3,:3].copy();scale=np.linalg.norm(rot,axis=1)
    scale[np.linalg.det(rot)<0,2]*=-1
    rot/=scale[:,None,:]
    assert np.abs((rot.transpose(0,2,1)@rot)-np.eye(3)).max()<2.e-5
    mode=HOLD if step else LINEAR
    curves(action,tag,path+'location',track[:,:3,3],kind=mode)
    curves(action,tag,path+'rotation_quaternion',quats(rot),kind=mode)
    curves(action,tag,path+'scale',scale,kind=mode)
def obj(name,data,coll):
    item=bpy.data.objects.new(name,data)
    coll.objects.link(item)
    return item
def mesh(name,p,f):
    data=bpy.data.meshes.new(name)
    data.vertices.add(len(p))
    data.vertices.foreach_set('co',np.ascontiguousarray(p,'f').ravel())
    data.loops.add(f.size)
    data.loops.foreach_set('vertex_index',np.ascontiguousarray(f,'i').ravel())
    data.polygons.add(len(f))
    data.polygons.foreach_set('loop_start',np.arange(0,f.size,3,dtype='i'))
    data.update()
    return data
def uv_layer(data,uv):
    layer=data.uv_layers.new()
    layer.data.foreach_set('uv',np.ascontiguousarray(uv,'f').ravel())
def picture(path):
    if not path.is_file():raise ValueError(path)
    tex=bpy.data.images.load(str(path),check_existing=True)
    tex.pack()
    return tex
def sample_for_solid(texture,uv):
    # Raw byte PNG channels in Blender are exposed as normalized sRGB.
    w,h=texture.size
    pixels=np.empty(w*h*4,'f')
    texture.pixels.foreach_get(pixels)
    x,y=np.rint(np.clip(uv,0.,1.)*[w-1,h-1]).astype(int).T
    rgb=pixels.reshape(h,w,4)[y,x,:3]
    return np.where(rgb<=.04045,rgb/12.92,((rgb+.055)/1.055)**2.4)
def vertex_display(data,rgb):
    attr=data.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='POINT')
    attr.data.foreach_set('color',np.column_stack([rgb,np.ones(len(rgb))]).astype('f').ravel())
    data.color_attributes.active_color_index=0
    data.color_attributes.render_color_index=0
def material(name,label,texture_path=None):
    mat=bpy.data.materials.new(name+label)
    mat.use_nodes=True;nt=mat.node_tree
    bs=nt.nodes['Principled BSDF']
    bs.inputs['Metallic'].default_value=.04 if texture_path else .25
    bs.inputs['Roughness'].default_value=.55 if texture_path else .36
    if texture_path:
        src=nt.nodes.new('ShaderNodeTexImage')
        src.image=picture(texture_path)
        src.extension='EXTEND'
    else:
        src=nt.nodes.new('ShaderNodeVertexColor')
        src.layer_name='Color'
    src.location=(-625,420)
    nt.links.new(src.outputs['Color'],bs.inputs['Base Color'])
    return mat
def mannequin(name,coll):
    v,f=load_geometry(paths[name])
    data=mesh(name,v[:,:3]@C.T,f)
    data.polygons.foreach_set('use_smooth',np.ones(len(f),bool))
    data.normals_split_custom_set_from_vertices((v[:,3:6]@C.T).tolist())
    rgb=v[:,6:9].copy()
    data.materials.append(material(name,' • металл и ткань'))
    textured=v[f[:,0],17]>-.5
    if textured.any():
        data.materials.append(material(name,' • роспись',WORK/'geometry'/(name+'.png')))
        data.polygons.foreach_set('material_index',textured.astype('i'))
        uv=v[:,17:19].copy();uv[:,1]=1.-uv[:,1]
        uv_layer(data,uv[f.ravel()])
        active=uv[:,0]>-.5
        texture=next(n.image for n in data.materials[1].node_tree.nodes if n.type=='TEX_IMAGE')
        rgb[active]=sample_for_solid(texture,uv[active])
    vertex_display(data,rgb)
    data.update()
    actor=obj(name,data,coll)
    use=[c for c in chapters if name in c['channels']]
    frames=[x['channels'][name] if name in x['channels'] else np.broadcast_to(use[0]['channels'][name][0],(len(x['cameras']),)+use[0]['channels'][name].shape[1:]) for x in chapters]
    M=np.concatenate(frames)
    inactive=np.concatenate([np.full(len(c['cameras']),float(name not in c['channels'])) for c in chapters])
    A,B2=split_matrices(B@M@B.T)
    if len(use)!=len(chapters):
        action=begin(actor,'Видимость • '+name)
        curves(action,name,'hide_viewport',inactive,kind=HOLD)
        curves(action,name,'hide_render',inactive,kind=HOLD)
    arm=bpy.data.armatures.new(name+' • привязки')
    rig=obj(name+' • риг',arm,coll)
    rig.show_in_front=False
    arm.display_type='STICK'
    rig.hide_render=True
    bpy.context.view_layer.objects.active=rig
    rig.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    helper=abs(B2-np.eye(4)).max(axis=(0,2,3))>1e-6
    for j in range(M.shape[1]):
        parent=None
        if helper[j]:
            parent=arm.edit_bones.new('axis_%02d'%j)
            parent.head=(0.,0.,0.);parent.tail=(0.,.08,0.)
            parent.use_deform=False
        b=arm.edit_bones.new('bind_%02d'%j)
        b.head=(0.,0.,0.);b.tail=(0.,.08,0.)
        if parent:b.parent=parent
    bpy.ops.object.mode_set(mode='OBJECT')
    rig.select_set(False)
    action=begin(rig,'Движение • '+name)
    for j in range(M.shape[1]):
        items=[('bind_%02d'%j,A[:,j])]
        if helper[j]:
            items=[('axis_%02d'%j,A[:,j]),('bind_%02d'%j,B2[:,j])]
        for tag,samples in items:
            rig.pose.bones[tag].rotation_mode='QUATERNION'
            trs(action,tag,samples,f'pose.bones["{tag}"].')
        group=actor.vertex_groups.new(name='bind_%02d'%j)
        weights=np.where(v[:,9:13]==j,v[:,13:17],0.).sum(1)
        full=np.flatnonzero(weights>.9999999)
        if len(full):group.add(full.tolist(),1.,'REPLACE')
        for idx in np.flatnonzero((weights>0)&(weights<=.9999999)):
            group.add([int(idx)],float(weights[idx]),'REPLACE')
    mod=actor.modifiers.new('Привязка','ARMATURE')
    mod.object=rig
    mod.use_deform_preserve_volume=False
    rig.hide_set(True)
    return actor

def stage(scene,coll):
    # Camera plane is attached to the lens, so the two-dimensional sky remains beyond the 3D arena.
    lens=bpy.data.cameras.new('Камера')
    lens.sensor_fit='HORIZONTAL'
    lens.sensor_width=36.
    lens.clip_start=.045;lens.clip_end=95.
    camera=obj('Монтажная камера',lens,coll)
    scene.camera=camera;camera.rotation_mode='QUATERNION'
    angles=[];matrices=[]
    for ch in chapters:
        for shot in ch['cameras']:
            eye=C@shot['eye'];dst=C@shot['target'];angles.append(float(shot['fov']))
            f=eye-dst;f/=np.linalg.norm(f)
            x=np.cross([0,0,1],f);x/=np.linalg.norm(x)
            m=np.eye(4);m[:3,:3]=np.stack([x,np.cross(f,x),f],axis=1);m[:3,3]=eye
            matrices.append(m)
    trs(begin(camera,'Ракурсы'),'Ракурсы',np.stack(matrices),step=True)
    h=np.tan(np.radians(angles)*.5)
    curves(begin(lens,'Фокус'),'Фокус','lens',18.*9./16./h,kind=HOLD)
    face=np.array([[0,1,2],[0,2,3]])
    vertices=np.array([[-1.,-1.,0.],[1.,-1.,0.],[1.,1.,0.],[-1.,1.,0.]])
    # Coarse colour samples keep the sunset visible in Solid mode before render.
    columns,rows=145,82
    x,y=np.meshgrid(np.linspace(0.,1.,columns),np.linspace(0.,1.,rows))
    sky_uv=np.column_stack([x.ravel(),y.ravel()])
    sky_p=np.column_stack([2.*sky_uv-1.,np.zeros(len(sky_uv))])
    i=np.arange(len(sky_uv)).reshape(rows,columns)[:-1,:-1].ravel()
    sky_indices=np.array([[0,1,columns+1],[0,columns+1,columns]])
    sky_f=(i[:,None,None]+sky_indices).reshape(-1,3)
    skymesh=mesh('Небо',sky_p,sky_f)
    mat=bpy.data.materials.new('Вечер')
    mat.use_nodes=True;nt=mat.node_tree;nt.nodes.clear()
    out=nt.nodes.new('ShaderNodeOutputMaterial')
    sky=nt.nodes.new('ShaderNodeTexImage');sky.image=picture(IN.parent/'art'/'dusk.png')
    sky.location=(-590,80)
    em=nt.nodes.new('ShaderNodeEmission');em.location=(-290,64)
    nt.links.new(sky.outputs['Color'],em.inputs['Color'])
    nt.links.new(em.outputs[0],out.inputs['Surface'])
    uv_layer(skymesh,sky_uv[sky_f.ravel()])
    vertex_display(skymesh,sample_for_solid(sky.image,sky_uv))
    skymesh.materials.append(mat)
    skyobj=obj('Горизонт',skymesh,coll)
    skyobj.parent=camera;skyobj.location.z=-51.
    for attr in ['diffuse','glossy','transmission','volume_scatter','shadow']:
        setattr(skyobj,'visible_'+attr,False)
    curves(begin(skyobj,'Горизонт'),'Проекция','scale',np.column_stack([h*51.5*16/9,h*51.5,np.ones(length)]),kind=HOLD)
    squares=np.array([(i,j) for i in range(-4,4) for j in range(-4,4)])
    centers=np.column_stack([squares[:,0]*1.42,-squares[:,1]*1.42,-.004+np.zeros(len(squares))])
    pattern=mesh('Доска',(vertices*.704+centers[:,None,:]).reshape(-1,3),(face+4*np.arange(len(squares))[:,None,None]).reshape(-1,3))
    for tint in [(.029,.033,.078,1.),(.107,.106,.152,1.)]:
        m=bpy.data.materials.new('Поле')
        m.use_nodes=True;m.diffuse_color=tint
        bs=m.node_tree.nodes['Principled BSDF']
        bs.inputs['Base Color'].default_value=tint
        bs.inputs['Roughness'].default_value=.84
        bs.inputs['Metallic'].default_value=.04
        bs.inputs['Specular IOR Level'].default_value=.08
        pattern.materials.append(m)
    pattern.polygons.foreach_set('material_index',np.repeat(squares.sum(1)%2,2).astype('i'))
    tile_colors=np.array([list(x.diffuse_color)[:3] for x in pattern.materials])
    vertex_display(pattern,np.repeat(tile_colors[squares.sum(1)%2],4,axis=0))
    obj('Доска',pattern,coll)
    for idx,(eye,hue,power) in enumerate([((-3.5,-3.,5.),(1.,.69,.43),3.9),((1.5,4.,2.),(.47,.66,1.),2.4),((1.5,-3.,1.6),(.82,.91,1.),1.17)]):
        light=bpy.data.lights.new('Солнце','SUN')
        light.color=hue;light.energy=power;light.angle=.17
        n=obj('Свет '+str(idx+1),light,coll)
        n.location=eye;n.rotation_euler=n.location.to_track_quat('Z','Y').to_euler()
    scene.world=bpy.data.worlds.new('Мир')
    scene.world.color=(.25,.30,.44)

def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    scene.name='Живые шахматы'
    scene.frame_start=1;scene.frame_end=length
    scene.render.fps=FPS
    scene.render.resolution_x=1280;scene.render.resolution_y=720;scene.render.resolution_percentage=100
    scene.render.engine='CYCLES';scene.cycles.samples=32;scene.cycles.use_denoising=False
    scene.cycles.max_bounces=3;scene.cycles.sample_clamp_indirect=1.6
    scene.cycles.sample_clamp_direct=4.
    scene.view_settings.view_transform='Standard'
    scene.sync_mode='AUDIO_SYNC'
    collection=bpy.data.collections.new('Фигуры')
    scene.collection.children.link(collection)
    for name in sorted(set(all_keys)):
        mannequin(name,collection)
    props=bpy.data.collections.new('Подмостки')
    scene.collection.children.link(props)
    stage(scene,props)
    sq=scene.sequence_editor_create()
    scene.render.use_sequencer=False
    tag={'shield':'Блок','ram':'Таран','parry':'Парирование','finish':'Решающий удар','body':'В корпус','dodge':'Уклонение','fake':'Финт'}
    for ch in chapters:
        scene.timeline_markers.new(ch['title'],frame=ch['start'])
        for e in ch['events']:
            if e.get('kind') in tag:
                label=tag[e['kind']]
                if 'impulse_Ns' in e:
                    label+=(' %.1f Н·с'%float(e['impulse_Ns'])).replace('.',',')
                scene.timeline_markers.new(label,frame=int(e['frame'])+ch['start'])
        wav=SFX/(ch['id']+'.wav')
        if wav.is_file():
            sq.sequences.new_sound(ch['title'],str(wav),1,ch['start'])
    bpy.ops.file.pack_all()
    opening=next((int(e['frame']) for e in chapters[2]['events'] if e['kind']=='ram'),0)
    scene.frame_set(chapters[2]['start']+opening)
    for area in bpy.context.screen.areas:
        if area.type=='VIEW_3D':
            area.spaces.active.region_3d.view_perspective='CAMERA'
            area.spaces.active.overlay.show_overlays=False
            area.spaces.active.shading.color_type='VERTEX'
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(FILE),compress=True)

def verify():
    bpy.ops.wm.open_mainfile(filepath=str(FILE))
    scene=bpy.context.scene
    assert scene.frame_end==length
    packed=sum(1 for i in bpy.data.images if i.packed_file)
    audio=sum(1 for a in bpy.data.sounds if a.packed_file)
    assert packed>=3 and audio==sum((SFX/(ch['id']+'.wav')).is_file() for ch in chapters)
    result={'blender':bpy.app.version_string,'frames':length,'fps':scene.render.fps,'packed_images':packed,'packed_wav':audio,'clips':[]}
    geometry={k:load_geometry(paths[k])[0] for k in set(all_keys)}
    for ch in chapters:
        rows=sorted(set([ch['start'],ch['end'],(ch['start']+ch['end'])//2]+[ch['start']+int(e['frame']) for e in ch['events'] if e.get('kind') in ('ram','body','shield','parry','finish')]))
        rows=sorted(set(rows+[ch['start']+int(e['frame'])+3 for e in ch['events'] if 'impulse_Ns' in e]))
        peak=0;count=0
        for f in rows:
            scene.frame_set(f)
            deps=bpy.context.evaluated_depsgraph_get()
            ix=f-ch['start']
            for key in geometry:
                actor=bpy.data.objects[key]
                assert actor.hide_render==(key not in ch['channels']),(key,f,'visibility')
                if actor.hide_render:continue
                evaluated=actor.evaluated_get(deps)
                verts=np.empty((len(geometry[key]),3),'f')
                evaluated.data.vertices.foreach_get('co',verts.ravel())
                expected=evaluate(ch['channels'][key][ix:ix+1],geometry[key])[0]@C.T
                err=np.max(np.linalg.norm(verts-expected,axis=1))
                count+=len(verts);peak=max(peak,err)
                assert err<.00008,(key,f,err)
            cam=scene.camera;src=ch['cameras'][ix]
            assert np.max(np.abs(np.array(cam.matrix_world.translation)-C@src['eye']))<.0001
            vfov=np.degrees(2.*np.arctan(18.*9./16./cam.data.lens))
            assert abs(vfov-src['fov'])<.001
        result['clips'].append(dict(id=ch['id'],start=ch['start'],end=ch['end'],samples=rows,max_position_error_mm=peak*1000,vertices=count))
    result.update(ok=True,sha256=hashlib.sha256(FILE.read_bytes()).hexdigest())
    (OUT/'blender-check.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
    print(json.dumps(result))
if '--verify' not in sys.argv:build()
verify()
