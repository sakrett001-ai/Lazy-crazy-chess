extends Node3D

const Rig=preload("res://rig.gd")
const FPS:=30
const RATE:=[1.,.5,.25]
const CONTACT:=["parry","shield","ram","body","finish"]
const TAGS:={"shield":"Блок","parry":"Парирование","ram":"Таран щитом","body":"В корпус","finish":"Решающий удар","fall":"Падение","fake":"Финт","dodge":"Уклонение","rush":"Разгон"}
const VIEWS:=["Монтаж","Общий план","Сверху","Обратная сторона"]
const BASE:="res://data/"
var view:=0
var seq:=0
var frame:=-1
var head:=0.
var rate:=0
var playing:=false
var sound_enabled:=DisplayServer.get_name()!="headless"
var autoplay:=true
var started:=false
var camera:=Camera3D.new()
var audio:=AudioStreamPlayer.new()
var flash:=OmniLight3D.new()
var hud:=CanvasLayer.new()
var guide:=Label.new()
var detail:=Label.new()
var title:=Label.new()
var assets:={}
var shots:Array
var clip:Dictionary
var track:PackedFloat32Array
var visible_parts:=[]
var ray_nodes:=[]
var shade:=QuadMesh.new()
var moments:=[]
var wide_center:Vector3
var wide_radius:float
var len_frames:int
var orbiting:=false
var orbit_angle:=.0
var orbit_elevation:=.21
var orbit_zoom:=1.
func vec(v:Array)->Vector3:
	return Vector3(v[0],v[1],v[2])

func lamp(at:Vector3,tint:Color,power:float,cast:bool)->void:
	var sun:=DirectionalLight3D.new()
	add_child(sun)
	sun.look_at_from_position(at,Vector3.ZERO)
	sun.light_color=tint
	sun.light_energy=power
	sun.shadow_enabled=cast
	sun.directional_shadow_max_distance=18.
	sun.shadow_bias=.04
	sun.shadow_normal_bias=.52

func surface(tint:Color,metal:=.0)->StandardMaterial3D:
	var mat:=StandardMaterial3D.new()
	mat.albedo_color=tint
	mat.metallic=metal
	mat.roughness=.62
	return mat

func background()->bool:
	var world:=WorldEnvironment.new()
	var env:=Environment.new()
	env.background_mode=Environment.BG_COLOR
	env.background_color=Color("eb8761")
	env.ambient_light_source=Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color=Color("c7c6ea")
	env.ambient_light_energy=.51
	env.tonemap_mode=Environment.TONE_MAPPER_FILMIC
	env.tonemap_exposure=1.04
	world.environment=env
	add_child(world)
	lamp(Vector3(-3.2,5.,2.7),Color("ffdaba"),1.82,true)
	lamp(Vector3(1.4,2.,-4.),Color("9cbdff"),1.4,false)
	flash.omni_range=1.35
	flash.light_energy=0.
	add_child(flash)
	var flat:=surface(Color("16172a"),.14)
	var glass:=surface(Color("43435c"),.3)
	var gold:=surface(Color("9e6d50"),.26)
	var tile:=BoxMesh.new()
	tile.size=Vector3(1.405,.088,1.405)
	for j in range(-4,4):
		for k in range(-4,4):
			var m:=MeshInstance3D.new()
			m.mesh=tile
			m.material_override=flat if (j+k)%2 else glass
			m.position=Vector3(1.42*j,-.049,1.42*k)
			add_child(m)
	var base:=MeshInstance3D.new()
	var board:=BoxMesh.new()
	board.size=Vector3(11.41,.23,11.41)
	base.position=Vector3(-.71,-.134,-.71)
	base.mesh=board
	base.material_override=gold
	add_child(base)
	add_child(camera)
	camera.current=true
	camera.near=.05
	camera.far=98.
	var sunset:=Image.new()
	if sunset.load_png_from_buffer(FileAccess.get_file_as_bytes(BASE+"sky.png"))!=OK:return false
	var bg:=MeshInstance3D.new()
	var sky:=surface(Color.WHITE)
	sky.shading_mode=BaseMaterial3D.SHADING_MODE_UNSHADED
	sky.albedo_texture=ImageTexture.create_from_image(sunset)
	sky.cull_mode=BaseMaterial3D.CULL_DISABLED
	bg.mesh=shade
	bg.position.z=-54.
	bg.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	bg.material_override=sky
	camera.add_child(bg)
	var spark:=BoxMesh.new()
	spark.size=Vector3(.005,.074,.005)
	var yellow:=surface(Color("ffd990"))
	yellow.shading_mode=BaseMaterial3D.SHADING_MODE_UNSHADED
	yellow.emission_enabled=true
	yellow.emission=Color("ffbf58")
	yellow.emission_energy_multiplier=3.
	for j in 17:
		var ray:=MeshInstance3D.new()
		ray.mesh=spark
		ray.cast_shadow=GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		ray.material_override=yellow
		ray.visible=false
		ray_nodes.append(ray)
		add_child(ray)
	return true

func caption(label:Label,where:Vector2,size:int,tint:Color)->void:
	label.position=where
	label.add_theme_font_size_override("font_size",size)
	label.add_theme_color_override("font_color",tint)
	label.add_theme_color_override("font_shadow_color",Color("120e20"))
	label.add_theme_constant_override("shadow_offset_y",2)
	label.add_theme_constant_override("outline_size",5)
	label.add_theme_color_override("font_outline_color",Color("100c16bd"))
	hud.add_child(label)

func ready_files()->bool:
	var manifest=JSON.parse_string(FileAccess.get_file_as_string(BASE+"stage.json"))
	if not (manifest is Dictionary) or manifest.fps!=FPS:return false
	shots=manifest.clips
	if shots.size()<1:return false
	for tag in manifest.actors:
		var body:=Rig.Body.new()
		if not body.load_body(tag,manifest.actors[tag],BASE):
			body.free()
			push_error("Ошибка сетки "+tag)
			return false
		add_child(body)
		assets[tag]=body
	if not background():return false
	add_child(audio)
	add_child(hud)
	caption(guide,Vector2(32,26),24,Color("fff2dc"))
	caption(title,Vector2(32,66),21,Color("ffd599"))
	caption(detail,Vector2(32,663),18,Color("ffddac"))
	detail.text="1 – 4  Сцена       Пробел  Пауза       ← →  Кадр       C  Камера       S  Темп       J  Контакт       R  Сначала       H  Скрыть       A  Все"
	return true

func _ready()->void:
	var args:=OS.get_cmdline_user_args()
	if not ready_files():
		push_error("Проверьте содержимое папки data")
		get_tree().quit(2)
		return
	if "--self-test" in args:
		test()
		return
	hud.visible=not args.has("--clean")
	autoplay=true
	if not choose(0,true):
		get_tree().quit(3)
		return
	started=true

func choose(index:int,run:bool)->bool:
	seq=index
	clip=shots[seq]
	len_frames=int(clip.frames)
	if len_frames<1 or clip.cameras.size()!=len_frames:return false
	var path:=BASE+str(clip.id)
	if FileAccess.get_sha256(path+".pose")!=clip.sha256:return false
	track=FileAccess.get_file_as_bytes(path+".pose").to_float32_array()
	if track.size()!=len_frames*int(clip.stride):return false
	visible_parts.clear()
	for tag in assets:assets[tag].visible=false
	for key in clip.actors:
		assets[key].visible=true
		visible_parts.append(assets[key])
	var lo:=Vector3(INF,INF,INF)
	var hi:=-lo
	moments.clear()
	for e in clip.events:
		if e.has("frame") and e.has("point") and e.point!=null and e.point.size()==3:
			if int(e.frame)>=0 and int(e.frame)<len_frames and e.get("kind","") in CONTACT:moments.append(int(e.frame))
	moments.sort()
	for k in len_frames:
		var p=vec(clip.focus[k])
		var w=Vector3.ONE*float(clip.span[k])*.42
		lo=lo.min(p-w)
		hi=hi.max(p+w)
	wide_center=(lo+hi)*.5
	wide_center.y=1.
	wide_radius=maxf(4.35,(hi.x-lo.x)*.85+.68)
	audio.stop()
	audio.stream=null
	if clip.audio:
		var stream:=AudioStreamWAV.new()
		stream.format=AudioStreamWAV.FORMAT_16_BITS
		stream.stereo=clip.channels==2
		stream.mix_rate=int(clip.rate)
		stream.data=FileAccess.get_file_as_bytes(path+".pcm")
		if absf(stream.get_length()-float(len_frames)/FPS)>.04:return false
		audio.stream=stream
	jump(0,run)
	return true

func position_lens()->void:
	if orbiting:
		var d:=Vector3(sin(orbit_angle)*cos(orbit_elevation),sin(orbit_elevation),cos(orbit_angle)*cos(orbit_elevation))
		camera.fov=40.
		var aim:=vec(clip.focus[frame])
		camera.look_at_from_position(aim+d*orbit_zoom*4.,aim)
	elif view==0:
		var shot:Dictionary=clip.cameras[frame]
		camera.fov=float(shot.fov)
		camera.look_at_from_position(vec(shot.eye),vec(shot.target))
	else:
		var offset:Vector3=[Vector3.ZERO,Vector3(0,.20,1.),Vector3(.02,1.,.22),Vector3(.32,.28,-1.)][view]
		camera.fov=40. if view!=2 else 51.
		camera.look_at_from_position(wide_center+offset*wide_radius,wide_center)
	var h:=108.3*tan(deg_to_rad(camera.fov)*.5)
	shade.size=Vector2(h*16./9.,h)

func effects()->void:
	flash.light_energy=0.
	title.text=""
	for ray in ray_nodes:ray.visible=false
	for event in clip.events:
		if not event.has("point") or event.point==null or event.point.size()!=3:continue
		var elapsed:=frame-int(event.frame)
		if elapsed<0 or elapsed>=12:continue
		var kind:=str(event.get("kind",""))
		if TAGS.has(kind):title.text=TAGS[kind]
		if not playing and event.has("impulse_Ns") and event.has("peak_pitch_deg"):
			title.text+=("      ·      Импульс %.1f Н·с      ·      Наклон корпуса до %.1f°"%[float(event.impulse_Ns),float(event.peak_pitch_deg)]).replace(".",",")
		if elapsed>=7 or not kind in CONTACT:continue
		flash.position=vec(event.point)
		flash.light_color=Color("ffbb6d") if kind!="parry" else Color("bce3ff")
		flash.light_energy=2.1*exp(-.76*elapsed)
		for j in ray_nodes.size():
			var ray:MeshInstance3D=ray_nodes[j]
			var phi:=float(j)*2.4+float(event.frame)*.24
			var dir:=Vector3(cos(phi),sin(phi),sin(phi*4.)*.57).normalized()
			var speed:=.035+.068*absf(sin(phi*17.))
			var t:=float(elapsed)+.5
			ray.visible=true
			ray.position=flash.position+dir*speed*t+Vector3.DOWN*.003*t*t
			ray.quaternion=Quaternion(Vector3.UP,dir)
			ray.scale=Vector3.ONE*(1.-float(elapsed)/7.)*speed/.07
		break

func present(k:int)->void:
	frame=clampi(k,0,len_frames-1)
	var pointer:=frame*int(clip.stride)
	for body in visible_parts:
		pointer=body.pose(track,pointer)
	assert(pointer==(frame+1)*int(clip.stride))
	position_lens()
	effects()
	guide.text="%02d     %s       ·       %s       ·       %03d / %03d       %s"%[seq+1,clip.label,"Орбита" if orbiting else VIEWS[view],frame,len_frames-1,["1×","½×","¼×"][rate] if playing else "Пауза"]
	guide.reset_size()

func jump(k:int,run:bool)->void:
	audio.stop()
	playing=run
	head=clampi(k,0,len_frames-1)
	present(int(head))
	if playing and sound_enabled and audio.stream!=null:
		audio.pitch_scale=RATE[rate]
		audio.play(head/FPS)

func _process(delta:float)->void:
	if not started or not playing:return
	head+=delta*FPS*float(RATE[rate])
	if head>=len_frames:
		if autoplay:
			if not choose((seq+1)%shots.size(),true):get_tree().quit(4)
		else:jump(0,true)
	elif int(head)!=frame:present(int(head))

func _unhandled_input(event:InputEvent)->void:
	if not started:return
	if event is InputEventMouseMotion and event.button_mask&MOUSE_BUTTON_MASK_LEFT:
		orbiting=true
		orbit_angle-=event.relative.x*.008
		orbit_elevation=clampf(orbit_elevation+event.relative.y*.007,-.065,1.52)
		present(frame)
	elif event is InputEventMouseButton and event.pressed:
		match event.button_index:
			MOUSE_BUTTON_WHEEL_UP,MOUSE_BUTTON_WHEEL_DOWN:
				orbiting=true
				orbit_zoom=clampf(orbit_zoom*(.9 if event.button_index==MOUSE_BUTTON_WHEEL_UP else 1./.9),.34,2.6)
				present(frame)
			MOUSE_BUTTON_RIGHT:
				orbiting=false
				orbit_zoom=1.
				orbit_elevation=.21
				orbit_angle=0.
				view=0
				present(frame)

func _unhandled_key_input(event:InputEvent)->void:
	if not started or not event.is_pressed() or event.is_echo():return
	match event.keycode:
		KEY_1,KEY_2,KEY_3,KEY_4:
			var idx:=int(event.keycode-KEY_1)
			autoplay=false
			if idx<shots.size() and not choose(idx,true):get_tree().quit(4)
		KEY_SPACE:jump(frame,not playing)
		KEY_LEFT:jump(frame-1,false)
		KEY_RIGHT:jump(frame+1,false)
		KEY_C:
			view=0 if orbiting else (view+1)%VIEWS.size()
			orbiting=false
			present(frame)
		KEY_S:
			rate=(rate+1)%RATE.size()
			jump(frame,playing)
		KEY_H:hud.visible=not hud.visible
		KEY_J:
			var next:=0 if moments.is_empty() else int(moments[0])
			for i in moments:
				if i>frame:
					next=i
					break
			jump(next,false)
		KEY_HOME,KEY_R:jump(0,true)
		KEY_A:
			autoplay=true
			if not choose(0,true):get_tree().quit(4)

func press(key:Key)->void:
	var tap:=InputEventKey.new()
	tap.pressed=true
	tap.keycode=key
	_unhandled_key_input(tap)

func test_keys()->bool:
	started=true
	view=0
	var passed:=true
	for i in shots.size():
		press([KEY_1,KEY_2,KEY_3,KEY_4][i])
		passed=passed and not autoplay and playing and frame==0 and seq==i
		press(KEY_SPACE)
		passed=passed and not playing
		press(KEY_RIGHT)
		passed=passed and frame==1
		press(KEY_LEFT)
		passed=passed and frame==0
		for n in moments:
			press(KEY_J)
			passed=passed and frame==n and flash.light_energy>0. and not playing
		press(KEY_R)
		press(KEY_S)
		passed=passed and frame==0 and rate==1 and playing
		press(KEY_S)
		press(KEY_S)
		for q in 4:
			press(KEY_C)
			passed=passed and view==(q+1)%VIEWS.size()
	var move:=InputEventMouseMotion.new()
	move.button_mask=MOUSE_BUTTON_MASK_LEFT
	move.relative=Vector2(30.,10.)
	_unhandled_input(move)
	passed=passed and orbiting and camera.global_transform.is_finite()
	var wheel:=InputEventMouseButton.new()
	wheel.pressed=true
	wheel.button_index=MOUSE_BUTTON_WHEEL_UP
	_unhandled_input(wheel)
	passed=passed and orbit_zoom<1.
	wheel.button_index=MOUSE_BUTTON_RIGHT
	_unhandled_input(wheel)
	passed=passed and not orbiting and orbit_zoom==1. and view==0
	press(KEY_H)
	passed=passed and not hud.visible
	press(KEY_H)
	press(KEY_A)
	passed=passed and autoplay and seq==0 and playing and hud.visible
	_process((len_frames+.01)/FPS)
	passed=passed and seq==(1%shots.size())
	audio.stop()
	started=false
	return passed

func test()->void:
	sound_enabled=true
	var report:={"ok":true,"views":VIEWS.size(),"meshes":assets.size(),"clips":[]}
	for i in shots.size():
		view=0
		if not choose(i,false):
			push_error("Ошибка чтения "+str(i))
			get_tree().quit(4)
			return
		var err:=0.
		var probes:=0
		var hits:=0
		var good:=true
		for event in clip.events:
			if not event.has("impulse_Ns"):continue
			hits+=1
			present(int(event.frame))
			if not title.text.contains("Н·с") or float(event.impulse_Ns)<=0.:good=false
		for k in len_frames:
			present(k)
			if not camera.global_transform.is_finite() or camera.fov<2 or camera.fov>150:good=false
			for node in visible_parts:
				err=maxf(err,node.sample_error(track))
				probes+=node.probes.size()
		for k in [0,int(len_frames/2),len_frames-1]:
			for a in VIEWS.size():
				view=a
				jump(k,false)
				if frame!=k or not camera.global_transform.is_finite():good=false
				for node in visible_parts:
					err=maxf(err,node.sample_error(track))
					probes+=node.probes.size()
		good=good and err<.0001
		report.ok=report.ok and good
		report.clips.append({"id":clip.id,"frames":len_frames,"seconds":float(len_frames)/FPS,"audio":clip.audio,"contact_marks":moments.duplicate(),"impulses":hits,"rig_checks":probes,"max_probe_mm":1000.*err,"ok":good})
	report.controls=test_keys()
	report.ok=report.ok and report.controls
	audio.stream=null
	# Let the dummy audio device flush queued playback instances before exit.
	await get_tree().create_timer(.24).timeout
	print(JSON.stringify(report))
	get_tree().quit(0 if report.ok else 5)
