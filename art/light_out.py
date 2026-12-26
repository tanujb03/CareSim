"""The second half of light.py: pictures, the finished file, and renders to compare."""
import os, sys
from light import *
from card import use_card
import json
def opened(): bpy.ops.wm.open_mainfile(filepath=f'{OUT}/light.blend'); return [o for o in bpy.data.objects if o.name.startswith('low-')]
def rest(low):
    for o in low: o.modifiers['a'].show_viewport=o.modifiers['a'].show_render=False
def picture_of(low,name):
    im=bpy.data.images.new('bake',SIZE*SS,SIZE*SS,alpha=True,float_buffer=True); im.colorspace_settings.name='Non-Color'; im.generated_color=(0,0,0,0)
    m=bpy.data.materials.new('target'); m.use_nodes=True; n=m.node_tree.nodes.new('ShaderNodeTexImage'); n.image=im; m.node_tree.nodes.active=n
    for o in low: o.data.materials.clear(); o.data.materials.append(m)
    return im
def bake(name):
    low=opened(); rest(low); s=bpy.context.scene; use_card(); s.cycles.seed=1; s.cycles.use_denoising=False; s.cycles.samples={'colour':4,'hollows':64,'normal':8}[name]
    im=picture_of(low,name); b=s.render.bake; b.use_selected_to_active=True; b.use_clear=False; b.margin=0; b.cage_extrusion=.012; b.max_ray_distance=.04; b.normal_space='TANGENT'
    if name=='hollows': w=bpy.data.worlds.new('w'); s.world=w; w.light_settings.distance=.035
    if name=='normal': s.cycles.device='CPU'                              # the graphics card gives slightly different last digits each time
    for o in bpy.data.objects:
        if o.type=='MESH': o.hide_render=o.hide_viewport=True
    for o in low:
        if 'high' not in o: continue
        h=bpy.data.objects[o['high']]; reach=.006 if o['kind']=='face' else .012; h.hide_render=o.hide_render=h.hide_viewport=o.hide_viewport=False; bpy.ops.object.select_all(action='DESELECT'); h.select_set(True); o.select_set(True); bpy.context.view_layer.objects.active=o
        bpy.ops.object.bake(type={'colour':'DIFFUSE','hollows':'AO','normal':'NORMAL'}[name],**({'pass_filter':{'COLOR'}} if name=='colour' else {}),use_selected_to_active=True,use_clear=False,margin=0,cage_extrusion=reach,max_ray_distance=reach*3); h.hide_render=o.hide_render=h.hide_viewport=o.hide_viewport=True
        if name=='normal' and o['kind']=='face': px=np.empty(4*(SIZE*SS)**2,np.float32); im.pixels.foreach_get(px); np.save(f'{OUT}/bake-face.npy',px.reshape(SIZE*SS,SIZE*SS,4)[...,3]>.5)
    px=np.empty(4*(SIZE*SS)**2,np.float32); im.pixels.foreach_get(px); px=px.reshape(SIZE*SS,SIZE*SS,4)
    np.save(f'{OUT}/bake-{name}.npy',px.astype(np.float16)); print(name,'covered',round(float((px[...,3]>.5).mean()),3),'mean',px[px[...,3]>.5].mean(0).round(3))
def spread(a,have,rounds):
    """fills the empty ground next to each part, so no seam shows when the picture is seen from far"""
    a=a.copy(); have=have.copy()
    for _ in range(rounds):
        s=np.zeros_like(a); n=np.zeros(have.shape,np.float32)
        for dy,dx in((0,1),(0,-1),(1,0),(-1,0)): h=np.roll(have,(dy,dx),(0,1)); s+=np.roll(a,(dy,dx),(0,1))*h[...,None]; n+=h
        new=~have&(n>0); a[new]=s[new]/n[new][:,None]; have|=new
    return a
def halve(a): h=a.shape[0]//SS; return a.reshape(h,SS,h,SS,-1).mean((1,3))
def save(name,a,colour):
    im=bpy.data.images.new(name,SIZE,SIZE,alpha=False); im.colorspace_settings.name='sRGB' if colour else 'Non-Color'
    if colour: a=np.where(a<=.0031308,a*12.92,1.055*np.clip(a,1e-9,None)**(1/2.4)-.055)
    out=np.ones((SIZE,SIZE,4),np.float32); out[...,:3]=np.clip(a[...,:3],0,1); im.pixels.foreach_set(out.ravel()); im.filepath_raw=f'{OUT}/joshi-{name}.png'; im.file_format='PNG'; im.save(); return im
def sleeve(p):
    """how much of a point belongs to the crumpled part of his left sleeve, from the elbow to the cuff"""
    e,w=EL['L'],V((.108,-.115,.754)); t=(p-e).dot((w-e).normalized()); return ramp(-.075,-.03,t)*ramp(.25,.20,t)*ramp(.13,.10,seg(p,e,w)) if p.x>.12 else 0
def ease(o):
    """one groove there is pressed in far too deep. Smooths it without making the arm thinner, and says where on the pictures it lies"""
    o.shape_key_clear(); me=o.data; v,_=arr(o); k=np.array([sleeve(V(p)) for p in v]); E=np.empty(len(me.edges)*2,int); me.edges.foreach_get('vertices',E); E=E.reshape(-1,2); n=np.bincount(E.ravel(),minlength=len(v))[:,None]
    for i in range(60):
        s=np.zeros_like(v); np.add.at(s,E[:,0],v[E[:,1]]); np.add.at(s,E[:,1],v[E[:,0]]); v=v+(s/np.maximum(n,1)-v)*k[:,None]*(.5 if i%2==0 else -.51)
    put(o,v); N=SIZE*SS; mask=np.zeros((N,N),np.float32); uv=me.uv_layers[0].data
    for f in me.polygons:
        if max(k[i] for i in f.vertices)<=0: continue
        L=list(f.loop_indices); q=[np.array(uv[l].uv)*N for l in L]; w=[k[me.loops[l].vertex_index] for l in L]
        for j in range(1,len(L)-1):
            a,b,c=q[0],q[j],q[j+1]; m=int(max(np.abs(b-a).max(),np.abs(c-a).max())*2)+2; g=np.linspace(0,1,m); x,y=np.meshgrid(g,g); on=x+y<=1.0001; x,y=x[on],y[on]; z=np.clip((a+x[:,None]*(b-a)+y[:,None]*(c-a)).astype(int),0,N-1); mask[z[:,1],z[:,0]]=np.maximum(mask[z[:,1],z[:,0]],w[0]*(1-x-y)+w[j]*x+w[j+1]*y)
    return mask
def pictures(eased):
    c,h,n=(np.load(f'{OUT}/bake-{k}.npy').astype(np.float32) for k in('colour','hollows','normal')); have=c[...,3]>.5; e=eased[...,None]; h[...,:1]+=(1-h[...,:1])*e; n[...,:3]+=(np.array((.5,.5,1),np.float32)-n[...,:3])*e*.9
    col=c[...,:3]*(.55+.45*np.clip(h[...,:1],0,1)**1.3); col=halve(spread(col,have,24))
    q=n[...,:3]*2-1; q=halve(spread(q,have,24)); empty=np.linalg.norm(q,axis=2)<.2; q[empty]=(0,0,1); q/=np.linalg.norm(q,axis=2,keepdims=True)
    # Deep in a crease the bake looks past the edge and finds the wrong surface. There the light shape's own surface is right.
    face=halve(spread(np.load(f'{OUT}/bake-face.npy')[...,None].astype(np.float32),have,24)); w=np.clip((q[...,2:]-.35-.35*face)/.25,0,1); q=q*w+np.array((0,0,1))*(1-w); q/=np.linalg.norm(q,axis=2,keepdims=True)
    y=int(STRIP*SIZE); names=list(PLAIN)
    for i,k in enumerate(names): x0,x1=round(i*SIZE/len(names)),round((i+1)*SIZE/len(names)); col[:y,x0:x1]=lin(PLAIN[k]); q[:y,x0:x1]=(0,0,1)
    return save('colour',col,True),save('normal',q*.5+.5,False)
def material(name,colour,normal,rough):
    m=bpy.data.materials.new(name); m.use_nodes=True; m.use_backface_culling=name!='cloth'; N,K=m.node_tree.nodes,m.node_tree.links; p=N['Principled BSDF']; p.inputs['Roughness'].default_value=rough
    t=N.new('ShaderNodeTexImage'); t.image=colour; K.new(t.outputs[0],p.inputs['Base Color'])
    if normal: t=N.new('ShaderNodeTexImage'); t.image=normal; g=N.new('ShaderNodeNormalMap'); K.new(t.outputs[0],g.inputs[1]); K.new(g.outputs[0],p.inputs['Normal'])
    return m
def export():
    low=opened(); colour,normal=pictures(ease(next(o for o in low if o['kind']=='kurta'))); clay_=material('clay',colour,normal,.92); shiny=material('shiny',colour,None,.28)
    for o in bpy.data.objects[:]:
        if o not in low and o.type=='MESH': bpy.data.objects.remove(o)
    head=('face','tuft','hair','lid'); groups={'head':[],'gaze':[],'body':[],'held':[],'folded':[]}
    for o in low: k=o['kind']; groups['gaze' if k in GLOSSY else 'head' if k in head else k if k in('held','folded') else 'body'].append(o)
    a=bpy.data.objects['joshi']; total=0
    for name,objs in groups.items():
        m=shiny if name=='gaze' else clay_
        for o in objs:
            o.data.materials.clear(); o.data.materials.append(m); smooth(o)
            for k in('kind','high'): o.pop(k,None)
        # the face first, so that the worried shape is kept for all
        objs.sort(key=lambda o:'worried' not in (o.data.shape_keys.key_blocks if o.data.shape_keys else {}))
        if 'worried' not in objs[0].data.shape_keys.key_blocks:
            for o in objs: o.shape_key_clear()
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs: o.select_set(True)
        bpy.context.view_layer.objects.active=objs[0]
        if len(objs)>1: bpy.ops.object.join()
        o=bpy.context.object; o.data.validate(); o.name=o.data.name=name; total+=tris(o); print(name,tris(o),'triangles',len(o.data.vertices),'points')
    print('all',total,'of',LIMIT); assert total<=LIMIT
    acts=[x for x in bpy.data.actions]; tr=a.animation_data
    for x in acts: t=tr.nla_tracks.new(); t.name=x.name; st=t.strips.new(x.name,0,x); st.name=x.name
    tr.action=None; a['worry']=json.dumps(eval(bpy.context.scene['worry'])); del bpy.context.scene['worry']
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(filepath=f'{OUT}/joshi.glb',export_format='GLB',export_yup=True,export_animation_mode='NLA_TRACKS',export_optimize_animation_size=False,export_morph=True,export_morph_normal=True,export_extras=True,export_skins=True,export_image_format='WEBP',export_image_quality=90,export_cameras=False,export_lights=False)
    print(os.path.getsize(f'{OUT}/joshi.glb')//1024,'KB before packing'); bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/light-done.blend')
def render(W,H,samples,view,*names):
    """opens the finished file itself, not the sculpture it came from. Several views: near,full"""
    for name,v in [(n,v) for n in names for v in view.split(',')]:
        bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f'{OUT}/joshi.glb'); a=next(o for o in bpy.data.objects if o.type=='ARMATURE'); worry=json.loads(a['worry'])
        for t in a.animation_data.nla_tracks: t.mute=True
        act=next(x for x in bpy.data.actions if x.name.split('_joshi')[0].split('.')[0]==name); a.animation_data.action=act
        if act.slots: a.animation_data.action_slot=act.slots[0]
        for o in bpy.data.objects:
            if o.type=='MESH' and o.data.shape_keys and 'worried' in o.data.shape_keys.key_blocks: o.data.shape_keys.key_blocks['worried'].value=worry[name]
        bpy.context.scene.frame_set(0); studio(int(W),int(H),int(samples),v); bpy.context.scene.render.filepath=f'{OUT}/light-{name}-{v}.png'; bpy.ops.render.render(write_still=True)
JOBS=dict(bake=bake,export=export,render=render)
