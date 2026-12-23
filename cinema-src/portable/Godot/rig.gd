class Body extends Skeleton3D:
	var tag:String
	var part_count:=0
	var triangles:=0
	var probes:Array
	var model:MeshInstance3D
	var count:=0
	var offset:=0
	func load_body(label:String,meta:Dictionary,base:String)->bool:
		tag=label
		name=label
		count=meta.bones
		probes=meta.probe
		var path:=base+label+".meshbin"
		if not FileAccess.file_exists(path) or FileAccess.get_sha256(path)!=meta.sha256:return false
		var data:=FileAccess.open(path,FileAccess.READ)
		var geom:=ArrayMesh.new()
		for part in meta.parts:
			var n:=int(part.vertices)
			var arrays:=[]
			arrays.resize(Mesh.ARRAY_MAX)
			arrays[Mesh.ARRAY_VERTEX]=data.get_buffer(n*12).to_vector3_array()
			arrays[Mesh.ARRAY_NORMAL]=data.get_buffer(n*12).to_vector3_array()
			arrays[Mesh.ARRAY_COLOR]=data.get_buffer(n*16).to_color_array()
			arrays[Mesh.ARRAY_TEX_UV]=data.get_buffer(n*8).to_vector2_array()
			arrays[Mesh.ARRAY_BONES]=data.get_buffer(n*16).to_int32_array()
			arrays[Mesh.ARRAY_WEIGHTS]=data.get_buffer(n*16).to_float32_array()
			arrays[Mesh.ARRAY_INDEX]=data.get_buffer(int(part.triangles)*12).to_int32_array()
			geom.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES,arrays)
			if geom.get_surface_count()!=part_count+1:return false
			var mat:=StandardMaterial3D.new()
			mat.vertex_color_use_as_albedo=true
			mat.vertex_color_is_srgb=true
			mat.cull_mode=BaseMaterial3D.CULL_DISABLED
			mat.diffuse_mode=BaseMaterial3D.DIFFUSE_TOON
			mat.specular_mode=BaseMaterial3D.SPECULAR_TOON
			mat.rim_enabled=true
			mat.rim=.21
			mat.rim_tint=.28
			mat.metallic=.13
			mat.roughness=.55
			if part.texture:
				var tex:=Image.new()
				if tex.load_png_from_buffer(FileAccess.get_file_as_bytes(base+label+".png"))!=OK:return false
				tex.generate_mipmaps()
				mat.albedo_texture=ImageTexture.create_from_image(tex)
				mat.texture_repeat=false
				mat.texture_filter=BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
				mat.metallic=.06
			geom.surface_set_material(part_count,mat)
			triangles+=geom.surface_get_array_index_len(part_count)/3
			part_count+=1
		if data.get_position()!=data.get_length() or triangles!=meta.triangles:return false
		var bindings:=Skin.new()
		for i in count:
			# The second local rotation retains any shear in a sampled matrix.
			var p:=add_bone("joint_%02d"%i)
			var c:=add_bone("bind_%02d"%i)
			set_bone_parent(c,p)
			set_bone_rest(p,Transform3D.IDENTITY)
			set_bone_rest(c,Transform3D.IDENTITY)
			bindings.add_bind(c,Transform3D.IDENTITY)
		model=MeshInstance3D.new()
		model.name="Geometry"
		model.mesh=geom
		model.skin=bindings
		model.skeleton=NodePath("..")
		model.custom_aabb=AABB(Vector3(-32,-16,-32),Vector3(64,48,64))
		add_child(model)
		return true
	func row(v:PackedFloat32Array,i:int)->Transform3D:
		return Transform3D(Vector3(v[i],v[i+4],v[i+8]),Vector3(v[i+1],v[i+5],v[i+9]),Vector3(v[i+2],v[i+6],v[i+10]),Vector3(v[i+3],v[i+7],v[i+11]))
	func pose(v:PackedFloat32Array,i:int)->int:
		offset=i
		for j in count:
			set_bone_pose(j*2,row(v,i+j*12))
			set_bone_pose(j*2+1,row(v,i+(j+count)*12))
		return i+count*24+3*probes.size()
	func sample_error(v:PackedFloat32Array)->float:
		force_update_all_bone_transforms()
		var matrices:=[]
		var skin:=model.skin
		if skin.get_bind_count()!=count or model.get_node(model.skeleton)!=self:return INF
		for j in count:
			var t:=get_bone_global_pose(skin.get_bind_bone(j))*skin.get_bind_pose(j)
			if not t.is_finite():return INF
			matrices.append(t)
		var off:=offset+count*24
		var err:=0.
		for p in probes:
			var expected:=Vector3(v[off],v[off+1],v[off+2])
			var q:=Vector3(p[0],p[1],p[2])
			var actual:=Vector3.ZERO
			for j in 4:
				if p[j+7]>0.0:
					var t:Transform3D=matrices[int(p[j+3])]
					actual+=t*q*float(p[j+7])
			off+=3
			err=maxf(err,actual.distance_to(expected))
		return err
