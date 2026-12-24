"""Garland flowers and the clay hand, in the same material as Mr. Joshi. Usage: python flowers.py <name|all> <size> <samples>"""
import os, sys
from sculpt import *
D=os.path.dirname(os.path.abspath(__file__)); WHICH,SIZE,S=sys.argv[1],int(sys.argv[2]),int(sys.argv[3])
def scene(scale):
    bpy.ops.wm.read_factory_settings(use_empty=True); s=bpy.context.scene; r=s.render; r.engine='CYCLES'; s.cycles.samples=S; s.cycles.use_denoising=True; r.film_transparent=True; r.resolution_x=r.resolution_y=SIZE; s.view_settings.view_transform='Standard'; s.view_settings.exposure=-.32
    w=bpy.data.worlds.new('w'); s.world=w; w.use_nodes=True; b=w.node_tree.nodes['Background']; b.inputs[0].default_value=(.80,.92,.90,1); b.inputs[1].default_value=.6
    for p,e,z,c in(((-3,-4,4.6),420,1.6,(1,.90,.74)),((4,-3,.5),70,3,(.72,.88,1)),((1,3,3),160,1.5,(1,.95,.85))): l=bpy.data.lights.new('l','AREA'); l.energy=e; l.size=z; l.color=c; o=link(bpy.data.objects.new('l',l)); o.location=p; o.rotation_euler=(-Vector(p)).to_track_quat('-Z','Y').to_euler()
    c=bpy.data.cameras.new('c'); c.type='ORTHO'; c.ortho_scale=scale; o=link(bpy.data.objects.new('c',c)); o.location=(0,-6,0); o.rotation_euler=(math.pi/2,0,0); s.camera=o; return s
def ruffle(P0, d, f, q, m, curl, R):
    """one marigold petal: a small fan with a ruffled, curling edge"""
    d=d.normalized(); f=(f-d*f.dot(d)).normalized(); x=f.cross(d); V=[];F=[]; a,b=12,7; ph=R.uniform(0,6)
    for j in range(b+1):
        for i in range(a+1):
            u=i/a-.5; v=j/b; w=.30+.95*v**.8; rim=(.055*math.sin(u*19+ph)+.03*math.sin(u*37+ph*2))*v**3; V.append(P0+x*(u*w*q)+d*((v*1.0-.42*u*u*v+rim)*q)+f*((curl*v*v-.55*u*u*v+.10*math.sin(u*15+ph)*v*v)*q))
    for j in range(b):
        for i in range(a): k=j*(a+1)+i; F.append((k,k+1,k+a+2,k+a+1))
    me=bpy.data.meshes.new('p'); me.from_pydata([tuple(v) for v in V],[],F); o=link(bpy.data.objects.new('p',me)); s=o.modifiers.new('s','SOLIDIFY'); s.thickness=.045*q/.3; s.offset=0; b_=o.modifiers.new('b','SUBSURF'); b_.levels=b_.render_levels=1; o.data.materials.append(m); return smooth(o)
def bloom(rings, mats, sag=0, seed=7):
    R=random.Random(seed); f=Vector((0,-1,0))
    for ri,(n,rad,q,lean,z,curl) in enumerate(rings):
        for i in range(n):
            a=2*math.pi*(i+.5*(ri%2))/n+R.uniform(-.1,.1); l=lean+R.uniform(-.1,.1); d=Vector((math.cos(a)*math.cos(l),-math.sin(l),math.sin(a)*math.cos(l)-sag*(1.1-lean)))
            ruffle(Vector((math.cos(a)*rad,-z,math.sin(a)*rad-sag*.18*rad)),d,f,q*R.uniform(.9,1.1),mats[(ri*2+i)%len(mats)],curl,R)
def make(k):
    if k=='flower-bloom':
        scene(2.16); m=[clay('a','F39A06',.7,.25,20,.12,.05,.2),clay('b','E87A08',.7,.25,20,.12,.05,.2),clay('c','FBB725',.7,.25,20,.12,.05,.2)]
        bloom([(12,.50,.50,.02,0,-.12),(12,.44,.46,.22,.08,-.05),(11,.36,.42,.42,.16,.05),(10,.27,.38,.62,.23,.15),(8,.18,.33,.82,.29,.25),(6,.09,.28,1.05,.34,.35),(4,.03,.22,1.3,.36,.4)],m); o=ball((0,-.30,0),.15); o.data.materials.append(m[1]); smooth(o)
    if k=='flower-half':
        scene(1.72); m=[clay('a','F7A915',.7,.25,20,.12,.05,.2),clay('b','EC860A',.7,.25,20,.12,.05,.2)]; g=clay('g','5B8A41',.7,.3,18,.18,0,.4)
        bloom([(9,.20,.42,.55,.08,.10),(8,.13,.38,.78,.16,.12),(6,.06,.33,1.0,.22,.15),(4,.02,.26,1.25,.26,.15)],m,0,3)
        for i in range(8):                       # green sepals still holding it
            a=2*math.pi*i/8+.2; r=Vector((math.cos(a),0,math.sin(a))); t=tube([r*.10+Vector((0,.12,0)),r*.46+Vector((0,.0,0)),r*.66+Vector((0,-.14-.03*(i%2),0))],[.10,.13,.02],6); t.data.materials.append(g); smooth(t)
    if k=='flower-droop':
        scene(2.0); m=[clay('a','B0702B',.85,.4,20,.16,0,.2),clay('b','8E5424',.85,.4,20,.16,0,.2),clay('c','C98A3E',.85,.4,20,.16,0,.2)]; g=clay('g','6C7440',.75,.3,18,.18,0,.4)
        bloom([(9,.20,.62,.10,0,-.35),(8,.14,.56,.35,.08,-.25),(6,.08,.46,.65,.16,-.05),(4,.03,.34,1.0,.22,.1)],m,1.35,5)
        for o in list(bpy.context.scene.objects):
            if o.type=='MESH': o.location.z+=.28
        t=tube([(-.40,.10,.62),(-.20,.05,.86),(.02,.0,.80),(.04,-.06,.46)],[.045,.055,.075,.17],7); t.data.materials.append(g); smooth(t)
        ruffle(Vector((.50,-.1,-.74)),Vector((1,0,.12)),Vector((0,-.35,1)),.34,m[2],.3,random.Random(2))
    if k=='flower-knot':
        scene(2.0); th=[clay('a','B3182E',.85,.5,40,.12,0,0),clay('b','8E1224',.85,.5,40,.12,0,0)]
        P=[Vector(((math.sin(x)+2*math.sin(2*x))*.235,math.sin(3*x)*.17,(math.cos(x)-2*math.cos(2*x))*.235)) for x in [i*2*math.pi/90 for i in range(90)]]
        for s in range(3):                       # three strands twisted into a cord
            Q=[]
            for i,p in enumerate(P):
                d=(P[(i+1)%90]-P[i-1]).normalized(); u=d.cross(Vector((0,1,0))).normalized(); v=d.cross(u); a=i*2*math.pi*13/90+s*2.094; Q.append(p+(u*math.cos(a)+v*math.sin(a))*.062)
            t=tube([tuple(q) for q in Q],.074,6,True); t.data.materials.append(th[s%2]); smooth(t)
    if k.startswith('hand'):
        pose=k[5:]; scene(2.5 if pose!='rest' else 2.2); skin=clay('s','94572F' if 0 else '9C5F3B',.6,.2,9,.10,.10,.55,.4); cuff=clay('c','F0A00F',.85,.55,16,.1,0,0,.2); nail=clay('n','C99078',.45,.1,9,.04,.1,0)
        base=[(-.255,0,.26),(-.085,-.01,.31),(.09,0,.29),(.245,.01,.21)]; L=[.60,.66,.60,.48]; R=[.098,.102,.097,.086]; G=[]; nails=[]
        P=[ball((0,0,0),.36,(1,.5,1.02)),ball((.05,0,-.2),.3,(1,.55,1)),ball((-.18,0,.16),.18,(1,.75,1)),ball((.2,0,.12),.18,(1,.75,1))]+limb([(.03,0,-.3),(.05,.02,-.8)],[.2,.19])
        def straight(i,ang,kk=1,bend=0):
            a=Vector(base[i]); d=Vector((math.sin(ang),0,math.cos(ang))); p=[a,a+d*L[i]*.42*kk,a+d*L[i]*.72*kk+Vector((0,-bend*.5,0)),a+d*L[i]*kk+Vector((0,-bend,0))]
            for t in (1,2): 
                for o_ in(-.022,.022): G.append(([p[t]+Vector((-R[i]*.8,-R[i],o_)),p[t]+Vector((0,-R[i],o_*1.4)),p[t]+Vector((R[i]*.8,-R[i],o_))],.010,.014))
            nails.append((p[3]+d*.012+Vector((0,-R[i]*.80,0)),d,R[i])); return limb(p,[R[i]*1.03,R[i]*1.0,R[i]*.97,R[i]*.84])
        def curl(i):
            x,y,z=base[i]; G.append(([(x-R[i],y-.20,z+.16),(x,y-.24,z+.18),(x+R[i],y-.20,z+.16)],-.010,.03)); return limb([(x,y,z-.02),(x,y-.17,z+.11),(x*.98,y-.31,z-.02),(x*.95,y-.25,z-.17)],[R[i]*1.05,R[i]*1.08,R[i]*1.02,R[i]*.9])
        if pose in('point','press'):
            P+=straight(0,-.04,1.08 if pose=='point' else .80,.0 if pose=='point' else .10)
            for i in(1,2,3): P+=curl(i)
            nails=[]; P+=limb([(-.27,-.03,-.1),(-.33,-.2,.04),(-.17,-.36,.1)],[.115,.105,.09]); G+=[([(x,-.3,.14),(x*.98,-.42,.02),(x*.97,-.36,-.16)],.022,.018) for x in(0,.168)]
        if pose=='open':
            for i,a in enumerate((-.2,-.05,.1,.27)): P+=straight(i,a)
            P+=limb([(-.26,0,-.14),(-.47,-.03,.05),(-.63,-.05,.27)],[.125,.108,.09]); G+=[([(-.05,-.2,.02),(-.20,-.2,-.08),(-.22,-.18,-.26)],.018,.022),([(.24,-.2,.12),(.05,-.2,.08),(-.18,-.2,.14)],.014,.02),([(.26,-.2,.0),(.08,-.2,-.02),(-.12,-.2,.03)],.012,.02)]; nails=[]
        if pose=='rest':
            for o in P: bpy.data.objects.remove(o)
            P=[ball((0,.25,.16),.44,(1.12,.6,.52))]
            for x,l in((-.40,.36),(-.135,.50),(.135,.47),(.39,.30)):
                P+=limb([(x*.9,.2,.24),(x,-.12,.24),(x*1.02,-.27,.05),(x*1.03,-.26,-l*.55),(x*1.02,-.24,-l)],[.128,.125,.120,.112,.092]); nails.append((Vector((x*1.02,-.335,-l+.005)),Vector((0,.03,-1)),.098)); z=-l*.42
                for o_ in(-.02,.02): G.append(([(x-.09,-.36,z+o_),(x,-.38,z+o_*1.4),(x+.09,-.36,z+o_)],.010,.014))
        o=fuse(P,skin,.016,8); press(o,G); lumps(o,.004,7,2); allo=[o]
        for p,d,r in nails:
            n=ball((0,0,0),r*.56,(1,.30,1.25)); q=-Vector((0,-1,0)); z=d.normalized(); y=(q-z*q.dot(z)).normalized(); x=y.cross(z); n.matrix_world=Matrix.Translation(p)@Matrix((x,y,z)).transposed().to_4x4()@Matrix.Diagonal((1,.30,1.25,1)); n.data.materials.append(nail); allo.append(smooth(n))
        if pose!='rest':
            B=[]
            for z,r in((-.60,.275),(-.70,.288),(-.80,.285),(-.89,.27)): bpy.ops.mesh.primitive_torus_add(major_radius=r-.075,minor_radius=.098,major_segments=48,minor_segments=16,location=(.045,.02,z)); B.append(bpy.context.object)
            b=fuse(B,cuff,.018,5); press(b,[([(.045+.30*math.sin(a),.02-.30*math.cos(a),-.56),(.045+.31*math.sin(a),.02-.31*math.cos(a),-.75),(.045+.30*math.sin(a),.02-.30*math.cos(a),-.94)],.016,.018) for a in [x*.30-1.5 for x in range(11)]]); allo.append(b)
        t={'point':-.42,'press':-.42,'open':0,'rest':0}[pose]; mv={'point':(.24,0,-.10),'press':(.24,0,-.10),'open':(.05,0,.02),'rest':(0,0,.05)}[pose]; place(allo,Matrix.Translation(mv)@Matrix.Rotation(t,4,'Y')@Matrix.Rotation(.10 if pose!='rest' else 0,4,'X'))
    r=bpy.context.scene.render; r.filepath=f'{D}/{k}.png'; bpy.ops.render.render(write_still=True)
for k in ['flower-'+x for x in('bloom','half','droop','knot')]+['hand-'+x for x in('rest','point','press','open')]:
    if WHICH in('all',k): make(k)
