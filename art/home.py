"""Mr. Joshi's room. home.py <warm|cold> <width> <height> <samples> [wide|close|keep]. "keep" saves the empty room and its lamps to out/ and draws nothing"""
import os, sys
from joshi import *
D=os.path.dirname(os.path.abspath(__file__)); mood,W,H,S=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),int(sys.argv[4]); view=sys.argv[5] if len(sys.argv)>5 else 'wide'; warm=mood=='warm'
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; M=palette()
M.update(wall=clay('wall','8FC2AE',.95,.5,5,.16,0,0,.15),dado=clay('dado','14585A',.34,.25,9,.12,0,0,.5,0,.35),white=clay('white','F0EDE2',.6,.3,14,.03,0,0),wood=clay('wood','6B3A20',.55,.45,16,.22,0,.3),wood2=clay('wood2','8A5230',.55,.4,16,.2,0,.3),sheet=clay('sheet','EDE6D6',.9,.3,26,.05,0,0,.2),quilt=clay('quilt','2B6CA3',.92,.4,30,.1,0,0,.2),quilt2=clay('quilt2','E9DFC8',.92,.4,30,.08,0,0,.2),
  steel=clay('steel','C9CED0',.24,.08,30,.04,0,0,.6),brass=clay('brass','C9973B',.28,.15,26,.1,0,0,.6),plastic=clay('plastic','1C5AA6',.38,.08,20,.05,0,0,.5,0,.3),dark=clay('dark','231913',.4,.1,20),pink=clay('pink','D2677A',.92,.4,30,.08,0,0,.2),leaf=clay('leaf','3F7A3C',.6,.3,20,.25,0,.3),terra=clay('terra','A8502F',.85,.4,16,.15,0,.6),mari=clay('mari','F2960C',.8,.3,30,.15),mari2=clay('mari2','F7B42A',.8,.3,30,.12),cream=clay('cream','E9DDC2',.7,.2,20,.05),kum=clay('kum','A81B2C',.85,.4,24,.1),slate_=clay('slate_','26302F',.8,.2,20))
for k in('steel','brass'): M[k].node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value=1
def box(c,s,m,b=.01,rot=(0,0,0),lump=0):
    bpy.ops.mesh.primitive_cube_add(size=1,location=c,rotation=rot); o=bpy.context.object; o.scale=s; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if b: q=o.modifiers.new('b','BEVEL'); q.width=b; q.segments=4; bpy.ops.object.modifier_apply(modifier='b')
    if lump: q=o.modifiers.new('s','SUBSURF'); q.subdivision_type='SIMPLE'; q.levels=4; bpy.ops.object.modifier_apply(modifier='s'); lumps(o,lump,14,int(c[0]*99)&63)
    o.data.materials.append(M[m]); return smooth(o)
def lathe(p,prof,m,n=56):
    me=bpy.data.meshes.new('l'); V=[(r*math.cos(2*math.pi*k/n),r*math.sin(2*math.pi*k/n),z) for r,z in prof for k in range(n)]; F=[(i*n+k,i*n+(k+1)%n,(i+1)*n+(k+1)%n,(i+1)*n+k) for i in range(len(prof)-1) for k in range(n)]
    me.from_pydata(V,[],F); o=link(bpy.data.objects.new('l',me)); o.location=p; o.data.materials.append(M[m]); q=o.modifiers.new('s','SUBSURF'); q.levels=q.render_levels=1; return smooth(o)
def T(pts,r,m,res=6,cyc=False): t=tube(pts,r,res,cyc); t.data.materials.append(M[m]); return smooth(t)
def picture(c,s,img,rot=(math.pi/2,0,0),rough=.7,tile=1,bump=0):
    bpy.ops.mesh.primitive_plane_add(size=1,location=c,rotation=rot); o=bpy.context.object; o.scale=(s[0],s[1],1); m=bpy.data.materials.new(img); m.use_nodes=True; N=m.node_tree.nodes; K=m.node_tree.links; p=N['Principled BSDF']; i=N.new('ShaderNodeTexImage'); i.image=bpy.data.images.load(D+'/'+img); mp=N.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value=(tile,tile*s[1]/s[0] if tile>1 else 1,1); u=N.new('ShaderNodeTexCoord'); K.new(u.outputs['UV'],mp.inputs[0]); K.new(mp.outputs[0],i.inputs[0])
    n=N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=7; n.inputs['Detail'].default_value=6; x=N.new('ShaderNodeMix'); x.data_type='RGBA'; x.blend_type='MULTIPLY'; x.inputs[0].default_value=.45; K.new(i.outputs[0],x.inputs[6]); K.new(n.outputs[0],x.inputs[7]); hs=N.new('ShaderNodeHueSaturation'); hs.inputs['Value'].default_value=1.25; hs.inputs['Saturation'].default_value=.86; K.new(x.outputs[2],hs.inputs['Color']); K.new(hs.outputs[0],p.inputs['Base Color'])
    r=N.new('ShaderNodeMapRange'); [setattr(r.inputs[q+1],'default_value',v) for q,v in enumerate((.3,.7,rough-.16,rough+.12))]; K.new(n.outputs[0],r.inputs[0]); K.new(r.outputs[0],p.inputs['Roughness']); o.data.materials.append(m); return o
# --- shell: back wall y=1.35, left wall x=-1.75 with a real window opening
def wallpiece(c,s): 
    o=box(c,s,'wall',.004); q=o.modifiers.new('s','SUBSURF'); q.subdivision_type='SIMPLE'; q.levels=5; bpy.ops.object.modifier_apply(modifier='s'); lumps(o,.0035,7,1); return o
BY,LX=1.35,-1.75; wy0,wy1,wz0,wz1=-.30,.72,1.02,2.12
wallpiece((.6,BY+.08,1.45),(4.9,.16,3.1))
for c,s in(((LX-.08,(-2.2+wy0)/2,1.45),(.16,wy0+2.2,3.1)),((LX-.08,(wy1+BY)/2,1.45),(.16,BY-wy1,3.1)),((LX-.08,(wy0+wy1)/2,wz0/2-.05),(.16,wy1-wy0,wz0+.1)),((LX-.08,(wy0+wy1)/2,(wz1+3)/2),(.16,wy1-wy0,3-wz1))): wallpiece(c,s)
box((.6,BY-.006,.40),(4.9,.014,.92),'dado',.003); box((LX+.006,-.4,.40),(.014,3.6,.92),'dado',.003)
T([(LX,BY-.016,.872),(-.6,BY-.016,.876),(.6,BY-.016,.871),(3,BY-.016,.874)],.0135,'white'); T([(LX+.016,-2.2,.873),(LX+.016,-.6,.876),(LX+.016,BY,.872)],.0135,'white')
picture((.6,-.4,0),(5.2,3.6),'tile.png',(0,0,0),.38,5.6)
box((.6,-.6,3.02),(5.2,4.4,.10),'white',0)
# window: frame, bars, open shutter, curtain
for c,s in(((LX-.02,wy0,1.57),(.17,.055,1.16)),((LX-.02,wy1,1.57),(.17,.055,1.16)),((LX-.02,.21,wz0),(.20,1.08,.055)),((LX-.02,.21,wz1),(.17,1.08,.055)),((LX-.05,.21,1.72),(.05,1.0,.035))): box(c,s,'wood',.008,lump=.0015)
for k in range(8): T([(LX-.045,wy0+.10+.118*k,wz0),(LX-.045,wy0+.10+.118*k,wz1)],.0085,'dark')
for z in(1.30,1.92): T([(LX-.045,wy0,z),(LX-.045,wy1,z)],.0075,'dark')
def drape(x0,y0,y1,z0,z1,m,n,gather=.6):
    P=[];F=[];a,b=90,40
    for j in range(b+1):
        for i in range(a+1):
            u,v=i/a,j/b; w=1-gather*math.exp(-((v-.55)/.16)**2)*.55; y=(y0+y1)/2+(u-.5)*(y1-y0)*w; P.append((x0+.034*math.sin(u*n*6.283+.6*math.sin(v*3))*(.75+.25*v)+.01*math.sin(v*9+u*4),y,z1+(z0-z1)*v))
    for j in range(b):
        for i in range(a): q=j*(a+1)+i; F.append((q,q+1,q+a+2,q+a+1))
    me=bpy.data.meshes.new('d'); me.from_pydata(P,[],F); o=link(bpy.data.objects.new('d',me)); s=o.modifiers.new('s','SOLIDIFY'); s.thickness=.008; o.data.materials.append(M[m]); return smooth(o)
M['curtain']=clay('curtain','E3A02A',.92,.35,34,.1,0,0,.2); drape(LX+.085,wy1-.02,wy1+.34,.94,2.24,'curtain',5); T([(LX+.08,wy0-.25,2.25),(LX+.08,wy1+.42,2.25)],.014,'wood2')
# cot
cx,cy=.42,.50
box((cx,cy,.40),(1.98,.86,.07),'wood2',.016,lump=.002)
for x in(-.93,.93):
    for y in(-.37,.37): lathe((cx+x,cy+y,0),[(0,0),(.034,0),(.040,.05),(.030,.10),(.044,.17),(.034,.24),(.046,.34),(.046,.43),(0,.43)],'wood2')
box((cx+1.0,cy,.66),(.05,.88,.52),'wood2',.02,lump=.002)
mt=box((cx,cy,.475),(1.92,.84,.12),'sheet',.05,lump=.004); press(mt,[([(cx-.9+.28*k,.09,.50),(cx-.84+.28*k,.07,.46),(cx-.88+.28*k,.09,.43)],.012,.022) for k in range(7)])
# a godhadi: the patched quilt of old saris found in Maharashtrian homes
P=[];F=[];a,b=70,70; q0=picture((0,0,-5),(1,1),'godhadi.png',(0,0,0),.92); gm=q0.data.materials[0]; bpy.data.objects.remove(q0)
for j in range(b+1):
    for i in range(a+1):
        u,v=i/a,j/b; x=cx+.10+.80*u; L=v*1.12; top=.80; y=.90-min(L,top)-.035*math.sin(min(1,max(0,L-top)/.05)*1.57); z=.556-max(0,L-top)*.94+.006*math.sin(u*19+v*7)+.005*math.sin(v*23-u*6)
        if L>top: y-=.012+.020*math.sin(u*21+.8)*min(1,(L-top)/.12); x+=.010*math.sin(v*14+u*3)
        P.append((x,y,z))
for j in range(b):
    for i in range(a): q=j*(a+1)+i; F.append((q,q+a+1,q+a+2,q+1))
me=bpy.data.meshes.new('q'); me.from_pydata(P,[],F); uv=me.uv_layers.new(name='UVMap')
for l in me.loops: uv.data[l.index].uv=((l.vertex_index%(a+1))/a,(l.vertex_index//(a+1))/b)
o=link(bpy.data.objects.new('q',me)); q=o.modifiers.new('s','SOLIDIFY'); q.thickness=.020; q.offset=1; q=o.modifiers.new('b','SUBSURF'); q.levels=q.render_levels=1; o.data.materials.append(gm); smooth(o)
pl=fuse([ball((cx+.74,cy+.02,.62),.17,(.95,1.75,.52)),ball((cx+.70,cy-.17,.60),.10,(1,1,.6)),ball((cx+.70,cy+.22,.60),.10,(1,1,.6))],M['pink'],.013,8); press(pl,[([(cx+.6,cy-.2,.68),(cx+.72,cy,.705),(cx+.62,cy+.2,.68)],.014,.03),([(cx+.84,cy-.22,.66),(cx+.78,cy-.05,.70)],.010,.02)])
# shelf with steel tins and brass, clock, calendar, photograph
box((1.62,BY-.10,1.42),(.92,.20,.035),'wood',.008,lump=.0015)
for x in(1.26,1.98): T([(x,BY-.02,1.27),(x,BY-.09,1.31),(x,BY-.17,1.405)],.012,'dark')
for x,r,h,m in((1.27,.066,.17,'steel'),(1.42,.058,.13,'steel'),(1.555,.048,.10,'steel')): lathe((x,BY-.10,1.438),[(0,0),(r,0),(r*1.02,.01),(r*1.02,h),(r*1.09,h+.003),(r*1.09,h+.028),(r*.9,h+.036),(.012,h+.040),(.012,h+.055),(0,h+.057)],m)
lathe((1.72,BY-.10,1.438),[(0,0),(.035,0),(.030,.012),(.064,.045),(.070,.075),(.040,.115),(.034,.135),(.050,.150),(.046,.152),(0,.148)],'brass')
for k,(h,w_,m) in enumerate(((.205,.034,'kum'),(.19,.028,'plastic'),(.215,.040,'cream'),(.18,.026,'leaf'))): box((1.835+.036*k,BY-.09,1.438+h/2),(w_,.13,h),m,.004,(0,.02*k if k==3 else 0,0))
box((-.62,BY-.028,1.80),(.40,.035,.52),'wood',.012,lump=.001); box((-.62,BY-.044,1.80),(.32,.012,.44),'cream',.003)
# Suman, his wife: a small smiling portrait, never a blank face
def rl(pts,r,m): t=tube([(-.62+x,BY-y,1.868+z) for x,y,z in pts],r,4); t.data.materials.append(M[m]); return smooth(t)
o=fuse([ball((-.62,BY-.050,1.700),.128,(1.02,.12,.70)),ball((-.62,BY-.050,1.745),.07,(1.1,.14,.8))],M['kum'],.006,5); o=fuse([ball((-.62,BY-.047,1.892),.080,(1.06,.12,1.02)),ball((-.560,BY-.046,1.835),.034,(.9,.16,1.1))],M['dark'],.005,5)
o=fuse([ball((-.62,BY-.054,1.870),.064,(.98,.20,1.16)),ball((-.62,BY-.054,1.840),.050,(1,.20,.95)),ball((-.62,BY-.052,1.79),.028,(1,.2,1.2))],M['skin'],.0045,6)
rl([(-.066,.060,.046),(-.030,.068,.074),(0,.070,.082),(.030,.068,.074),(.066,.060,.046)],.012,'dark')
for sx in(-1,1): rl([(sx*.036,.0685,.012),(sx*.024,.0705,.020),(sx*.012,.0705,.012)],.0030,'dark'); rl([(sx*.040,.0675,.030),(sx*.025,.0700,.037),(sx*.011,.0700,.032)],.0020,'dark')
rl([(0,.071,.010),(.003,.074,-.008),(-.002,.072,-.011)],.0026,'skin'); rl([(-.020,.0695,-.030),(0,.0715,-.038),(.020,.0695,-.030)],.0036,'kum'); ball((-.62,BY-.0715,1.868+.050),.0055,(1,.5,1)).data.materials.append(M['kum'])
for q_ in(0,.012): rl([(-.100+q_,.066,-.185),(-.048+q_,.0685,-.118),(.012+q_,.0695,-.150),(.080+q_,.0655,-.205)],.0032,'mari')
R=random.Random(4)
for k in range(33):
    a=math.pi*k/32; p=(-.62-.235*math.cos(a),BY-.055-.012*math.sin(a),2.075-.50*math.sin(a)**.9)
    for q in range(7): b=2*math.pi*q/7; o=ball((p[0]+.0135*math.cos(b),p[1]-.004,p[2]+.0135*math.sin(b)),.0115,seg=10); o.data.materials.append(M['mari' if (k+q)%3 else 'mari2']); smooth(o)
    o=ball((p[0],p[1]-.010,p[2]),.0125,seg=10); o.data.materials.append(M['mari2']); smooth(o)
picture((.30,BY-.012,1.83),(.31,.44),'calendar.png'); T([(.16,BY-.014,2.052),(.44,BY-.014,2.052)],.008,'dark'); T([(.27,BY-.013,2.05),(.30,BY-.01,2.10),(.33,BY-.013,2.05)],.003,'dark')
lathe((.95,BY-.0,2.02),[(0,0),(.135,0),(.140,.02),(.125,.045),(.118,.034),(0,.034)],'plastic').rotation_euler=(math.pi/2,0,0); lathe((.95,BY-.036,2.02),[(0,0),(.117,0),(.117,.002),(0,.003)],'cream').rotation_euler=(math.pi/2,0,0)
for k in range(12): a=k*math.pi/6; box((.95+.10*math.sin(a),BY-.040,2.02+.10*math.cos(a)),(.006,.004,.018),'dark',0,(0,a,0))
T([(.95,BY-.045,2.02),(.95+.052*math.sin(4.9),BY-.045,2.02+.052*math.cos(4.9))],.004,'dark'); T([(.95,BY-.047,2.02),(.95+.085*math.sin(1.2),BY-.047,2.02+.085*math.cos(1.2))],.003,'dark')
box((-1.18,BY-.018,1.18),(.16,.024,.115),'cream',.006)
for k in range(3): box((-1.225+.045*k,BY-.033,1.18),(.026,.012,.045),'white',.004,(.18*(-1)**k,0,0))
# table by the window: radio, steel tumbler, spectacles case, tablets
tx,ty=-1.18,.62; box((tx,ty,.60),(.62,.44,.035),'wood',.010,lump=.0015)
for x in(-.26,.26):
    for y in(-.17,.17): T([(tx+x,ty+y,.59),(tx+x*1.06,ty+y*1.06,0)],.020,'wood')
box((tx-.06,ty+.06,.715),(.30,.13,.19),'wood2',.026,(0,0,.12)); 
rd=Matrix.Translation((tx-.06,ty+.06,.715))@Matrix.Rotation(.12,4,'Z')
g=[box((x,-.070,.0),(.006,.008,.125),'cream',.002) for x in [-.115+.0145*k for k in range(10)]]+[lathe((.085,-.066,.035),[(0,0),(.034,0),(.034,.012),(0,.014)],'cream'),lathe((.085,-.066,-.045),[(0,0),(.018,0),(.016,.016),(0,.017)],'brass')]
for o in g[-2:]: o.rotation_euler=(math.pi/2,0,0)
bpy.context.view_layer.update(); place(g+[T([(.12,.03,.09),(.17,.03,.30)],.003,'steel',4)],rd)
lathe((tx+.19,ty-.08,.618),[(0,0),(.029,0),(.031,.004),(.039,.108),(.042,.112),(.039,.113),(.034,.104),(0,.10)],'steel')
# floor: bucket and mug, sandals, stool, plant
lathe((-.72,-.42,0),[(0,.004),(.118,.004),(.124,.012),(.156,.262),(.168,.266),(.168,.282),(.152,.282),(.148,.262),(.120,.03),(0,.03)],'plastic'); lathe((-.72,-.42,.20),[(0,0),(.142,0)],'steel')
T([(-.885,-.42,.268),(-.86,-.46,.32),(-.72,-.52,.345),(-.58,-.46,.32),(-.555,-.42,.268)],.0055,'steel'); lathe((-.40,-.60,0),[(0,.003),(.046,.003),(.050,.010),(.058,.115),(.062,.118),(.055,.116),(.046,.015),(0,.014)],'kum'); T([(-.345,-.60,.095),(-.300,-.60,.09),(-.300,-.60,.04),(-.350,-.60,.03)],.007,'kum')
for x,a in((.16,.10),(.36,-.06)):
    m_=Matrix.Translation((x,-.52,.014))@Matrix.Rotation(a,4,'Z'); g=[ball((0,.05,0),.052,(.86,1.2,.26)),ball((0,-.06,0),.058,(.90,1.3,.24))]; o=fuse(g,M['wood2'],.006,5); q=[o,T([(-.048,-.03,.004),(-.022,-.065,.038),(0,-.105,.014)],.008,'dark'),T([(.048,-.03,.004),(.022,-.065,.038),(0,-.105,.014)],.008,'dark')]; place(q,m_)
lathe((1.12,-.55,0),[(0,.235),(.02,.24),(.165,.245),(.178,.262),(.176,.286),(.160,.297),(0,.299)],'wood2')
for k in range(3): a=k*2.094+.4; T([(1.12+.09*math.cos(a),-.55+.09*math.sin(a),.25),(1.12+.145*math.cos(a),-.55+.145*math.sin(a),0)],.019,'wood2')
lathe((-1.45,-.52,0),[(0,.003),(.095,.003),(.100,.02),(.142,.225),(.156,.23),(.156,.262),(.140,.262),(.136,.235),(0,.225)],'terra')
for k in range(13):                                                                  # snake plant
    a=k*2.4; rr=.018+.0055*k; h=.62-.028*k+.05*R.random(); lean=.05+.017*k; b=Vector((-1.45+rr*math.cos(a),-.52+rr*math.sin(a),.22)); d=Vector((math.cos(a),math.sin(a),0))
    o=T([(0,0,0),(0,0,h*.35),(.012*math.sin(k),0,h*.72),(.02*math.sin(k),0,h)],[.022,.031,.026,.003],'leaf',5); o.matrix_world=Matrix.Translation(b)@Matrix.Rotation(a,4,'Z')@Matrix.Rotation(lean*1.6,4,'Y')@Matrix.Diagonal((.22,1.25,1,1))
# --- him
g=[] if view=='keep' else joshi(M,mood); place(g,Matrix.Translation((.02,.13,-.022))@Matrix.Rotation(-.16,4,'Z'))
# --- light
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; bg=w.node_tree.nodes['Background']; bg.inputs[0].default_value=(*((.86,.90,1.0) if warm else (.50,.66,.86)),1); bg.inputs[1].default_value=.75 if warm else .55
def area(p,t,e,sz,c): l=bpy.data.lights.new('a','AREA'); l.energy=e; l.size=sz; l.color=c; o=link(bpy.data.objects.new('a',l)); o.location=p; o.rotation_euler=(Vector(t)-Vector(p)).to_track_quat('-Z','Y').to_euler()
if warm:
    s_=bpy.data.lights.new('sun','SUN'); s_.energy=9; s_.angle=.010; s_.color=(1,.66,.32); o=link(bpy.data.objects.new('sun',s_)); o.rotation_euler=Vector((1.0,.50,-.17)).to_track_quat('-Z','Y').to_euler()
    area((LX-.5,.2,1.7),(0,.3,1),75,1.0,(1,.84,.62)); area((1.2,-2.6,2.4),(.1,.3,.9),58,2.2,(1,.93,.84)); area((-1.2,-2.4,1.6),(0,.1,1.1),24,1.2,(.86,.94,1))
else:
    area((LX-.5,.2,1.75),(0,.3,1),62,1.0,(.62,.78,1)); area((1.4,-2.6,2.4),(.1,.3,.9),24,2.2,(.66,.82,.95)); area((-1.0,-2.3,1.8),(0,.1,1.1),18,1.0,(.75,.88,1))
c=bpy.data.cameras.new('c'); o=link(bpy.data.objects.new('c',c)); A={'wide':((.10,-4.05,1.16 if warm else 1.42),(.14,.4,.99 if warm else 1.0),36),'close':((-.42,-1.75,1.24),(.05,.1,1.10),58)}['wide' if view=='keep' else view]; o.location=A[0]; o.rotation_euler=(Vector(A[1])-Vector(A[0])).to_track_quat('-Z','Y').to_euler(); c.lens=A[2]; sc.camera=o
c.dof.use_dof=True; c.dof.focus_distance=(Vector((0,.0,1.25))-Vector(A[0])).length; c.dof.aperture_fstop=2.2 if view=='wide' else 2.8
from card import use_card; use_card(); r=sc.render; sc.cycles.samples=S; sc.cycles.use_denoising=True; sc.cycles.max_bounces=6; sc.cycles.use_adaptive_sampling=True; r.resolution_x=W; r.resolution_y=H; sc.view_settings.view_transform='AgX'; sc.view_settings.look='AgX - Medium High Contrast' if warm else 'AgX - Base Contrast'; sc.view_settings.exposure=.12 if warm else .30

if os.environ.get('BORDER'): x0,x1,y0,y1=map(float,os.environ['BORDER'].split(',')); r.use_border=True; r.use_crop_to_border=True; r.border_min_x,r.border_max_x,r.border_min_y,r.border_max_y=x0,x1,y0,y1
OUT=os.environ['OUT']
if view=='keep':
    if warm: bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/room-warm.blend')
    for o in [o for o in sc.objects if o.type=='MESH']: bpy.data.objects.remove(o)
    bpy.ops.outliner.orphans_purge(do_recursive=True); bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/lamps-{mood}.blend')          # lamps, sky and camera only
else: r.filepath=f'{OUT}/home-{mood}-{view}{os.environ.get("TAG","")}.png'; bpy.ops.render.render(write_still=True)
print('faces',sum(len(o.data.polygons) for o in sc.objects if o.type=='MESH'))
