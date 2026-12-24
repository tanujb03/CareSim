"""The light room: at most 45,000 triangles, and its light in two 1024 px pictures, wary and trusting.

room.py build                 -> out/room.blend, out/sheet.webp, out/tile.webp
room.py bake <warm|cold>      -> out/light-<mood>.npy     (both may run side by side)
room.py export                -> out/room.glb, out/light-wary.webp, out/light-trusting.webp
room.py render <W> <H> <wide|close> <warm|cold>...        the finished files, seen as the browser will
Needs out/joshi.glb (figure.sh), out/room-warm.blend, out/lamps-warm.blend and out/lamps-cold.blend: home.py <mood> 1 1 1 keep.

Only faces that a camera in front of him can see are kept. The view from his own seat needs its own room.
"""
import json, os, sys
from sculpt import *
OUT=os.environ['OUT']; D=os.path.dirname(os.path.abspath(__file__)); SIZE,SS,LIMIT=1024,2,45000
EYES=[Vector((x,y,z)) for x in(-1.6,1.6) for y in(-4.3,-1.1) for z in(.7,2.0)]                      # the corners of where a camera may be
SHEET=(1024,512); QUILT=(4,4,496,496); CAL=(508,4,344,496); CELL=40; COLS=864                       # x, y, width, height in the picture sheet
BANDS={'steel':0,'brass':1}
SHEEN={'dado':.022,'wood':.012,'wood2':.012,'plastic':.012}                                             # painted and polished things also mirror a little grey light
def tris(o): return sum(len(p.vertices)-2 for p in o.data.polygons)
def base(m):
    """the plain colour of a clay material: the middle of its two shades"""
    x=next((n for n in m.node_tree.nodes if n.type=='MIX' and n.inputs[6].type=='RGBA' and not n.inputs[6].is_linked),None); return tuple((a+b)/2 for a,b in zip(x.inputs[6].default_value[:3],x.inputs[7].default_value[:3]))
def target(kind,d,n):
    """how many triangles a piece may have"""
    if kind in('tile.png','calendar.png'): return n
    t={'wall':70,'dado':60,'white':60,'godhadi.png':3000,'sheet':900,'curtain':1500,'pink':600,'leaf':160,'dark':70,'skin':420}.get(kind)
    if d<.07: return 44 if kind in('mari','mari2') else 70
    if t: return t
    return 420 if d<.4 else 360
def fewer(o,n):
    for _ in range(12):
        if tris(o)<=n: break
        d=o.modifiers.new('d','DECIMATE'); d.use_collapse_triangulate=True; d.ratio=n/tris(o); bpy.context.view_layer.objects.active=o; bpy.ops.object.modifier_apply(modifier='d')
def turned(o,n=56,keep=28):
    """tins, pots and dials are turned on a wheel: the same outline with half the steps round"""
    me=o.data; V=len(me.vertices)
    if o.name.split('.')[0]!='l' or V%n: return None
    keep=14 if max(o.dimensions)<.12 else keep; step=n//keep; rings=V//n; q=bpy.data.meshes.new('l'); q.from_pydata([me.vertices[i*n+k*step].co.copy() for i in range(rings) for k in range(keep)],[],[(i*keep+k,i*keep+(k+1)%keep,(i+1)*keep+(k+1)%keep,(i+1)*keep+k) for i in range(rings-1) for k in range(keep)]); q.validate(); return q
def seen_only(o):
    import bmesh
    b=bmesh.new(); b.from_mesh(o.data); bmesh.ops.delete(b,geom=[f for f in b.faces if all((e-f.calc_center_median()).normalized().dot(f.normal)<.02 for e in EYES)],context='FACES'); b.to_mesh(o.data); b.free()
def to_sheet(o,kind,cells):
    """where each corner finds its colour"""
    me=o.data; old=me.uv_layers[0].data if me.uv_layers else None; W,H=SHEET; uv=np.zeros((len(me.loops),2))
    if kind in('godhadi.png','calendar.png'):
        x,y,w,h=QUILT if kind[0]=='g' else CAL
        for i,l in enumerate(old): uv[i]=((x+min(1,max(0,l.uv[0]))*w)/W,(y+min(1,max(0,l.uv[1]))*h)/H)
    elif kind=='tile.png':
        for i,l in enumerate(old): uv[i]=(l.uv[0]*5.6*2,l.uv[1]*5.6*3.6/5.2*2)                       # the picture holds one of the two tiles
    elif kind in BANDS:                                                                               # metal: bright and dark bands that follow the curve
        y=(H-CELL*(BANDS[kind]+.5))/H; N=[v.normal.x for v in me.vertices]
        for i,l in enumerate(me.loops): uv[i]=((COLS+4+(N[l.vertex_index]*.5+.5)*(W-COLS-8))/W,y)
    else: i=cells.setdefault(kind,len(cells)); uv[:]=((COLS+(i%4+.5)*CELL)/W,(CELL*(i//4+.5))/H)
    while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
    me.uv_layers.new(name='sheet').data.foreach_set('uv',uv.ravel().astype(np.float32))
def to_light(o,small,density):
    """a place of its own in the light picture, sized by its real size"""
    me=o.data; me.uv_layers.new(name='light'); me.uv_layers.active=me.uv_layers['light']
    if small:
        for l in me.loops: v=me.vertices[l.vertex_index].co; me.uv_layers['light'].data[l.index].uv=((v.x+v.y*.3)*density,v.z*density)
        return
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=1.15,island_margin=0,correct_aspect=False,scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
    uv=np.empty(len(me.loops)*2,np.float32); L=me.uv_layers['light'].data; L.foreach_get('uv',uv); q=uv.reshape(-1,2); a3=sum(p.area for p in me.polygons); a2=sum(abs(sum(q[i][0]*q[j][1]-q[j][0]*q[i][1] for i,j in zip(p.loop_indices,list(p.loop_indices)[1:]+[p.loop_indices[0]])))/2 for p in me.polygons)
    uv*=math.sqrt(a3/max(a2,1e-9))*density; L.foreach_set('uv',uv)
def small_picture(name,w,h):
    """a source picture at the size we need, as straight colour, with the dyes a little faded like in home.py"""
    im=bpy.data.images.load(f'{D}/{name}'); W,H=im.size; a=np.empty(W*H*4,np.float32); im.pixels.foreach_get(a); a=a.reshape(H,W,4)[...,:3]
    if name=='tile.png': a=a[:H//2,:W//2]; H//=2; W//=2
    a=np.where(a<=.04045,a/12.92,((a+.055)/1.055)**2.4); ys=np.linspace(0,H,h+1).astype(int); xs=np.linspace(0,W,w+1).astype(int); a=np.add.reduceat(np.add.reduceat(a,ys[:-1],0),xs[:-1],1)/(np.diff(ys)[:,None,None]*np.diff(xs)[None,:,None]); g=a@np.array((.2126,.7152,.0722)); return (g[...,None]+(a-g[...,None])*.86)*.97
def store(name,a,quality=88):
    h,w=a.shape[:2]; im=bpy.data.images.new(name,w,h,alpha=False); a=np.where(a<=.0031308,a*12.92,1.055*np.clip(a,1e-9,None)**(1/2.4)-.055); out=np.ones((h,w,4),np.float32); out[...,:3]=np.clip(a[...,:3],0,1); im.pixels.foreach_set(out.ravel()); im.filepath_raw=f'{OUT}/{name}.webp'; im.file_format='WEBP'; im.save(quality=quality); return im
def build():
    bpy.ops.wm.open_mainfile(filepath=f'{OUT}/room-warm.blend'); objs=[o for o in bpy.data.objects if o.type=='MESH']
    for o in objs:
        if o.data.materials[0].name=='wall' or turned(o): o.modifiers.clear()
    dg=bpy.context.evaluated_depsgraph_get(); low=[]; cells={}; colours={}; count={}
    made=[]
    for o in objs:
        if o.data.materials[0].name=='wall':                              # half a million flat triangles: a plain box is the same shape
            c=np.array([tuple(o.matrix_world@Vector(q)) for q in o.bound_box]); a,z=c.min(0)+.0035,c.max(0)-.0035; me=bpy.data.meshes.new('wall'); me.from_pydata([(x,y,k) for x in(a[0],z[0]) for y in(a[1],z[1]) for k in(a[2],z[2])],[],[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)])
        elif turned(o): me=turned(o); me.transform(o.matrix_world)
        else: me=bpy.data.meshes.new_from_object(o.evaluated_get(dg)); me.transform(o.matrix_world)
        made.append((o.data.materials[0],me,bool(turned(o))))
    for o in objs: bpy.data.objects.remove(o)
    for m,me,exact in made:
        o=link(bpy.data.objects.new('p',me)); kind=m.name; v,_=arr(o); d=float(np.ptp(v,axis=0).max()); None if exact else fewer(o,target(kind,d,tris(o))); seen_only(o)
        if not tris(o): bpy.data.objects.remove(o); continue
        if kind[-4:]!='.png': colours[kind]=base(m)
        me.materials.clear(); me.materials.append(m); to_sheet(o,kind,cells); to_light(o,d<.07,{'wall':1.0,'dado':.9,'tile.png':.75,'white':.45}.get(kind,1.5 if d<.45 else 1.15)); k=count.setdefault(kind,[0,0]); k[0]+=1; k[1]+=tris(o); low.append(o)
    print(count); o=join(low); o.name=o.data.name='room'; smooth(o); print('triangles',tris(o),'of',LIMIT); assert tris(o)<=LIMIT
    o.data.uv_layers.active=o.data.uv_layers['light']; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(udim_source='CLOSEST_UDIM',rotate=True,rotate_method='CARDINAL',scale=True,margin_method='FRACTION',margin=.0022,shape_method='AABB'); bpy.ops.object.mode_set(mode='OBJECT')
    W,H=SHEET; S=np.full((H,W,3),.5); x,y,w,h=QUILT; S[:]=(.4,.35,.3); S[y:y+h,x:x+w]=small_picture('godhadi.png',w,h); x,y,w,h=CAL; S[y:y+h,x:x+w]=small_picture('calendar.png',w,h)
    for k,i in cells.items(): S[CELL*(i//4):CELL*(i//4+1),COLS+CELL*(i%4):COLS+CELL*(i%4+1)]=np.array(colours[k])+SHEEN.get(k,0)
    t=np.linspace(-1,1,W-COLS); g=lambda c,w: np.exp(-((t-c)/w)**2)
    for k,shade in (('steel',.30+.75*g(-.45,.16)+.35*g(.55,.12)-.16*g(0,.16)),('brass',.42+.95*g(-.45,.16)+.35*g(.55,.14)-.12*g(0,.2))): j=H-CELL*(BANDS[k]+1); S[j:j+CELL,COLS:]=np.array(colours[k])*shade[None,:,None]
    store('sheet',S); store('tile',small_picture('tile.png',512,512),82); bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/room.blend')
SEAT=Matrix.Translation((.02,.13,-.022))@Matrix.Rotation(-.16,4,'Z')                                  # where home.py puts him. The browser does the same
def sit(name):
    """Mr. Joshi himself, only to cast his shadow and a little of his colour on the room"""
    bpy.ops.import_scene.gltf(filepath=f'{OUT}/joshi.glb'); a=next(o for o in bpy.data.objects if o.type=='ARMATURE')
    for t in a.animation_data.nla_tracks: t.mute=True
    act=next(x for x in bpy.data.actions if x.name.split('_joshi')[0].split('.')[0]==name); a.animation_data.action=act; a.animation_data.action_slot=act.slots[0]
    top=a
    while top.parent: top=top.parent
    top.matrix_world=SEAT@top.matrix_world; bpy.context.scene.frame_set(0)
def bake(mood):
    """on the processor, because a graphics card changes the last digits each time. About 3 minutes for both moods"""
    from card import use_card
    bpy.ops.wm.open_mainfile(filepath=f'{OUT}/lamps-{mood}.blend')
    with bpy.data.libraries.load(f'{OUT}/room.blend') as (a,b): b.objects=['room']
    o=link(b.objects[0]); s=bpy.context.scene; use_card(); s.cycles.use_denoising=False; s.cycles.seed=1; s.cycles.max_bounces=6; s.cycles.use_adaptive_sampling=False; s.cycles.device='CPU'; N=SIZE*SS; o.data.uv_layers.active=o.data.uv_layers['light']; o.data.uv_layers['light'].active_render=False
    sit({'cold':'wary','warm':'settled'}[mood])
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o
    im=bpy.data.images.new('b',N,N,alpha=True,float_buffer=True); im.colorspace_settings.name='Non-Color'
    for m in o.data.materials:
        n=m.node_tree.nodes.new('ShaderNodeTexImage'); n.image=im; m.node_tree.nodes.active=n; p=m.node_tree.nodes['Principled BSDF']; p.inputs['Metallic'].default_value=0
    def run(kind,**k):
        im.generated_color=(0,0,0,0); im.pixels.foreach_set(np.zeros(4*N*N,np.float32)); bpy.ops.object.bake(type=kind,use_clear=True,margin=0,**k); px=np.empty(4*N*N,np.float32); im.pixels.foreach_get(px); return px.reshape(N,N,4)
    s.cycles.samples=1; colour=run('DIFFUSE',pass_filter={'COLOR'})
    s.cycles.samples=32; light=run('DIFFUSE',pass_filter={'DIRECT','INDIRECT'})
    for m in o.data.materials:                                                                        # the plain colours, to find how uneven the clay is
        if '.png' in m.name: continue
        N_,K=m.node_tree.nodes,m.node_tree.links; e=N_.new('ShaderNodeEmission'); e.inputs[0].default_value=(*base(m),1); K.new(e.outputs[0],next(n for n in N_ if n.type=='OUTPUT_MATERIAL').inputs[0])
    s.cycles.samples=1; plain=run('EMIT'); has=plain[...,:3].sum(2)>1e-4; light[...,:3]*=np.where(has[...,None],np.clip(colour[...,:3]/np.maximum(plain[...,:3],1e-4),.6,1.5),1)
    np.save(f'{OUT}/light-{mood}.npy',light.astype(np.float16)); c=light[...,3]>.5; print(mood,'covered',round(float(c.mean()),3),'light, middle and 99.5%',np.percentile(light[c][:,:3],(50,99.5)).round(2))
JOBS=dict(build=build,bake=bake)
if __name__=='__main__':
    if sys.argv[1] in JOBS: JOBS[sys.argv[1]](*sys.argv[2:])
    else: import room_out; room_out.JOBS[sys.argv[1]](*sys.argv[2:])
