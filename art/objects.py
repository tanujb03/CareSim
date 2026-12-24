"""Clay objects for doors, waiting and empty pages. Usage: python objects.py <name|all> <samples>"""
import os, sys
from sculpt import *
D=os.path.dirname(os.path.abspath(__file__)); WHICH,S=sys.argv[1],int(sys.argv[2])
def scene(w_,h_,scale,cam=(0,-6,.0),look=(0,0,0),expo=-.25):
    bpy.ops.wm.read_factory_settings(use_empty=True); s=bpy.context.scene; r=s.render; r.engine='CYCLES'; s.cycles.samples=S; s.cycles.use_denoising=True; r.film_transparent=True; r.resolution_x,r.resolution_y=w_,h_; s.view_settings.view_transform='Standard'; s.view_settings.exposure=expo
    w=bpy.data.worlds.new('w'); s.world=w; w.use_nodes=True; b=w.node_tree.nodes['Background']; b.inputs[0].default_value=(.80,.92,.90,1); b.inputs[1].default_value=.6
    for p,e,z,c in(((-3,-4,4.6),420,1.6,(1,.90,.74)),((4,-3,.5),70,3,(.72,.88,1))): l=bpy.data.lights.new('l','AREA'); l.energy=e; l.size=z; l.color=c; o=link(bpy.data.objects.new('l',l)); o.location=p; o.rotation_euler=(-Vector(p)).to_track_quat('-Z','Y').to_euler()
    c=bpy.data.cameras.new('c'); c.type='ORTHO'; c.ortho_scale=scale; o=link(bpy.data.objects.new('c',c)); o.location=cam; o.rotation_euler=(Vector(look)-Vector(cam)).to_track_quat('-Z','Y').to_euler(); s.camera=o
def box(c,s,m,b=.02,rot=(0,0,0),l=.004):
    bpy.ops.mesh.primitive_cube_add(size=1); o=bpy.context.object; o.scale=s; bpy.ops.object.transform_apply(scale=True); q=o.modifiers.new('b','BEVEL'); q.width=b; q.segments=4; bpy.ops.object.modifier_apply(modifier='b'); q=o.modifiers.new('s','SUBSURF'); q.subdivision_type='SIMPLE'; q.levels=3; bpy.ops.object.modifier_apply(modifier='s'); lumps(o,l,9,int(abs(c[0]*97+c[2]*31))&63); o.data.materials.append(m); o.location=c; o.rotation_euler=rot; return smooth(o)
def lathe(p,prof,m,n=60,wob=.0):
    me=bpy.data.meshes.new('l'); V=[(r*math.cos(2*math.pi*k/n),r*math.sin(2*math.pi*k/n),z) for r,z in prof for k in range(n)]; me.from_pydata(V,[],[(i*n+k,i*n+(k+1)%n,(i+1)*n+(k+1)%n,(i+1)*n+k) for i in range(len(prof)-1) for k in range(n)]); o=link(bpy.data.objects.new('l',me)); q=o.modifiers.new('s','SUBSURF'); q.levels=q.render_levels=2; o.location=p; o.data.materials.append(m); 
    if wob: lumps(o,wob,8,2)
    return smooth(o)
def T(p,r,m,cyc=False): t=tube(p,r,6,cyc); t.data.materials.append(m); return smooth(t)
def marigolds(pts,mats,q):
    for i,p in enumerate(pts):
        for k in range(16): a=k*2.4; e=k/16; o=ball(Vector(p)+Vector((math.cos(a)*q*(1-e)*.8,-q*.7*e,math.sin(a)*q*(1-e)*.8)),q*.36,(1,.7,1),seg=10); o.data.materials.append(mats[(i+k%2)%2 if k%3 else (i%2)]); smooth(o)
def make(k,q_=None,name=None):
    if k.startswith('door'):
        scene(480,680,3.06,(0.0,-6,.25),(0,0,.06),-.15); f=clay('f','0F4A48',.45,.3,7,.14,0,.2,.5,0,.2); d=clay('d','2E7D78',.5,.35,7,.16,0,.3,.45,0,.2); br=clay('br','D29A32',.3,.2,20,.1,0,0,.6); br.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value=1; st=clay('st','B9A58A',.9,.5,8,.12); M_=[clay('a','F5A107',.75,.25,20,.12),clay('b','E87A0A',.75,.25,20,.12)]; lf=clay('lf','4F8A3E',.65,.3,14,.2,0,.3); w=clay('w','F0EDE2',.7,.3,14,.03)
        for x in(-.93,.93): box((x,0,.02),(.20,.26,2.62),f,.03)
        box((0,0,1.36),(2.10,.28,.20),f,.03); box((0,-.10,-1.36),(2.14,.62,.16),st,.03,(0,0,0),.006)
        em=bpy.data.materials.new('em'); em.use_nodes=True; p=em.node_tree.nodes['Principled BSDF']; p.inputs['Base Color'].default_value=(*lin('F2A93C'),1); p.inputs['Emission Color'].default_value=(*lin('FFB02E'),1); p.inputs['Emission Strength'].default_value=.62
        bpy.ops.mesh.primitive_plane_add(size=1,location=(0,.30,0),rotation=(math.pi/2,0,0)); o=bpy.context.object; o.scale=(1.75,2.7,1); o.data.materials.append(em)
        def leaf_(side,ang):
            g=[box((side*-.415,0,0),(.83,.085,2.52),d,.02,l=.003)]
            for z,h in((.78,.62),(.02,.66),(-.76,.62)): g+=[box((side*-.415,-.052,z),(.60,.035,h),f,.012,l=.002),box((side*-.415,-.072,z),(.48,.045,h-.13),d,.03,l=.003)]
            g+=[lathe((side*-.755,-.085,.0),[(0,0),(.05,0),(.05,.012),(.03,.03),(0,.034)],br)]; g[-1].rotation_euler=(math.pi/2,0,0); bpy.ops.mesh.primitive_torus_add(major_radius=.062,minor_radius=.013,location=(side*-.755,-.13,-.06),rotation=(math.pi/2-.2,0,0)); q=bpy.context.object; q.data.materials.append(br); g.append(smooth(q))
            bpy.context.view_layer.update(); place(g,Matrix.Translation((side*.83,0,0))@Matrix.Rotation(ang,4,'Z'))
        op=k=='door-open'; q_=(1 if op else 0) if q_ is None else q_; leaf_(-1,1.02*q_); leaf_(1,-.42*q_)
        if op: l=bpy.data.lights.new('in','AREA'); l.energy=7; l.size=1.3; l.color=(1,.74,.36); o=link(bpy.data.objects.new('in',l)); o.location=(0,.25,.1); o.rotation_euler=(math.pi/2,0,0)
        n=17; pts=[(-.90+1.8*i/(n-1),-.20,1.27-.19*abs(math.sin(math.pi*3*i/(n-1)))) for i in range(n)]
        if op:
            marigolds(pts,M_,.078)
            for i in range(4): x=-.90+.6*i; marigolds([(x,-.20,1.27-.115*q) for q in range(1,4)],M_,.062); o=ball((x,-.20,.80),.09,(.42,.14,1.2)); o.data.materials.append(lf); smooth(o)
    if k.startswith('diya'):
        f=int(k[-1]); scene(320,320,2.35,(0,-6,1.7),(0,0,.12),-.2); c=clay('c','A5552F',.8,.45,12,.16,0,.8); oil=clay('o','C98A22',.12,.05,9,.05,0,0,.6)
        o=lathe((0,0,-.78),[(0,0),(.34,0),(.40,.05),(.46,.16),(.70,.36),(.82,.50),(.84,.555),(.79,.57),(.72,.53),(.52,.36),(.2,.29),(0,.285)],c,80)
        bpy.context.view_layer.objects.active=o; o.select_set(True); bpy.ops.object.modifier_apply(modifier='s'); v,n=arr(o); m=(v[:,2]>.32)&(v[:,1]<-.2); t=np.exp(-(v[:,0]/.20)**2)*np.clip((v[:,2]-.30)/.25,0,1)*m; v[:,1]-=t*.26; v[:,2]-=t*.03; put(o,v); lumps(o,.012,6,2)
        press(o,[([(.45*math.cos(a),.45*math.sin(a),.18),(.60*math.cos(a+.1),.60*math.sin(a+.1),.29),(.76*math.cos(a+.16),.76*math.sin(a+.16),.44)],.018,.03) for a in [x*.42 for x in range(15)]])
        lathe((0,0,-.45),[(0,0),(.62,0)],oil); T([(0,.1,-.44),(0,-.45,-.36),(0,-.86,-.20),(0,-.93,-.10)],[.045,.05,.05,.035],clay('wk','EFE6D2',.9))
        sway=(0,.07,-.06)[f-1] if q_ is None else .075*math.sin(q_*math.pi/4)+.02*math.sin(q_*2.3); hh=(1.0,1.09,.93)[f-1] if q_ is None else 1+.08*math.sin(q_*1.9+.6)
        for r_,h,col,e,y in((.185,.62,'FF9A12',1.0,-.95),(.115,.40,'FFD75A',1.25,-1.06)):
            m=bpy.data.materials.new(col); m.use_nodes=True; p=m.node_tree.nodes['Principled BSDF']; p.inputs['Base Color'].default_value=(*lin(col),1); p.inputs['Roughness'].default_value=.7; p.inputs['Emission Color'].default_value=(*lin(col),1); p.inputs['Emission Strength'].default_value=.55*e
            o=fuse(limb([(0,y,-.02),(0,y,.10),(sway*.4,y,h*.55*hh),(sway,y,h*hh),(sway*1.3,y,h*1.18*hh)],[r_*.6,r_,r_*.72,r_*.26,.018],.02),m,.016,8); lumps(o,.010,9,f)
        l=bpy.data.lights.new('fl','POINT'); l.energy=14; l.color=(1,.62,.22); l.shadow_soft_size=.2; o=link(bpy.data.objects.new('fl',l)); o.location=(0,-.95,.25)
    if k=='stool':
        scene(320,320,2.5,(0.3,-6,2.0),(0,0,0)); w=clay('w','8E5630',.6,.45,9,.2,0,.4)
        lathe((0,0,.38),[(0,0),(.1,.01),(.74,.02),(.82,.07),(.82,.17),(.76,.225),(.5,.215),(0,.20)],w,80,.008)
        for i in range(3): a=i*2.094+.55; T([(.42*math.cos(a),.42*math.sin(a),.42),(.68*math.cos(a),.68*math.sin(a),-.92)],[.085,.075],w)
        for i in range(3): a=i*2.094+.55; b=a+2.094; T([(.56*math.cos(a),.56*math.sin(a),-.32),(.56*math.cos(b),.56*math.sin(b),-.32)],.04,w)
    if k=='book':
        scene(320,320,2.5,(.6,-6,3.4),(0,0,0)); c=clay('c','B3182E',.8,.5,14,.12,0,.2); pg=clay('p','F2EBDA',.85,.4,30,.05); fr=clay('fr','2B1A12',.35,.05,30); th=clay('th','F5A107',.8)
        g=[box((0,0,-.18),(1.55,1.10,.07),c,.03),box((.03,0,-.03),(1.46,1.02,.24),pg,.03),box((0,0,.12),(1.55,1.10,.07),c,.03),box((-.76,0,-.03),(.07,1.10,.36),c,.03)]; g+=[T([(.45,-.55,.0),(.47,-.68,-.03),(.44,-.86,-.10)],[.02,.02,.03],th)]
        for s in(-1,1): g.append(T([(s*.24+.19*math.cos(a),-.12+.02*math.sin(a),.36+.17*math.sin(a)) for a in [i*math.pi/6 for i in range(12)]],.022,fr,True)); g.append(T([(s*.43,-.11,.38),(s*.44,.15,.27),(s*.42,.36,.18)],.02,fr))
        g.append(T([(-.055,-.12,.38),(0,-.14,.41),(.055,-.12,.38)],.02,fr)); bpy.context.view_layer.update(); place(g,Matrix.Rotation(-.28,4,'Z')@Matrix.Translation((0,0,-.05)))
    if k=='radio':
        scene(320,320,2.5,(.5,-6,1.0),(0,0,.12)); w=clay('w','8E5630',.5,.4,9,.2,0,.4); cr=clay('cr','EFE4CB',.6,.2,14,.04); br=clay('br','D29A32',.35,.2,20,.1); br.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value=1; dk=clay('dk','231913',.5); st=clay('st','C9CED0',.25); st.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value=1
        box((0,0,-.2),(1.85,.62,1.12),w,.13); box((-.36,-.30,-.16),(.88,.05,.80),dk,.03)
        for i in range(9): box((-.72+.09*i,-.335,-.16),(.042,.05,.76),cr,.015,l=.002)
        o=lathe((.50,-.32,.02),[(0,0),(.25,0),(.25,.05),(.22,.065),(0,.065)],cr); o.rotation_euler=(math.pi/2,0,0); T([(.50,-.40,.02),(.60,-.40,.17)],.018,clay('nd','B3182E'))
        for x in(.38,.62): o=lathe((x,-.32,-.44),[(0,0),(.085,0),(.08,.10),(.06,.115),(0,.115)],br); o.rotation_euler=(math.pi/2,0,0)
        T([(.70,.1,.34),(.98,.1,1.18)],[.022,.014],st); b=ball((.985,.1,1.19),.03); b.data.materials.append(st); T([(-.45,.0,.34),(-.42,.0,.52),(.05,.0,.55),(.30,.0,.52),(.33,.0,.34)],.045,w)
    r=bpy.context.scene.render; r.filepath=f'{os.environ.get("OUT",D)}/{name or k}.png'; bpy.ops.render.render(write_still=True)
if __name__=='__main__':
    for k in('door-open','door-shut','diya-1','diya-2','diya-3','stool','book','radio'):
        if WHICH in('all',k): make(k)
    if WHICH=='frames':
        for i in range(8): make('diya-1',i,f'flame-{i}')
        for i,q in enumerate((0,.16,.36,.60,.82,1.06,.98,1)): make('door-open',q,f'swing-{i}')
