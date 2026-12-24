"""The second half of room.py: the finished files, and renders to compare."""
from room import *
from light_out import spread,halve
MOODS={'cold':'wary','warm':'trusting'}
def export():
    scale={}
    for mood,name in MOODS.items():
        a=np.load(f'{OUT}/light-{mood}.npy').astype(np.float32); have=a[...,3]>.5; q=halve(spread(a[...,:3],have,20)); top=float(np.percentile(a[have][:,:3].max(1),99.5)); scale[name]=round(top,4); store(f'light-{name}',q/top,90)
    bpy.ops.wm.open_mainfile(filepath=f'{OUT}/room.blend'); o=bpy.data.objects['room']; me=o.data; tile=me.materials.find('tile.png'); idx=[int(p.material_index==tile) for p in me.polygons]; me.materials.clear()
    for n in('sheet','tile'):
        m=bpy.data.materials.new(n); m.use_nodes=True; N,K=m.node_tree.nodes,m.node_tree.links; t=N.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(f'{OUT}/{n}.webp'); u=N.new('ShaderNodeUVMap'); u.uv_map='sheet'; K.new(u.outputs[0],t.inputs[0]); K.new(t.outputs[0],N['Principled BSDF'].inputs['Base Color']); N['Principled BSDF'].inputs['Roughness'].default_value=1; m.use_backface_culling=False; me.materials.append(m)
    me.polygons.foreach_set('material_index',idx); o['light']=json.dumps(scale)
    me.uv_layers.active=me.uv_layers['sheet']; me.uv_layers['sheet'].active_render=True
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=f'{OUT}/room.glb',export_format='GLB',use_selection=True,export_normals=False,export_animations=False,export_extras=True,export_yup=True,export_image_format='WEBP',export_unused_textures=False,export_all_influences=False)
    print('light scales',scale,'triangles',tris(o)); print({f:os.path.getsize(f'{OUT}/{f}')//1024 for f in('room.glb','light-wary.webp','light-trusting.webp')},'KB before packing')
def render(W,H,view,*moods):
    from card import use_card
    for mood in moods:
        bpy.ops.wm.open_mainfile(filepath=f'{OUT}/lamps-{mood}.blend')                                # for the camera and colours only
        for o in [o for o in bpy.data.objects if o.type in('MESH','LIGHT')]: bpy.data.objects.remove(o)
        bpy.ops.import_scene.gltf(filepath=f'{OUT}/room.glb'); o=next(o for o in bpy.data.objects if o.type=='MESH'); scale=json.loads(o['light'])[MOODS[mood]]; L=bpy.data.images.load(f'{OUT}/light-{MOODS[mood]}.webp'); names=[l.name for l in o.data.uv_layers]
        for m in o.data.materials:
            N,K=m.node_tree.nodes,m.node_tree.links; t=next(n for n in N if n.type=='TEX_IMAGE'); u=N.new('ShaderNodeUVMap'); u.uv_map=names[1]; l=N.new('ShaderNodeTexImage'); l.image=L; K.new(u.outputs[0],l.inputs[0]); x=N.new('ShaderNodeMix'); x.data_type='RGBA'; x.blend_type='MULTIPLY'; x.inputs[0].default_value=1; K.new(t.outputs[0],x.inputs[6]); K.new(l.outputs[0],x.inputs[7]); e=N.new('ShaderNodeEmission'); e.inputs[1].default_value=scale; K.new(x.outputs[2],e.inputs[0]); K.new(e.outputs[0],next(n for n in N if n.type=='OUTPUT_MATERIAL').inputs[0])
        s=bpy.context.scene; use_card(); s.cycles.samples=16; s.cycles.max_bounces=0; r=s.render; r.resolution_x,r.resolution_y=int(W),int(H); c=s.camera; c.data.dof.use_dof=False
        if view=='close': c.location=(-.42,-1.75,1.24); c.rotation_euler=(Vector((.05,.1,1.10))-c.location).to_track_quat('-Z','Y').to_euler(); c.data.lens=58
        r.filepath=f'{OUT}/room-{mood}-{view}.png'; bpy.ops.render.render(write_still=True)
JOBS=dict(export=export,render=render)
