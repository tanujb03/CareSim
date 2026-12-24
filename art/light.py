"""A light Mr. Joshi, made from the detailed one: at most 40,000 triangles, one 1024 px picture set, a skeleton, 6 poses.

light.py build                         shape, unwrapping, skeleton and poses  -> out/light.blend
light.py bake <colour|hollows|normal>  one picture from the detailed figure   -> out/bake-<name>.npy   (may run side by side)
light.py export                        everything together                    -> out/joshi.glb
light.py render <W> <H> <samples> <face|full> <pose>...                       -> out/light-<pose>-<view>.png
Needs out/detailed-warm.blend and out/detailed-cold.blend: joshi.py sculpt warm, joshi.py sculpt cold.

The detailed trusting figure is the rest position. The wary one gives the worried face, the held towel and the place of
the hands. Lengths are in metres. R is his right side, at x < 0.
"""
import os, sys, bmesh
from joshi import *
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
OUT=os.environ['OUT']; SIZE=1024; SS=2; LIMIT=40000                       # SS: pictures are baked twice as large, then halved
V=Vector; S=.128                                                          # S: size of the head, as in joshi.py
REST=Matrix.Translation((0,.135,1.315))@Matrix.Rotation(-.06,4,'Z')@Matrix.Rotation(-.05,4,'X')@Matrix.Rotation(.10,4,'Y')
WARY=Matrix.Translation((-.012,.075,1.285))@Matrix.Rotation(-.55,4,'Z')@Matrix.Rotation(.24,4,'X')
SH={'R':V((-.182,.215,1.022)),'L':V((.182,.215,1.022))}; EL={'R':V((-.290,.11,.80)),'L':V((.290,.11,.80))}
SIDE={'R':-1,'L':1}

# ---------------------------------------------------------------- the detailed figure, sorted into pieces
def load(mood):
    with bpy.data.libraries.load(f'{OUT}/detailed-{mood}.blend') as (a,b): names=list(a.objects); b.objects=a.objects
    out=[]
    for n,o in zip(names,b.objects): link(o); o['made']=int(n.split('.')[1]) if '.' in n else 0; out.append(o)      # Blender renames the second set
    bpy.context.view_layer.update(); return out
def mid(o): v=[o.matrix_world@V(c) for c in o.bound_box]; return sum(v,V())/8
def sort(objs):
    P={}
    def add(k,o): P.setdefault(k,[]).append(o)
    for o in objs:
        m=o.data.materials[0].name.split('.')[0]; c=mid(o); n=len(o.data.vertices)
        if m=='skin':
            if c.z<.2: add('foot',o)
            elif c.z<1: add('hand',o)
            elif len(o.modifiers): add('lid',o)
            else: add('face',o)
        elif m=='kurta': add('kurta' if n>5000 else 'cuff' if c.z<.95 else 'collar',o)
        elif m=='hair': add('hair' if n>3000 else 'tuft',o)
        elif m=='sweater2': add('stripe' if c.y<-.05 else 'hem',o)
        else: add(m,o)
    for k in P: P[k].sort(key=lambda o:(round(mid(o).x,4),round(mid(o).z,4),o.name))
    return P
def solid(o,mods=True):
    """a plain mesh in world space"""
    if mods: me=bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    else: me=o.data.copy()
    me.transform(o.matrix_world); 
    if o.matrix_world.determinant()<0: me.flip_normals()
    return smooth(link(bpy.data.objects.new(o.name,me)))
def tree(o): return BVHTree.FromPolygons([v.co for v in o.data.vertices],[tuple(p.vertices) for p in o.data.polygons])
def tris(o): return sum(len(p.vertices)-2 for p in o.data.polygons)

# ---------------------------------------------------------------- making it light
def fewer(o,n,keep=None,strength=.25):
    """at most n triangles; keep(point) from 0 to 1 says where detail matters"""
    for _ in range(12):
        if tris(o)<=n: break
        d=o.modifiers.new('d','DECIMATE'); d.use_collapse_triangulate=True; d.ratio=min(.97,n/tris(o))
        if keep:
            g=o.vertex_groups.new(name='k')
            for v in o.data.vertices: g.add([v.index],max(.001,min(.85,keep(v.co))),'REPLACE')
            d.vertex_group='k'; d.invert_vertex_group=True; d.vertex_group_factor=strength
        bpy.context.view_layer.objects.active=o; bpy.ops.object.modifier_apply(modifier='d'); o.vertex_groups.clear()
    assert tris(o)<=n*1.03,(o.name,tris(o),n); return o
def drop(o,hidden,margin=0):
    """takes away what nobody can see, but keeps this many rings of faces inside the edge"""
    b=bmesh.new(); b.from_mesh(o.data); gone={f for f in b.faces if hidden(f)}
    for _ in range(margin): gone={f for f in gone if all(g in gone for v in f.verts for g in v.link_faces)}
    bmesh.ops.delete(b,geom=[f for f in b.faces if f in gone],context='FACES'); b.to_mesh(o.data); b.free(); return o
def under(T,far):
    """is this face hidden just below that surface?"""
    def out(p,n): hit,nn,_,_=T.ray_cast(p+n*.0005,n,far); return hit is not None and nn.dot(n)>0      # not a sleeve that only faces the sweater
    return lambda f: all(out(p,f.normal) for p in [f.calc_center_median()]+[v.co for v in f.verts])
def thin(o,along,around,around0,cyc=False,tip=0):
    """a lighter tube from the same points. Works because sculpt.tube makes ring after ring, after the two end caps"""
    me=o.data; n=len(me.vertices); assert n%around0==0; steps=n//around0-(0 if cyc else 2); at=[round(i*(steps if cyc else steps-1)/along) for i in range(along if cyc else along+1)]; ring=[round(k*around0/around) for k in range(around)]
    skip=0 if cyc else 2; P=[me.vertices[(a+skip)*around0+r].co.copy() for a in at for r in ring]; F=[]; m=len(at)
    for i in range(m if cyc else m-1):
        for k in range(around): F.append((i*around+k,i*around+(k+1)%around,((i+1)%m)*around+(k+1)%around,((i+1)%m)*around+k))
    if not cyc and tip:                                                    # a rounded end: one more point beyond each end
        for i,j in((0,1),(m-1,m-2)):
            a,b=(sum(P[q*around:(q+1)*around],V())/around for q in(i,j)); rad=(P[i*around]-a).length; P.append(a+(a-b).normalized()*rad*tip); F+=[(i*around+k,i*around+(k+1)%around,len(P)-1) for k in range(around)]
    elif not cyc: F+=[tuple(range(around))[::-1],tuple((m-1)*around+k for k in range(around))]
    q=bpy.data.meshes.new('thin'); q.from_pydata(P,[],F); q.transform(o.matrix_world); x=link(bpy.data.objects.new(o.name,q)); b=bmesh.new(); b.from_mesh(q); bmesh.ops.recalc_face_normals(b,faces=b.faces); b.to_mesh(q); b.free(); return smooth(x)

# ---------------------------------------------------------------- unwrapping
def islands(b,lab):
    seen={}; parts=[]
    for f in b.faces:
        if f.index in seen: continue
        seen[f.index]=len(parts); P=[f]
        for q in P:
            for e in q.edges:
                for g in e.link_faces:
                    if g.index not in seen and lab[g.index]==lab[f.index]: seen[g.index]=len(parts); P.append(g)
        parts.append(P)
    return seen,parts
def unwrap(o,label,weight):
    """cut where the label changes, flatten each part, and size it by weight(label)"""
    me=o.data; b=bmesh.new(); b.from_mesh(me); b.faces.ensure_lookup_table(); lab=[label(f) for f in b.faces]
    for _ in range(4):                                                    # straighten ragged cuts
        new=list(lab)
        for f in b.faces:
            near=[lab[g.index] for e in f.edges for g in e.link_faces if g is not f]
            for x in set(near):
                if near.count(x)>=2 and near.count(x)>near.count(lab[f.index]): new[f.index]=x
        lab=new
    whole=sum(f.calc_area() for f in b.faces)
    while True:                                                           # a part too small to matter joins the neighbour it touches most
        seen,parts=islands(b,lab); small=[]
        for i,P in enumerate(parts):
            if sum(f.calc_area() for f in P)>whole*.03: continue
            near={}
            for f in P:
                for e in f.edges:
                    for g in e.link_faces:
                        if seen[g.index]!=i: near[lab[g.index]]=near.get(lab[g.index],0)+e.calc_length()
            if near: small.append((len(P),i,max(sorted(near),key=near.get)))
        if not small: break
        _,i,to=min(small)
        for f in parts[i]: lab[f.index]=to
    for e in b.edges: e.seam=len(e.link_faces)==2 and lab[e.link_faces[0].index]!=lab[e.link_faces[1].index]
    k=len(parts)
    b.to_mesh(me); b.free()
    if not me.uv_layers: me.uv_layers.new(name='UVMap')
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.unwrap(method='MINIMUM_STRETCH',iterations=40,margin=.01); bpy.ops.object.mode_set(mode='OBJECT')
    uv=np.empty(len(me.loops)*2); me.uv_layers[0].data.foreach_get('uv',uv); uv=uv.reshape(-1,2)
    A3=np.zeros(k); A2=np.zeros(k); loops=[[] for _ in range(k)]; w=[0]*k
    for p in me.polygons:
        q=uv[list(p.loop_indices)]; i=seen[p.index]; A3[i]+=p.area; A2[i]+=abs(sum(q[a][0]*q[a-1][1]-q[a-1][0]*q[a][1] for a in range(len(q))))/2; loops[i]+=list(p.loop_indices); w[i]=weight(lab[p.index])
    usual=np.median(A2/A3)
    for i in range(k): uv[loops[i]]*=math.sqrt(A3[i]/A2[i])*w[i] if A2[i]/A3[i]>usual*.01 else 0      # a sliver gets one spot
    me.uv_layers[0].data.foreach_set('uv',uv.ravel()); return k
STRIP=.032                                                                # a strip at the foot of the picture holds the plain colours
PLAIN={'hair':'F1EEE8','kurta':'EFE9DC','skin':'9C5F3B','sweater2':'6A2A20','eye':'F3EEE3','iris':'24130D','glint':'FFFFFF','frame':'2B1A12'}
def plain(o,name):
    """a piece with one colour needs one spot of the picture"""
    if not o.data.uv_layers: o.data.uv_layers.new(name='UVMap')
    x=(list(PLAIN).index(name)+.5)/len(PLAIN)
    for l in o.data.uv_layers[0].data: l.uv=(x,STRIP/2)
def covered(objs):
    a=0
    for o in objs:
        uv=o.data.uv_layers[0].data
        for p in o.data.polygons: q=[uv[l].uv for l in p.loop_indices]; a+=abs(sum(q[i][0]*q[i-1][1]-q[i-1][0]*q[i][1] for i in range(len(q))))/2
    return a
def pack(objs,fine=200):
    """lays all parts out on one square. Each part becomes a mask of small cells; the largest goes first, as low as it fits.
    Blender's own packer needs a minute for this"""
    parts=[]
    for o in objs:
        me=o.data; b=bmesh.new(); b.from_mesh(me); b.faces.ensure_lookup_table(); L=b.loops.layers.uv[0]
        seen=set(); groups=[]
        for f in b.faces:
            if f in seen: continue
            P=[f]; seen.add(f)
            for q in P:
                for g in (g for e in q.edges if not e.seam for g in e.link_faces):
                    if g not in seen: seen.add(g); P.append(g)
            groups.append(P)
        for P in groups: parts.append((o,[l.index for f in P for l in f.loops],[[l.index for l in f.loops] for f in P]))
        b.to_mesh(me); b.free()
    UV={o.name:np.array([tuple(l.uv) for l in o.data.uv_layers[0].data]) for o in objs}; area=covered(objs); cell=math.sqrt(area/.62)/fine; items=[]
    for o,ls,F in parts:
        q=UV[o.name][ls]/cell; best=min(range(0,90,3),key=lambda d:np.ptp(q@np.array(((math.cos(math.radians(d)),-math.sin(math.radians(d))),(math.sin(math.radians(d)),math.cos(math.radians(d))))),axis=0).prod()); masks=[]
        for t in range(4):
            c,sn=math.cos(math.radians(best+90*t)),math.sin(math.radians(best+90*t)); R=np.array(((c,-sn),(sn,c))); p=q@R; lo=p.min(0)-1.5; p-=lo; m=np.zeros(np.ceil(p.max(0)+1.5).astype(int)[::-1],bool); where={l:k for k,l in enumerate(ls)}
            for f in F:
                f=p[[where[l] for l in f]]
                for a,b_,c_ in ((f[0],f[k],f[k+1]) for k in range(1,len(f)-1)):
                    n=int(max(abs(b_-a).max(),abs(c_-a).max(),abs(c_-b_).max())*2)+2; g=np.linspace(0,1,n); u,v=np.meshgrid(g,g); keep=u+v<=1.0001; z=(a+u[keep][:,None]*(b_-a)+v[keep][:,None]*(c_-a)).astype(int); m[z[:,1],z[:,0]]=True
            d=m.copy(); d[1:]|=m[:-1]; d[:-1]|=m[1:]; m=d.copy(); d[:,1:]|=m[:,:-1]; d[:,:-1]|=m[:,1:]; masks.append((d,p))
        items.append((o,ls,masks))
    items.sort(key=lambda i:(-i[2][0][0].sum(),i[0].name,i[1][0])); 
    def fits(N):
        H=int(N*(1-STRIP-.006)); full=np.zeros((H,N),np.float32); out=[]
        for o,ls,masks in items:
            best=None; Ff=np.fft.rfft2(full)
            for t,(m,p) in enumerate(masks):
                h,w=m.shape
                if h>H or w>N: continue
                hit=np.fft.irfft2(Ff*np.conj(np.fft.rfft2(m.astype(np.float32),(H,N))),(H,N))[:H-h+1,:N-w+1]; ok=np.argwhere(hit<.5)
                if len(ok): y,x=ok[0]; best=min(best or (9e9,),(y+h*.5,x,t,y))
            if best is None: return None
            _,x,t,y=best; m,p=masks[t]; full[y:y+m.shape[0],x:x+m.shape[1]]+=m; out.append((o,ls,p+(x,y)))
        return out
    lo,hi,done=int(fine*.85),int(fine*1.6),None
    while hi-lo>2:
        N=(lo+hi)//2; got=fits(N)
        if got: hi,done=N,(N,got)
        else: lo=N
    N,got=done
    for o,ls,p in got: UV[o.name][ls]=np.array((0,STRIP+.004))+p/N
    for o in objs: o.data.uv_layers[0].data.foreach_set('uv',UV[o.name].ravel())

# ---------------------------------------------------------------- skeleton
def ramp(a,b,x): t=min(1,max(0,(x-a)/(b-a))); return t*t*(3-2*t)
def frame(d,n): z=d.normalized(); x=(n-z*n.dot(z)).normalized(); y=z.cross(x); return Matrix((x,y,z)).transposed().to_4x4()
def bones(hands):
    """name -> (parent, rest matrix). The joint is the origin; z points along the bone"""
    T=Matrix.Translation; B={'root':(None,T((0,.2,.5))),'spine':('root',T((0,.22,.62))),'chest':('spine',T((0,.22,.82))),'neck':('chest',T((0,.185,1.10))),'head':('neck',T((0,.150,1.215)))}
    for k,s in SIDE.items():
        W=hands[k].translation; n=(EL[k]-SH[k]).cross(W-EL[k])
        B[f'clav{k}']=('chest',T((s*.05,.225,1.05))); B[f'upper{k}']=(f'clav{k}',T(SH[k])@frame(EL[k]-SH[k],n)); B[f'fore{k}']=(f'upper{k}',T(EL[k])@frame(W-EL[k],n)); B[f'wrist{k}']=(f'fore{k}',T(W)@frame(W-EL[k],n)); B[f'hand{k}']=(f'wrist{k}',hands[k].copy())
        f=.115; B[f'finger{k}']=(f'hand{k}',hands[k]@T((0,0,.27*f))); B[f'tip{k}']=(f'finger{k}',hands[k]@T((0,-.08*f,.55*f)))
        c=REST@(V((s*.315,-.665,0))*S); B[f'eye{k}']=('head',T(c)@REST.to_3x3().to_4x4()); B[f'lid{k}']=('head',T(c)@REST.to_3x3().to_4x4())
        B[f'thigh{k}']=('root',T((s*.10,.20,.585))); B[f'shin{k}']=(f'thigh{k}',T((s*.155,-.245,.565))); B[f'foot{k}']=(f'shin{k}',T((s*.15,-.215,.12)))
    B['held']=('root',T((0,-.17,.80))); B['folded']=('root',T((0,-.085,.694))); return B
def seg(p,a,b): t=max(0,min(1,(p-a).dot(b-a)/(b-a).length_squared)); return (p-a-(b-a)*t).length
def torso(p):
    a=ramp(.60,.74,p.z); c=ramp(.74,.94,p.z); return {'root':1-a,'spine':a*(1-c),'chest':a*c}
def blend(*parts):
    w={}
    for k,d in parts:
        for b,x in d.items(): w[b]=w.get(b,0)+x*k
    return w
THUMB=((-.24,-.02,-.16),(-.40,-.14,.04),(-.44,-.24,.26)); INDEX=((-.255,0,.26),(-.275,-.08,.52),(-.29,-.21,.66),(-.30,-.34,.735))      # as hand_mesh lays them, thumb at x < 0
def weigher(hands,Tsw):
    """Tsw: the sweater as one sheet. What lies under it moves with it, what comes out of it is sleeve"""
    def sleeve(p):
        k='R' if p.x<0 else 'L'; a,e,w=SH[k],EL[k],hands[k].translation
        if p.z<.70: return torso(p)                                      # his lap lies close under his forearms, but is no sleeve
        n=((e-a).normalized()+(w-e).normalized()).normalized(); lower=ramp(-.055,.055,(p-e).dot(n)); up=(p-a).dot((e-a).normalized())
        hit,nn,_,_=Tsw.find_nearest(p); arm=ramp(-.03,.09,up)*max(ramp(-.006,.014,(p-hit).dot(nn)),ramp(.12,.18,up)*ramp(.10,.07,min(seg(p,a,e),seg(p,e,w)))*ramp(-.03,.0,(p-hit).dot(nn)))
        return blend((1-arm,knit(p)),(arm*(1-lower),{f'upper{k}':1}),(arm*lower,{f'fore{k}':1}))
    def cuff(p): return {'foreR' if p.x<0 else 'foreL':1}
    def knit(p):                                                          # the shoulder edge of the sweater goes a little with the shoulder
        k='R' if p.x<0 else 'L'; c=ramp(.09,.19,abs(p.x))*ramp(.92,1.04,p.z)*.55; return blend((1-c,torso(p)),(c,{f'clav{k}':1}))
    def face(p):
        q=REST.inverted()@p/S; h=ramp(-1.32,-.86,q.z+.12*q.y); n=ramp(-1.62,-1.30,q.z); return blend((h,{'head':1}),((1-h)*n,{'neck':1}),((1-h)*(1-n),{'chest':1}))
    def hand(p):
        k='R' if p.x<0 else 'L'; q=hands[k].inverted()@p/.115; u=V((q.x*SIDE[k],q.y,q.z)); near=lambda L:min(seg(u,V(a),V(b)) for a,b in zip(L,L[1:])); f=ramp(.20,.36,q.z)*ramp(-.05,.05,near(THUMB)-near(INDEX)); t=ramp(.48,.62,q.z-.2*q.y); W=hands[k].translation; a=ramp(.055,.005,(W-p).dot((W-EL[k]).normalized()))
        return blend((1-a,{f'wrist{k}':1}),(a*(1-f),{f'hand{k}':1}),(a*f*(1-t),{f'finger{k}':1}),(a*f*t,{f'tip{k}':1}))
    def leg(p):
        k='R' if p.x<0 else 'L'; s=ramp(-.17,-.27,p.y)*ramp(.62,.50,p.z); return {f'thigh{k}':1-s,f'shin{k}':s}
    side=lambda n:(lambda p:{n+('R' if p.x<0 else 'L'):1}); one=lambda n:(lambda p:{n:1})
    return dict(kurta=sleeve,cuff=cuff,sweater=knit,hem=knit,collar=torso,face=face,hand=hand,pyjama=leg,foot=side('foot'),lid=side('lid'),eye=side('eye'),iris=side('eye'),glint=side('eye'),hair=one('head'),tuft=one('head'),frame=one('head'),held=one('held'),folded=one('folded'))

# ---------------------------------------------------------------- the worried face
MOVES=[((s*.41,-.72,-.27),(0,.02,-.05),.17) for s in(-1,1)]+[((s*.24,-.80,-.61),(0,0,-.09),.10) for s in(-1,1)]+[((s*.31,-.84,-.13),(0,0,-.05),.09) for s in(-1,1)]+[((s*.45,-.70,-.60),(-s*.05,0,-.03),.12) for s in(-1,1)]
def worried(o,cold):
    """moves each point of the light face as the detailed one moves, then lays it on the detailed worried face"""
    T=tree(cold); inv=REST.inverted(); out=[]
    for v in o.data.vertices:
        q=inv@v.co/S; d=V()
        for c,m,r in MOVES: d+=V(m)*math.exp(-((q-V(c)).length/r)**2)
        p=REST@((q+d)*S); hit,n,_,far=T.find_nearest(p); out.append(hit if hit and far<.02 and q.z>-.95 else v.co.copy())
    return out

# ---------------------------------------------------------------- poses
def arm(rest,k,shoulder,hand,pole):
    """two bones that reach the hand; the elbow points towards the pole"""
    a,e,w=(rest[f'{b}{k}'].translation for b in('upper','fore','hand')); l1,l2=(e-a).length,(w-e).length; A,W=shoulder,hand.translation; d=min((W-A).length,(l1+l2)*.999); u=(W-A).normalized()
    x=(l1*l1-l2*l2+d*d)/(2*d); y=math.sqrt(max(0,l1*l1-x*x)); q=pole-A; q=(q-u*q.dot(u)).normalized(); E=A+u*x+q*y; n=(E-A).cross(W-E)
    return Matrix.Translation(A)@frame(E-A,n),Matrix.Translation(E)@frame(W-E,n)
def about(point,rot): return Matrix.Translation(point)@rot@Matrix.Translation(-point)
def turn(x=0,y=0,z=0): return Matrix.Rotation(z,4,'Z')@Matrix.Rotation(x,4,'X')@Matrix.Rotation(y,4,'Y')
def facing(loc,fwd,palm):
    z=V(fwd).normalized(); y=-(V(palm)-z*V(palm).dot(z)).normalized(); return Matrix.Translation(loc)@Matrix((y.cross(z),y,z)).transposed().to_4x4()
def pose(B,hunch=0,head=REST,look=(0,0),lids=0,hands=None,curl=0,pole=None,towel='folded',shift=(0,0,0),dropped=(0,0,0)):
    """where every bone goes, in world space. hunch 1 is the wary figure's back"""
    R={k:m for k,(_,m) in B.items()}; P=dict(R)
    s=about(R['spine'].translation,turn(x=.052*hunch)); P['spine']=s@R['spine']; c=s@about(R['chest'].translation,turn(x=.070*hunch)); P['chest']=c@R['chest']
    H=head@REST.inverted(); P['head']=H@R['head']; n0,n1=c@R['neck'].translation,P['head'].translation; r=(R['head'].translation-R['neck'].translation).rotation_difference(n1-n0).to_matrix().to_4x4(); yaw=Matrix.Rotation((H.to_euler('YXZ').z)*.4,4,'Z'); P['neck']=Matrix.Translation(n0)@r@yaw@R['neck'].to_3x3().to_4x4()
    for k,sd in SIDE.items():
        a=c@about(R[f'clav{k}'].translation,turn(y=sd*.035*hunch)); P[f'clav{k}']=a@R[f'clav{k}']; W=(hands or {}).get(k,R[f'hand{k}'])
        P[f'upper{k}'],P[f'fore{k}']=arm(R,k,a@SH[k],W,V((pole or {}).get(k,EL[k]))); P[f'hand{k}']=W
        q=W.to_3x3()@R[f'hand{k}'].to_3x3().inverted()@R[f'wrist{k}'].to_3x3(); z=(P[f'fore{k}'].to_3x3()@V((0,0,1))); P[f'wrist{k}']=Matrix.Translation(W.translation)@((q@V((0,0,1))).rotation_difference(z).to_matrix()@q).to_4x4()
        P['bend'+k]=round(math.degrees(z.angle(W.to_3x3()@V((0,0,1)))))
        f=W@R[f'hand{k}'].inverted(); g=f@R[f'finger{k}']@Matrix.Rotation(curl*.45,4,'X'); P[f'finger{k}']=g; P[f'tip{k}']=g@R[f'finger{k}'].inverted()@R[f'tip{k}']@Matrix.Rotation(curl*.8,4,'X')
        P[f'eye{k}']=H@R[f'eye{k}']@Matrix.Rotation(look[0],4,'Z')@Matrix.Rotation(look[1],4,'X'); P[f'lid{k}']=H@R[f'lid{k}']@Matrix.Rotation(sd*.10*min(1,lids),4,'Y')@Matrix.Rotation(.12*lids,4,'X')
    for t in('held','folded'): P[t]=Matrix.Translation(dropped if t=='held' and towel!='held' else shift)@R[t]@Matrix.Scale(1 if t==towel else .0001,4)
    return P
def at_camera(head,camera=V((-.43,-1.76,1.262))):
    """how far his eyes turn to meet the camera of the screen Practice, where home.py seats him"""
    seat=Matrix.Translation((.02,.13,-.022))@Matrix.Rotation(-.16,4,'Z'); d=(head.inverted()@seat.inverted()@camera)/S-V((0,-.665,0)); d.normalize(); return math.atan2(d.x,-d.y),math.asin(-d.z)-math.atan2(.012,.14)
def poses(B,cold):
    """name -> (bones, worry). Names follow the body cues in the design: section 12.1 and the example in the API contract"""
    cold={k:Matrix.Translation((0,-.007,0))@m for k,m in cold.items()}                                # the towel lies a little further from his lap, and so do his hands
    wary=dict(hunch=1,shift=(0,-.008,0),hands=cold,curl=.25,pole={'R':(-.34,.09,.79),'L':(.34,.08,.77)},towel='held')
    loose={k:Matrix.Translation((SIDE[k]*.002,-.008,-.026))@m for k,m in cold.items()}
    opened={k:facing(V((sd*.165,-.150,.800)),(-sd*.50,-.78,.30),(-sd*.10,-.50,.86)) for k,sd in SIDE.items()}
    T=Matrix.Translation; tucked={'R':(-.31,.17,.70),'L':(.31,.17,.70)}
    for k,sd in SIDE.items():                                                                       # palms as far up as a person turns them, and no further
        for _ in range(3):
            P=pose(B,hands=opened,pole=tucked); w=opened[k].translation; axis=(w-P[f'fore{k}'].translation).normalized(); opened[k]=about(w,Matrix.Rotation(math.radians(turned_out(P,k)-80)*sd,4,axis))@opened[k]
    return {
      'wary':           (pose(B,**wary,head=WARY,look=(-.37,.30),lids=1),1),
      'looks_to_window':(pose(B,**wary,head=T((-.020,.085,1.292))@turn(z=-.95,x=.02),look=(-.22,.02),lids=.5),1),
      'looks_down':     (pose(B,**wary,head=T((-.004,.068,1.278))@turn(z=-.12,x=.40),look=(-.05,.32),lids=1.3),1),
      'looks_up':       (pose(B,hunch=.55,hands=loose,curl=.05,pole=wary['pole'],towel='held',shift=(0,-.012,-.022),head=T((-.006,.100,1.300))@turn(z=-.10,x=-.03,y=.05),look=(.02,-.05),lids=.1),.55),
      'settled':        (pose(B,look=at_camera(REST),lids=-.45,dropped=(0,.11,-.24)),0),
      'open_hands':     (pose(B,hands=opened,curl=-.45,pole=tucked,head=T((0,.130,1.317))@turn(z=.03,x=-.03,y=-.06)),0)}

NEXT=(('wary','looks_to_window'),('wary','looks_down'),('wary','looks_up'),('looks_up','settled'),('settled','open_hands'))
def between(B,P,Q,t):
    """the pose part of the way from P to Q, worked out as the browser does it: each bone turns the short way, inside its parent"""
    out={}
    for n,(p,_) in B.items():
        a,b=((M[p].inverted()@M[n] if p else M[n]) for M in(P,Q)); l=Matrix.Translation(a.translation.lerp(b.translation,t))@a.to_quaternion().slerp(b.to_quaternion(),t).to_matrix().to_4x4(); out[n]=out[p]@l if p else l
    return out
def turned_out(P,k):
    """how far his forearm is turned, in degrees. 0: thumb on top. Above 0: palm up. Below 0: palm down. A person reaches about 90 each way"""
    a,e,w=(P[f'{b}{k}'].translation for b in('upper','fore','hand')); z=(w-e).normalized(); flat=lambda v:(v-z*v.dot(z)).normalized()
    top=flat(a-e); thumb=flat(P[f'hand{k}'].to_3x3()@V((-SIDE[k],0,0))); out=top.cross(z)*SIDE[k]
    return math.degrees(math.atan2(thumb.dot(out),thumb.dot(top)))
def check_wrists(B,poses):
    bad=[]
    for p,q in NEXT:
        for k in 'RL':
            way=[turned_out(between(B,poses[p][0],poses[q][0],i/8),k) for i in range(9)]; print(f'{p} to {q}, {k}: forearm turned',*[round(x) for x in way])
            if max(map(abs,way))>95: bad.append((p,q,k))
    return bad
# ---------------------------------------------------------------- jobs
def forearm_hand(k,hand,skin):
    """his hand again, with a forearm long enough to disappear into the sleeve"""
    e=EL[k]; w=hand.translation; d=hand.to_3x3().inverted()@(e+(w-e)*.64-w)/.115; o=hand_mesh('relax',{'skin':skin},SIDE[k],(d.x*SIDE[k],d.y,d.z)); o.matrix_world=hand; bpy.context.view_layer.update(); return o
CUFF=((.196,.050),(.212,.0545),(.226,.055),(.238,.0515),(.247,.044),(.2505,.035),(.249,.027),(.245,.016))    # along the arm from the elbow, and out from its middle
def cuff(k,w,n=26):
    """the turned end of the sleeve, closed round the wrist"""
    f=Matrix.Translation(EL[k])@frame(w-EL[k],V((0,0,1))); me=bpy.data.meshes.new('cuff'); me.from_pydata([f@V((r_*math.cos(a),r_*math.sin(a),z)) for z,r_ in CUFF for a in [i*2*math.pi/n for i in range(n)]],[],[(i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j) for i in range(len(CUFF)-1) for j in range(n)]); return smooth(link(bpy.data.objects.new('cuff',me)))
def build():
    bpy.ops.wm.read_factory_settings(use_empty=True); warm,cold=load('warm'),load('cold'); W,C=sort(warm),sort(cold)
    skin=W['hand'][0].data.materials[0]
    print({k:len(v) for k,v in W.items()},{k:len(v) for k,v in C.items()})
    hands={k:W['hand'][i].matrix_world.copy() for i,k in enumerate('RL')}; chands={k:C['hand'][i].matrix_world.copy() for i,k in enumerate('RL')}
    for m in(hands,chands):
        for k in m: m[k]=Matrix.Translation(m[k].translation)@m[k].to_3x3().normalized().to_4x4()
    for i,k in enumerate('RL'): bpy.data.objects.remove(W['hand'][i]); W['hand'][i]=forearm_hand(k,hands[k],skin)
    B=bones(hands); toRest=REST@WARY.inverted(); inv=REST.inverted()
    coldface=solid(C['face'][0]); coldface.data.transform(toRest)
    high={}; low=[]                                                       # (object, kind, detailed piece or None)
    def piece(kind,o,src=None,label=None,weight=None,colour=None):
        o['kind']=kind; o.name=f'low-{kind}-{len(low)}'
        if src: src.name=f'high-{len(low)}'; o['high']=src.name; unwrap(o,label,weight)
        else: plain(o,colour)
        low.append(o); return o
    sweater=solid(W['sweater'][0]); kurta=solid(W['kurta'][0]); hair=solid(W['hair'][0]); Tsw,Tk,Th,Tone=tree(sweater),tree(kurta),tree(hair),tree(solid(W['sweater'][0],False))
    # face: the front keeps most of the detail; under the hair nothing is kept
    src=solid(W['face'][0]); o=solid(W['face'][0]); hu=lambda p:inv@p/S
    drop(o,under(Th,.05),4); fewer(o,10400,lambda p:1 if hu(p).y<-.35 and -.9<hu(p).z<.5 else .8 if -1<hu(p).z<-.25 and hu(p).y<.3 else .35 if hu(p).z>-.9 else .25)
    def lf(f): q=hu(f.calc_center_median()); return ('neckF' if q.y<.25 else 'neckB') if q.z<-.93+.25*max(0,-q.y-.2) else 'front' if q.y<-.28 and q.z<.24 else 'top' if q.y<.12 else 'back'
    piece('face',o,src,lf,lambda l:{'front':2.7,'top':1.5,'back':.6,'neckF':1.2,'neckB':.4}[l]); face=o; morph={o.name:worried(o,coldface)}
    o=fewer(solid(W['hair'][0]),4400); piece('hair',o,hair,lambda f:('R' if f.calc_center_median().x<0 else 'L')+('out' if f.normal.dot(f.calc_center_median()-REST.translation)>0 else 'in'),lambda l:1.1 if 'out' in l else .25)
    # clothes
    near=KDTree(sum(len(h.data.vertices) for h in W['hem'])); hid=under(Tsw,.05)
    for h in W['hem']:
        for v in h.data.vertices: near.insert(h.matrix_world@v.co,0)
    near.balance()
    o=drop(solid(W['kurta'][0]),lambda f:hid(f) and near.find(f.calc_center_median())[2]>.035); fewer(o,5800)
    def lk(f):
        p=f.calc_center_median(); k='R' if p.x<0 else 'L'; a,e,w=SH[k],EL[k],hands[k].translation
        if abs(p.x)>.12 and min(seg(p,a,e),seg(p,e,w))<.09: c=a if seg(p,a,e)<seg(p,e,w) else w; t=(p-e).dot((c-e).normalized()); return k+('F' if (p-e-(c-e).normalized()*t).dot(V((0,-1,.55)))>-.012 else 'B')
        return ('lapF' if f.normal.z>-.35 else 'lapB') if p.z<.85 else ('neckF' if p.y<.24 else 'neckB')
    piece('kurta',o,kurta,lk,lambda l:{'F':1.0,'B':.5}.get(l[1:],1.0 if l in('lapF','neckF') else .35))
    o=fewer(solid(W['sweater'][0],False),2500); piece('sweater',o,sweater,lambda f:'F' if f.calc_center_median().y<.20 else 'B',lambda l:1.75 if l=='F' else .55)
    src=solid(W['pyjama'][0]); o=drop(solid(W['pyjama'][0]),under(Tk,.05),4); fewer(o,1600)
    def lp(f): p=f.calc_center_median(); s='R' if p.x<0 else 'L'; return s+('F' if (p.y<-.225 if p.z<.50 else f.normal.z>-.2 or p.y<-.25) else 'B')
    piece('pyjama',o,src,lp,lambda l:1.0 if l[1]=='F' else .4)
    for i,k in enumerate('RL'):
        src=solid(W['hand'][i]); o=fewer(solid(W['hand'][i]),2100); m=hands[k].to_3x3().inverted(); piece('hand',o,src,lambda f:'top' if (m@f.normal).y>-.1 else 'palm',lambda l:1.5 if l=='top' else 1.0)
        src=solid(W['foot'][i]); o=fewer(solid(W['foot'][i]),350); piece('foot',o,src,lambda f:'up' if f.normal.z>-.35 else 'sole',lambda l:.9 if l=='up' else .25)
        piece('cuff',cuff(k,hands[k].translation),colour='kurta'); piece('collar',fewer(solid(W['collar'][i]),160),colour='kurta')
        piece('lid',fewer(solid(W['lid'][i]),300),colour='skin'); piece('eye',fewer(solid(W['eye'][i]),160),colour='eye'); piece('iris',fewer(solid(W['iris'][i]),80),colour='iris'); piece('glint',fewer(solid(W['glint'][i]),40),colour='glint')
    for h in W['hem']: piece('hem',fewer(solid(h),320),colour='sweater2')
    # brows, moustache, loose hair: the same points in both faces, so the worried one is exact
    for a in W['tuft']:
        piece('tuft',thin(a,4,5,12,tip=1.3),colour='hair')
    for g in W['frame']:
        ring=len(g.data.vertices)==1440; piece('frame',thin(g,24 if ring else 8,4,12,ring),colour='frame')
    # towels
    slab=lambda f:'top' if f.normal.z>.4 else 'under' if f.normal.z<-.4 else 'edge'
    for t in W['towel']: src=solid(t); piece('folded',fewer(solid(t),260),src,slab,lambda l:{'top':.8,'edge':.8,'under':.2}[l])
    for t in W['stripe']: piece('folded',fewer(solid(t),44),colour='sweater2')
    src=solid(C['towel'][0]); piece('held',fewer(solid(C['towel'][0]),1500),src,lambda f:'F' if f.normal.y<.15 else 'B',lambda l:1.15 if l=='F' else .3)
    for t in C['stripe']: piece('held',thin(t,22,4,10),colour='sweater2')
    # tufts again for the worried face, matched by the order they were made in
    num=lambda o:o['made']
    lows=[o for o in low if o['kind']=='tuft']; wo=sorted(range(len(W['tuft'])),key=lambda i:num(W['tuft'][i])); co=sorted(C['tuft'],key=num)
    for i,c in zip(wo,co): x=thin(c,4,5,12,tip=1.3); x.data.transform(toRest); q=[v.co.copy() for v in x.data.vertices]; assert max((u-v.co).length for u,v in zip(q,lows[i].data.vertices))<.02; morph[lows[i].name]=q; bpy.data.objects.remove(x)
    print('tris',{k:sum(tris(o) for o in low if o['kind']==k) for k in dict.fromkeys(o['kind'] for o in low)},'all',sum(map(tris,low)))
    pack([o for o in low if 'high' in o])
    c=covered([o for o in low if 'high' in o]); print('picture used',round(c,3)); assert c>.45 and sum(map(tris,low))<=LIMIT
    weigh=weigher(hands,Tone)
    # keep what is needed
    keep={o.name for o in low}|{o['high'] for o in low if 'high' in o}
    for o in list(bpy.data.objects):
        if o.name not in keep: bpy.data.objects.remove(o)
    P=poses(B,chands); bad=check_wrists(B,P); assert not bad,('no human wrist turns this way',bad)
    rig(low,B,weigh,morph,P); bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/light.blend')

GLOSSY=('eye','iris','glint','frame')
def rig(low,B,weigh,morph,P):
    A=bpy.data.armatures.new('joshi'); a=link(bpy.data.objects.new('joshi',A)); bpy.context.view_layer.objects.active=a; bpy.ops.object.mode_set(mode='EDIT')
    for n,(p,m) in B.items(): e=A.edit_bones.new(n); e.head=(0,0,0); e.tail=(0,.05,0); e.matrix=m; e.parent=A.edit_bones[p] if p else None
    bpy.ops.object.mode_set(mode='OBJECT')
    for o in low:
        f=weigh[o['kind']]; groups={}
        for v in o.data.vertices:
            w={b:x for b,x in f(v.co).items() if x>.01}; top=sorted(w.items(),key=lambda q:-q[1])[:4]; s=sum(x for _,x in top)
            for b,x in top: groups.setdefault(b,[]).append((v.index,x/s))
        for b in sorted(groups):
            g=o.vertex_groups.new(name=b)
            for i,x in groups[b]: g.add([i],x,'REPLACE')
        o.shape_key_add(name='Basis',from_mix=False)
        if o.name in morph:
            k=o.shape_key_add(name='worried',from_mix=False)
            for i,c in enumerate(morph[o.name]): k.data[i].co=c
        o.parent=a; m=o.modifiers.new('a','ARMATURE'); m.object=a
    a.animation_data_create(); R={n:m for n,(_,m) in B.items()}
    bpy.context.scene['worry']=repr({n:w for n,(_,w) in P.items()})
    for name,(pos,_) in P.items():
        act=bpy.data.actions.new(name); act.use_fake_user=True; a.animation_data.action=act
        print(name,'wrists bend',pos.get('bendR'),pos.get('bendL'),'degrees')
        for n,(p,_) in B.items():
            pb=a.pose.bones[n]; pb.rotation_mode='QUATERNION'; L=(R[p].inverted()@R[n]) if p else R[n]; M_=(pos[p].inverted()@pos[n]) if p else pos[n]
            loc,q,sc=(L.inverted()@M_).decompose(); pb.location,pb.rotation_quaternion,pb.scale=loc,q,sc
            for ch in('location','rotation_quaternion','scale'): pb.keyframe_insert(ch,frame=0)
if __name__=='__main__':
    job=sys.argv[1]
    if job=='build': build()
    else:
        import light_out; light_out.JOBS[job](*sys.argv[2:])
