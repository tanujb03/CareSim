"""Sculpting helpers: build from soft forms, fuse them like clay, then press lines and folds into the surface."""
import bpy, math, random
import numpy as np
from mathutils import Matrix, Vector
def lin(h): return tuple(x/12.92 if x <= .04045 else ((x+.055)/1.055)**2.4 for x in (int(h[i:i+2],16)/255 for i in (0,2,4)))
def link(o): bpy.context.scene.collection.objects.link(o); return o
def ball(p, r, s=(1,1,1), rot=(0,0,0), seg=24):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=seg*2//3, radius=r, location=p, rotation=rot); o=bpy.context.object; o.scale=s; return o
def limb(pts, rs, step=None, seg=14):
    out=[]; pts=[Vector(p) for p in pts]; rs=rs if isinstance(rs,(list,tuple)) else [rs]*len(pts)
    for a,b,ra,rb in zip(pts,pts[1:],rs,rs[1:]):
        n=max(2,int((b-a).length/(step or min(ra,rb)*.35)))
        for i in range(n+1): out.append(ball(a.lerp(b,i/n), ra+(rb-ra)*i/n, seg=seg))
    return out
def curve(pts, n=16):
    """smooth path through points"""
    P=[Vector(p) for p in pts]; P=[P[0]*2-P[1]]+P+[P[-1]*2-P[-2]]; out=[]
    for i in range(1,len(P)-2):
        a,b,c,d=P[i-1:i+3]
        for k in range(n): t=k/n; out.append(.5*((2*b)+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3))
    return out+[P[-2]]
def tube(pts, rs, res=8, cyc=False):
    """a clean tapered tube along a smooth path, as one mesh"""
    cu=bpy.data.curves.new('t','CURVE'); cu.dimensions='3D'; cu.bevel_depth=1; cu.bevel_resolution=res; cu.use_fill_caps=True; cu.resolution_u=10
    rs=rs if isinstance(rs,(list,tuple)) else [rs]*len(pts); s=cu.splines.new('BEZIER'); s.bezier_points.add(len(pts)-1); s.use_cyclic_u=cyc
    for b,p,r in zip(s.bezier_points,pts,rs): b.co=p; b.radius=r; b.handle_left_type=b.handle_right_type='AUTO'
    o=link(bpy.data.objects.new('t',cu)); bpy.context.view_layer.update(); me=bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o)
    return link(bpy.data.objects.new('tube',me))
def join(objs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active=objs[0]
    if len(objs)>1: bpy.ops.object.join()
    o=bpy.context.object; bpy.ops.object.transform_apply(location=True,rotation=True,scale=True); return o
def smooth(o):
    for f in o.data.polygons: f.use_smooth=True
    return o
def fuse(objs, m, voxel=.01, it=8, sub=0):
    o=join(objs); r=o.modifiers.new('r','REMESH'); r.mode='VOXEL'; r.voxel_size=voxel; bpy.ops.object.modifier_apply(modifier='r')
    s=o.modifiers.new('s','SMOOTH'); s.iterations=it; s.factor=.55; bpy.ops.object.modifier_apply(modifier='s')
    o.data.materials.clear(); o.data.materials.append(m); return smooth(o)
def arr(o):
    v=np.empty(len(o.data.vertices)*3); o.data.vertices.foreach_get('co',v); n=np.empty_like(v); o.data.vertices.foreach_get('normal',n); return v.reshape(-1,3),n.reshape(-1,3)
def put(o,v): o.data.vertices.foreach_set('co',v.ravel()); o.data.update()
def press(o, lines):
    """lines: (points, depth, width). Positive depth presses in, negative raises a ridge."""
    v,n=arr(o); d_=np.zeros(len(v))
    for pts,dep,wid in lines:
        P=np.array([tuple(p) for p in curve([v[np.argmin(((v-np.array(tuple(q)))**2).sum(1))] for q in pts],10)]); a,b=P[:-1],P[1:]; best=np.full(len(v),9e9); along=np.zeros(len(v)); near=np.linalg.norm(v-P.mean(0),axis=1)<np.linalg.norm(P-P.mean(0),axis=1).max()+wid*4; idx=np.where(near)[0]
        if not len(idx): continue
        w=v[idx]; bb=np.full(len(idx),9e9); al=np.zeros(len(idx))
        for i,(p,q) in enumerate(zip(a,b)):
            e=q-p; t=np.clip(((w-p)@e)/(e@e+1e-12),0,1); D=np.linalg.norm(w-(p+t[:,None]*e),axis=1); k=D<bb; bb[k]=D[k]; al[k]=(i+t[k])/len(a)
        taper=np.clip(np.minimum(al,1-al)*5,0,1)**.7*.85+.15; d_[idx]+=dep*np.exp(-(bb/wid)**2)*taper
    put(o,v-n*d_[:,None]); return o
def lumps(o, amp, freq, seed=0):
    """uneven hand-made surface"""
    r=np.random.default_rng(seed); v,n=arr(o); h=np.zeros(len(v))
    for _ in range(14): k=r.normal(size=3); k*=freq*r.uniform(.5,1.6)/np.linalg.norm(k); h+=np.sin(v@k+r.uniform(0,6.3))
    put(o,v+n*(h/14**.5*amp)[:,None]); return o
def cut(o, keep):
    import bmesh
    b=bmesh.new(); b.from_mesh(o.data); bmesh.ops.delete(b,geom=[f for f in b.faces if not keep(f.calc_center_median())],context='FACES'); b.to_mesh(o.data); b.free(); return o
def hem(o, r, m, rounds=60):
    """clean every open edge of a cut piece and lay a rib along it"""
    import bmesh
    b=bmesh.new(); b.from_mesh(o.data); seen=set(); ribs=[]
    for e0 in [e for e in b.edges if e.is_boundary]:
        if e0 in seen: continue
        loop=[e0.verts[0]]; cur=e0.verts[1]; seen.add(e0)
        while cur!=loop[0]:
            loop.append(cur); nx=[e for e in cur.link_edges if e.is_boundary and e not in seen]
            if not nx: break
            seen.add(nx[0]); cur=nx[0].other_vert(cur)
        if len(loop)<25: continue
        P=np.array([tuple(v.co) for v in loop])
        for _ in range(rounds): P=(np.roll(P,1,0)+2*P+np.roll(P,-1,0))/4
        for v,p in zip(loop,P): v.co=p
        ribs.append(P[::4])
    b.to_mesh(o.data); b.free(); out=[]
    for P in ribs: t=tube([tuple(p) for p in P],r,5,True); t.data.materials.append(m); out.append(smooth(t))
    return out
def place(objs, m):
    for o in objs: o.matrix_world=m@o.matrix_world
    bpy.context.view_layer.update()
def clay(name, h, rough=.68, bump=.22, scale=22, var=.10, sss=0, prints=.5, spec=.35, knit=0, coat=0):
    m=bpy.data.materials.new(name); m.use_nodes=True; N=m.node_tree.nodes; K=m.node_tree.links; p=N['Principled BSDF']; c=lin(h)
    co=N.new('ShaderNodeTexCoord'); src=co.outputs['Object']
    def noise(s,d=4): t=N.new('ShaderNodeTexNoise'); t.inputs['Scale'].default_value=s; t.inputs['Detail'].default_value=d; K.new(src,t.inputs['Vector']); return t.outputs[0]
    def math_(op,a,b): t=N.new('ShaderNodeMath'); t.operation=op; [K.new(x,t.inputs[i]) if hasattr(x,'links') else setattr(t.inputs[i],'default_value',x) for i,x in enumerate((a,b))]; return t.outputs[0]
    def rng(x,a,b,lo,hi): t=N.new('ShaderNodeMapRange'); K.new(x,t.inputs[0]); [setattr(t.inputs[i+1],'default_value',q) for i,q in enumerate((a,b,lo,hi))]; return t.outputs[0]
    mix=N.new('ShaderNodeMix'); mix.data_type='RGBA'; mix.inputs[6].default_value=(*[x*(1-var) for x in c],1); mix.inputs[7].default_value=(*[min(1,x*(1+var)) for x in c],1); K.new(rng(noise(scale*.18,3),.35,.65,0,1),mix.inputs[0]); K.new(mix.outputs[2],p.inputs['Base Color'])
    p.inputs['Specular IOR Level'].default_value=spec; K.new(rng(noise(scale*.6),.3,.7,rough-.09,rough+.09),p.inputs['Roughness'])
    if sss: p.inputs['Subsurface Weight'].default_value=sss; p.inputs['Subsurface Radius'].default_value=(.02,.008,.004); p.inputs['Subsurface Scale'].default_value=.6
    if coat: p.inputs['Coat Weight'].default_value=coat; p.inputs['Coat Roughness'].default_value=.2
    H=noise(scale,6)
    if prints:
        w=N.new('ShaderNodeTexWave'); w.wave_type='RINGS'; w.inputs['Scale'].default_value=scale*1.5; w.inputs['Distortion'].default_value=3; w.inputs['Detail Scale'].default_value=.8; K.new(src,w.inputs['Vector'])
        H=math_('ADD',H,math_('MULTIPLY',w.outputs[1] if len(w.outputs)>1 else w.outputs[0],rng(noise(scale*.22,2),.56,.66,0,.16*prints)))
    if knit:
        s=N.new('ShaderNodeSeparateXYZ'); K.new(src,s.inputs[0]); X,Z=s.outputs[0],s.outputs[2]
        col=math_('ABSOLUTE',math_('SINE',math_('MULTIPLY',X,knit),0),0); zz=math_('ADD',math_('MULTIPLY',Z,knit*1.15),math_('MULTIPLY',col,1.5)); row=math_('ABSOLUTE',math_('SINE',zz,0),0); H=math_('ADD',math_('MULTIPLY',H,.4),math_('MULTIPLY',math_('MULTIPLY',col,row),1.4))
    b=N.new('ShaderNodeBump'); b.inputs['Strength'].default_value=bump; b.inputs['Distance'].default_value=.006; K.new(H,b.inputs['Height']); K.new(b.outputs[0],p.inputs['Normal']); return m
