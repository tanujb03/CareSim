"""The carer as Mr. Joshi sees her, from his seat. python3 carer.py <hurry|calm> W H samples"""
import sys,os
from joshi import *
mood,W,H,S_=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),int(sys.argv[4]); D=os.path.dirname(os.path.abspath(__file__)); calm=mood=='calm'
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; M=palette()
SK=clay('sk','8A5637',.6,.25,24,.08,.12,.5); HA=clay('ha','1A1513',.5,.45,40,.05,0,.2); KU=clay('ku','2F6FB3',.75,.35,30,.08,0,.4); DU=clay('du','F5A800',.8,.45,34,.08,0,.2); WH=clay('wh','F4F1EA',.3,0,20,.02,0,0); IR=clay('ir','1B0F0A',.4,0,20,.05,0,0); LI=clay('li','7A3B30',.5,.1,20,.05,0,0); KM=clay('km','B3142B',.6,.1,20,.05,0,0); M['skin']=SK
z0=1.12 if calm else 1.55; O=[]                                                          # height of her eyes; his are at 1.15
def P(x,y,z): return (x,y,z0+z)
# head
h=fuse([ball(P(0,.02,.02),.108,(.90,1.0,1.12)),ball(P(0,-.02,-.06),.082,(.92,.95,1.0)),ball(P(0,-.055,-.112),.034,(1.2,.9,.8)),ball(P(.040,-.050,-.050),.036),ball(P(-.040,-.050,-.050),.036)]+limb([P(0,-.095,.004),P(0,-.118,-.034)],[.013,.018])+[ball(P(s*.100,.02,-.012),.024,(.5,.8,1.2)) for s in(-1,1)]+limb([P(0,.03,-.10),P(0,.04,-.24)],[.050,.054]),SK,.0045,14); O.append(h)
for s in(-1,1):
    O+=[ball(P(s*.040,-.083,.012),.0155,(1.2,.6,.72 if calm else .85)),ball(P(s*.040,-.0925,.009 if calm else .003),.0108,(1,.5,1))]; O[-2].data.materials.append(WH); O[-1].data.materials.append(IR); smooth(O[-2]); smooth(O[-1])
    lid=fuse(limb(curve([P(s*.019,-.090,.0165),P(s*.040,-.0975,  .0235 if calm else .0195),P(s*.062,-.086,.0145)],6),.0068),SK,.0022,3); O.append(lid)
    br=tube([P(s*.018,-.098,.0405),P(s*.040,-.101,.047),P(s*.064,-.088,.040)],[.0036,.0046,.0022],4); br.data.materials.append(HA); O.append(smooth(br))
lp=tube([P(-.032,-.090,-.066 if calm else -.0745),P(-.014,-.103,-.076 if calm else -.0750),P(0,-.106,-.079 if calm else -.0755),P(.014,-.103,-.076 if calm else -.0750),P(.032,-.090,-.066 if calm else -.0745)],[.0022,.0052,.0062,.0052,.0022],5); lp.data.materials.append(LI); O.append(smooth(lp))
b=ball(P(0,-.103,.058),.0065,(1,.5,1)); b.data.materials.append(KM); O.append(smooth(b))
hr=fuse([ball(P(0,.045,.045),.118,(.95,.95,1.05)),ball(P(0,.155,.03),.058)]+[ball(P(s*.075,.0,.045),.052,(.7,1,1.2)) for s in(-1,1)],HA,.0045,5)
press(hr,[([P(s*x,-.06,.12),P(s*(x+.03),.02,.13),P(s*(x+.02),.10,.08)],.005,.005) for s in(-1,1) for x in(.0,.022,.045,.065)]); O.append(hr)
if not calm:                                                                             # she looks down at her watch, not at him
    bpy.context.view_layer.update(); c0=Vector(P(0,.03,-.13)); place(O,Matrix.Translation(c0)@Matrix.Rotation(.30,4,'Z')@Matrix.Rotation(.26,4,'X')@Matrix.Translation(-c0))
# kurta and dupatta
sh=-.268; tor=[ball(P(0,.05,sh-.02),.150,(1.12,.72,.70)),ball(P(0,.05,sh-.22),.150,(1.02,.74,1.2)),ball(P(0,.06,sh-.50),.165,(1.08,.80,1.2))]
if calm: hands=[(-.13,-.30,-.44),(.13,-.30,-.44)]; el=[(-.23,-.02,-.55),(.23,-.02,-.55)]; f=[(.10,-.95,.12),(-.10,-.95,.12)]; pal=[(.25,-.1,1),(-.25,-.1,1)]
else: hands=[(-.13,-.33,-.44),(.03,-.31,-.33)]; el=[(-.25,-.05,-.53),(.28,-.12,-.47)]; f=[(.25,-.95,.10),(-.97,-.12,.20)]; pal=[(.2,0,-1),(-.1,.25,-1)]
arms=[]
for s,e,w in zip((-1,1),el,hands): S0=P(s*.155,.05,sh+.01); E0=P(*e); W0=Vector(E0).lerp(Vector(P(*w)),.72); arms+=limb([S0,E0],[.062,.050])+limb([E0,W0],[.050,.044])
k=fuse(tor+arms,KU,.0085,8); press(k,[([P(x,-.08,sh-.1),P(x*1.1,-.09,sh-.3),P(x*1.3,-.08,sh-.5)],.008,.014) for x in(-.08,-.02,.05,.10)]); lumps(k,.0014,36,2); O.append(k)
for s,w,ff,pp,e in zip((-1,1),hands,f,pal,el):
    z=Vector(ff).normalized(); y=-(Vector(pp)-z*Vector(pp).dot(z)).normalized(); x=y.cross(z); d=Vector(P(*e)).lerp(Vector(P(*w)),.6)-Vector(P(*w)); hh=hand_mesh('offer' if calm else 'relax',M,s,(d.dot(x)*s/.115,d.dot(y)/.115,d.dot(z)/.115)); hh.matrix_world=Matrix.Translation(Vector(P(*w)))@Matrix((x,y,z)).transposed().to_4x4()
du=[]
for q in range(3): du.append(tube([P(-.17+.012*q,.13,sh+.05),P(-.13+.02*q,.0,sh+.075-.012*q),P(-.02,-.085-.004*q,sh-.02-.035*q),P(.11,-.045,sh+.055-.03*q),P(.165-.01*q,.12,sh+.05)],.026,4))
d=fuse(du,DU,.007,6); O.append(d)
if not calm:
    a_,b_=Vector(P(*el[1])),Vector(P(*hands[1])); ax=(b_-a_).normalized(); q=ax.to_track_quat('Z','Y'); wp=a_.lerp(b_,.80)
    ST=clay('strap','5A3A28',.5,.3,30,.08); GO=clay('gold','D9A441',.3,.1,20,.05); GO.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value=.8
    for m_,rad,mn in((ST,.0305,.0105),):
        bpy.ops.mesh.primitive_torus_add(major_radius=rad,minor_radius=mn,location=wp); t_=bpy.context.object; t_.rotation_mode='QUATERNION'; t_.rotation_quaternion=q; t_.data.materials.append(m_); smooth(t_)
    up_=(Vector((0,-.55,.85))-ax*Vector((0,-.55,.85)).dot(ax)).normalized()
    for rad,dep,off,m_ in((.0275,.012,.036,GO),(.0225,.004,.0435,WH)):
        bpy.ops.mesh.primitive_cylinder_add(radius=rad,depth=dep,location=wp+up_*off,vertices=48); t_=bpy.context.object; t_.rotation_mode='QUATERNION'; t_.rotation_quaternion=up_.to_track_quat('Z','Y'); t_.data.materials.append(m_); smooth(t_)
    sd=up_.cross(ax)
    for v_ in(ax*.013,sd*.017): t_=tube([wp+up_*.0465,wp+up_*.0465+v_],.0017,3); t_.data.materials.append(IR)
    TW=clay('tw','EFE9DC',.92,.6,60,.08,0,0,.15); a2,b2=Vector(P(*el[0])),Vector(P(*hands[0])); B2=[]       # a towel over the other arm
    for q_ in range(7):
        c_=a2.lerp(b2,.22+.085*q_); B2+=limb([c_+Vector((-.052,0,-.215-.012*(q_%2))),c_+Vector((-.056,0,-.03)),c_+Vector((-.012,0,.060)),c_+Vector((.050,0,.022)),c_+Vector((.056,0,-.185+.014*(q_%2)))],.0165,.012)
    tw=fuse(B2,TW,.0062,6); lumps(tw,.0016,40,3); O.append(tw)
# room behind her
def plane(l,rot,sc_,m): bpy.ops.mesh.primitive_plane_add(size=1,location=l,rotation=rot); o=bpy.context.object; o.scale=sc_; o.data.materials.append(m); return o
plane((0,1.9,2.2),(math.pi/2,0,0),(8,3,1),clay('w1','9CCBB9',.9,.1,8,.06)); plane((0,1.895,.35),(math.pi/2,0,0),(8,.90*1.0,1),clay('w2','0F4A48',.5,.05,8,.06)); plane((0,1.89,.815),(math.pi/2,0,0),(8,.035,1),clay('w3','FFFFFF',.6)); plane((0,0,-.02),(0,0,0),(8,8,1),clay('w5','B9A88C',.8,.2,6,.3)); plane((0,0,3.3),(math.pi,0,0),(8,8,1),clay('w4','DDE9E2',.9))
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; B=w.node_tree.nodes['Background']; B.inputs[0].default_value=(.80,.90,.88,1); B.inputs[1].default_value=.55
def light(l,e,s,c,to):
    q=bpy.data.lights.new('l','AREA'); q.energy=e; q.size=s; q.color=c; o=link(bpy.data.objects.new('l',q)); o.location=l; o.rotation_euler=(Vector(to)-Vector(l)).to_track_quat('-Z','Y').to_euler()
if 1: light((-.2,-1.6,.7),9,1.4,(1,.95,.88),(0,0,1.3 if not calm else 1.05))
if calm: light((-1.8,-1.4,2.0),58,1.0,(1,.86,.66),(0,0,1.0)); light((1.6,-1.0,1.2),9,1.6,(.8,.92,1),(0,0,1.0)); light((-1.5,1.2,2.4),30,.6,(1,.85,.6),(.6,1.9,1.4))
else: light((-1.9,-1.3,2.5),78,1.0,(1,.92,.80),(0,0,1.45)); light((1.7,-1.0,1.5),12,1.6,(.8,.92,1),(0,0,1.4)); light((-1.4,1.2,2.6),30,.7,(1,.92,.78),(.6,1.9,1.6))
c=bpy.data.cameras.new('c'); o=link(bpy.data.objects.new('c',c)); loc=(.0,-.98,1.13) if calm else (-.02,-.98,1.02); to=(0,0,z0-.10) if calm else (.0,.0,1.375); o.location=loc; o.rotation_euler=(Vector(to)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); c.lens=34 if calm else 27; sc.camera=o; c.dof.use_dof=True; c.dof.focus_distance=.92 if calm else .98; c.dof.aperture_fstop=2.0 if calm else 3.2
r=sc.render; r.engine='CYCLES'; sc.cycles.samples=S_; sc.cycles.use_denoising=True; sc.cycles.max_bounces=5; sc.cycles.use_adaptive_sampling=True; r.resolution_x=W; r.resolution_y=H; sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Medium High Contrast'; sc.view_settings.exposure=.25
r.filepath=os.environ.get('OUT',D+'/renders')+f'/his-eyes-{mood}.png'; bpy.ops.render.render(write_still=True)
