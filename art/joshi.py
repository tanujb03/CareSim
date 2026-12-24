from sculpt import *
def make_room(t, hands, gap=.0015):
    """cloth gives way behind a hand: any point of the cloth that would come through is pushed back"""
    from mathutils.bvhtree import BVHTree
    v,_=arr(t); push=np.zeros(len(v)); bpy.context.view_layer.update()
    for h in hands:
        T=BVHTree.FromPolygons([h.matrix_world@q.co for q in h.data.vertices],[tuple(f.vertices) for f in h.data.polygons])
        for i,q in enumerate(v):
            if q[1]>-.09: continue
            c,_,_,_=T.ray_cast(Vector((q[0],.10,q[2])),Vector((0,-1,0)))
            if c and q[1]<c.y+gap: push[i]=max(push[i],c.y+gap-q[1])
    E=np.empty(len(t.data.edges)*2,int); t.data.edges.foreach_get('vertices',E); E=E.reshape(-1,2); need=push.copy(); deg=np.bincount(E.ravel(),minlength=len(v))
    for _ in range(10):                                                                 # ease the dent out into the cloth around it
        s=np.zeros(len(v)); np.add.at(s,E[:,0],push[E[:,1]]); np.add.at(s,E[:,1],push[E[:,0]]); push=np.maximum(need,s/np.maximum(deg,1)*.97)
    v[:,1]+=push; put(t,v)
def hand_mesh(kind, M, side, arm=None):
    """a right hand in its own space: wrist at origin, fingers toward +z, palm toward -y; mirrored for the left"""
    f=.115; base=[(-.255,0,.26),(-.085,-.01,.31),(.09,0,.29),(.245,.01,.21)]; L=[.60,.66,.60,.48]; R=[.098,.102,.097,.086]
    P=[ball((0,0,0),.36,(1,.5,1.02)),ball((.05,0,-.2),.3,(1,.55,1)),ball((-.18,0,.16),.18,(1,.75,1)),ball((.2,0,.12),.18,(1,.75,1))]+limb([(.02,0,-.2),(.03,0,-.34),arm or (.05,.02,-.8)],[.2,.2,.185])
    G=[]
    bend={'relax':(.30,.42,.35),'grip':(1.05,1.15,.6),'hold':(.38,.62,.55),'offer':(.10,.18,.14)}[kind]
    for i,(b,l,r) in enumerate(zip(base,L,R)):
        a=0; p=Vector(b); pts=[p.copy()]; spread=(i-1.5)*(.05 if kind!='offer' else .1)
        for j,(q,sg) in enumerate(zip(bend,(.45,.32,.26))):
            a+=q*(1+.12*i*(kind=='relax')); p=p+Vector((math.sin(spread),-math.sin(a),math.cos(a)))*l*sg; pts.append(p.copy())
        P+=limb(pts,[r*1.05,r*1.06,r*.98,r*.84])
        for q in pts[1:3]: G.append(([q+Vector((-r,.6*r,0)),q+Vector((0,r,0)),q+Vector((r,.6*r,0))],.010,.02))
    th={'relax':[(-.24,-.02,-.16),(-.40,-.14,.04),(-.44,-.24,.26)],'grip':[(-.24,-.03,-.14),(-.34,-.24,.0),(-.24,-.42,.13)],'hold':[(-.24,-.02,-.16),(-.42,-.06,.06),(-.46,-.13,.30)],'offer':[(-.26,0,-.14),(-.47,-.05,.05),(-.60,-.10,.27)]}[kind]
    P+=limb(th,[.125,.112,.092]); o=fuse(P,M['skin'],.021,7)
    for k,x in enumerate((-.17,0,.17)): G.append(([(x,.3,-.2),(x*1.2,.2,.18)],-.012,.03))
    press(o,G); s=Matrix.Diagonal((f*side,f,f,1)); o.data.transform(s)
    if side<0: o.data.flip_normals()
    return smooth(o)
def head(M, mood):
    warm=mood=='warm'; S=.128
    P=[ball((0,.14,.2),.93,(.86,1.02,.94)),ball((0,-.14,-.22),.72,(.9,.86,1.04)),ball((0,-.38,-.80),.29,(1.2,.85,.7)),ball((0,-.42,-.52),.42,(1.15,.9,.8))]
    for s in(-1,1): P+=[ball((s*.41,-.51,-.27 if warm else -.31),.25 if warm else .23,(1,.9,.95)),ball((s*.47,-.10,-.56),.25,(.8,1,1)),ball((s*.13,-.99,-.31),.095),ball((s*.86,.05,.0),.24,(.34,.72,1.12),(0,s*.12,s*-.35)),ball((s*.86,.02,-.22),.10,(.5,.8,1))]
    P+=limb(curve([(-.55,-.60,.14),(-.28,-.79,.20),(0,-.80,.13),(.28,-.79,.20),(.55,-.60,.14)],6),.105 if warm else .115)+limb([(0,-.80,.10),(0,-.99,-.18)],[.085,.125])+[ball((0,-1.05,-.26),.158,(1.05,.95,.9))]
    lip=.055 if warm else -.035
    P+=limb(curve([(-.24,-.76,-.64+lip),(0,-.87,-.665),(.24,-.76,-.64+lip)],6),.05)+limb([(0,.16,-.72),(0,.34,-1.55)],[.43,.45])
    for s in(-1,1): P+=([ball((s*.27,-.72,-.62),.09)] if warm else [])+limb(curve([(s*.13,-.80,-.10+(.03 if warm else 0)),(s*.31,-.81,-.19+(.07 if warm else 0)),(s*.49,-.69,-.11+(.03 if warm else 0))],6),.056 if warm else .052)      # under the eyes
    o=fuse(P,M['skin'],.026,9)
    G=[([(-.42,-.62,z),(-.15,-.78+.02,z+.03),(.15,-.78+.02,z+.02),(.42,-.62,z+.01)],.020,.030) for z in(.40,.53,.66)]
    for s in(-1,1):
        G+=[([(s*.17,-1.0,-.24),(s*(.36 if warm else .32),-.82,-.42),(s*(.47 if warm else .40),-.68,-.68)],.062 if warm else .050,.050),([(s*.56,-.60,.02),(s*.74,-.40,.08)],.034 if warm else .018,.022),([(s*.56,-.60,-.05),(s*.75,-.38,-.08)],.034 if warm else .018,.022),([(s*.55,-.60,-.11),(s*.70,-.42,-.20)],.030 if warm else .010,.022),([(s*.30,-.79,-.28),(s*.48,-.68,-.24)],.016,.03),
            ([(s*.92,-.08,.14),(s*.97,.10,.16),(s*.97,.13,-.03),(s*.94,.0,-.16)],.045,.04),([(s*.62,-.45,-.35),(s*.56,-.42,-.62)],.020,.04),([(s*.10,-.86,.18),(s*.07,-.86,.34)],.022 if warm else .042,.030),([(s*.16,-.12,-1.0),(s*.12,-.06,-1.4)],-.02,.05)]
    G+=[([(-.2,-.60,-.76),(0,-.66,-.78),(.2,-.60,-.76)],.03,.04),([(-.26,-.76,-.575+lip),(0,-.9,-.635),(.26,-.76,-.575+lip)],.05,.024)]; press(o,G); lumps(o,.004,16,3); out=[o]
    gx,gz=(0.0,.0) if warm else (-.055,-.045)
    for s in(-1,1):
        c=(s*.315,-.665,.0); e=ball(c,.165,seg=32); e.data.materials.append(M['eye']); smooth(e); out.append(e)
        i=ball((c[0]+gx,c[1]-.140,c[2]+gz-.012),.084,(1,.42,1)); i.data.materials.append(M['iris']); smooth(i); out.append(i)
        g=ball((c[0]+gx-.022,c[1]-.176,c[2]+gz+.022),.013,(1,.5,1)); g.data.materials.append(M['glint']); smooth(g); out.append(g)
        lid=ball((0,0,0),.186,seg=40); bpy.ops.object.transform_apply(scale=True); k=.026 if warm else .004
        cut(lid,lambda q:q.z>(k-.05*(q.x/.186)**2)); so=lid.modifiers.new('s','SOLIDIFY'); so.thickness=.022; so.offset=-1; lid.data.materials.append(M['skin']); smooth(lid); lid.location=c; lid.rotation_euler=(0,s*(.10 if warm else .20),0); out.append(lid)
    R=random.Random(3)
    def tuft(a,b,c,r,m='hair'): t=tube([a,b,c],[r*.75,r,r*.25],4); t.data.materials.append(M[m]); smooth(t); out.append(t)
    for s in(-1,1):
        for k in range(10):                                    # brows
            q=k/9; x=.10+.40*q; z=.235+(.075*math.sin(q*2.6) if warm else (.050-.085*q))+R.uniform(-.012,.012); y=-.905+.52*max(0,x-.18)**1.35
            tuft((s*x,y,z),(s*(x+.075),y-.045+.05*q,z+.030),(s*(x+.165),y+.045+.10*q,z+.012-.05*q),.027)
        for k in range(11):                                    # moustache
            q=k/10; tuft((s*(.015+.05*q),-1.0+.03*q,-.40-.05*q),(s*(.14+.15*q),-.985+.06*q,-.47-.075*q+(.03 if warm else 0)),(s*(.27+.27*q),-.88+.13*q,-.62-.05*R.random()+.05*q+(.085+.05*q if warm else 0)),.040)
        H=[]                                                       # hair: one soft mass round the sides and back, combed with a needle
    for s in(-1,1):
        for k in range(22):
            a=.80+(math.pi-.80)*k/21; top=.36+.22*math.sin(min(a,1.5)); low=-.18-.42*max(0,min(1,(a-1.15)/.5))
            for q in range(5):
                z=low+(top-low)*q/4; f=max(.3,1-((z-.2)/1.0)**2)**.5; H.append(ball((s*math.sin(a)*.86*f,.13-math.cos(a)*1.0*f,z),.105 if 0<q<4 else .082,seg=14))
    hm=fuse(H,M['hair'],.024,5); G=[]
    for s in(-1,1):
        for k in range(26):
            a=.72+.093*k; z=.44-.03*(k%3)
            G.append(([(s*math.sin(a+d)*.98*(1-.06*q),.13-math.cos(a+d)*1.12*(1-.06*q),z-.30*q) for q,d in((0,0),(1,.10),(2,.17),(2.9,.20))],.030 if k%2 else .018,.020))
    press(hm,G); lumps(hm,.010,9,8); out.append(hm)
    for s in(-1,1):
        for k in range(12):
            a=.70+.16*k+R.uniform(-.04,.04); z=R.uniform(.30,.46); f=max(.35,1-((z-.2)/.98)**2)**.5; p=lambda da,dz,o_: (s*math.sin(a+da)*(.86*f+o_),.13-math.cos(a+da)*(1.0*f+o_),z+dz)
            tuft(p(-.05,.03,.06),p(.12,.05,.13),p(.34,-.10,.10),.036)
    for s in(-1,1):                                            # spectacles
        ring=[(s*.33+.235*math.cos(t)*1.03,-.905+.10*abs(math.cos(t)*.235+s*.33-0)**1.5,-.005+.205*math.sin(t)) for t in [i*math.pi/6 for i in range(12)]]
        t=tube(ring,.019,4,True); t.data.materials.append(M['frame']); out.append(smooth(t)); t=tube([(s*.565,-.86,.05),(s*.80,-.45,.06),(s*.90,.02,.05),(s*.90,.16,-.06)],[.018,.017,.017,.014],4); t.data.materials.append(M['frame']); out.append(smooth(t))
    t=tube([(-.105,-.90,.03),(0,-.935,.06),(.105,-.90,.03)],.018,4); t.data.materials.append(M['frame']); out.append(smooth(t))
    for x in out: x.matrix_world=Matrix.Scale(S,4)@x.matrix_world
    return out
def body(M, mood):
    warm=mood=='warm'; h=0 if warm else 1; out=[]
    sh=[(-.182,.215-.035*h,1.022-.02*h),(.182,.215-.035*h,1.022-.02*h)]
    core=[ball((0,.22,.60),.20,(1.1,.92,.8)),ball((0,.20-.01*h,.76),.185,(1.08,.92,1.05)),ball((0,.22-.03*h,.94-.01*h),.185,(1.16,.86,1.0))]+limb([sh[0],(0,.235-.03*h,1.075-.02*h),sh[1]],[.082,.095,.082])
    if warm: el=[(-.290,.11,.80),(.290,.11,.80)]; wr=[(-.150,-.075,.755),(.152,-.068,.757)]
    else:    el=[(-.292,.05,.815),(.295,.04,.80)]; wr=[(-.112,-.178,.898),(.122,-.186,.792)]
    sl=[]
    for s_,e,w in zip(sh,el,wr): w2=Vector(e).lerp(Vector(w),.80); sl+=limb([s_,e],[.074,.060])+limb([e,w2],[.060,.053])
    hip=[(-.10,.20,.585),(.10,.20,.585)]; kn=[(-.155,-.245,.565),(.155,-.245,.565)]; an=[(-.150,-.215,.155),(.150,-.215,.155)]
    lap=[]
    for a,b in zip(hip,kn): lap+=limb([a,Vector(a).lerp(Vector(b),.70)],[.115,.092])          # kurta over the thighs
    lap+=[ball((0,.0,.572),.12,(1.35,1.6,.55))]
    k=fuse(core+sl+lap,M['kurta'],.0105,9); G=[]
    for s,e,w in zip((-1,1),el,wr):
        E=Vector(e); W=Vector(w); A=Vector(sh[0] if s<0 else sh[1])
        for q in range(5): c=E+(A-E)*(.10+.13*q); G.append(([c+Vector((s*.075,-.03,.02)),c+Vector((0,-.085,-.012)),c+Vector((-s*.07,-.035,-.04))],.011-.001*q,.015))
        for q in range(4): c=E+(W-E)*(.08+.17*q); G.append(([c+Vector((s*.07,-.02,.035)),c+Vector((s*.02,-.06,.0)),c+Vector((-s*.05,-.03,-.055))],.010,.014))
        G+=[([(s*.03,.02,.70),(s*.11,-.06,.675),(s*.20,-.03,.63)],.013,.017),([(s*.02,-.02,.665),(s*.10,-.12,.655),(s*.21,-.12,.60)],.012,.016),([(s*.05,-.16,.64),(s*.14,-.17,.665),(s*.24,-.13,.61)],.009,.014),([(s*.23,.12,.60),(s*.25,-.02,.58),(s*.25,-.12,.555)],.010,.02)]
    press(k,G); lumps(k,.0014,38,1); out.append(k)
    for e,w,s in zip(el,wr,(-1,1)):                                                     # cuffs
        a=Vector(e).lerp(Vector(w),.80); d=(Vector(w)-Vector(e)).normalized(); bpy.ops.mesh.primitive_torus_add(major_radius=.054,minor_radius=.0125,location=a+d*(.052 if warm else .036)); t=bpy.context.object; t.rotation_mode='QUATERNION'; t.rotation_quaternion=d.to_track_quat('Z','Y'); t.data.materials.append(M['kurta']); out.append(smooth(t))
    legs=[]
    for a,b,c in zip(hip,kn,an): legs+=limb([Vector(a).lerp(Vector(b),.5),b],[.086,.074])+limb([b,c],[.073,.066])
    g=fuse(legs,M['pyjama'],.0105,8); G=[]
    for s in(-1,1):
        x=s*.153
        for q,(z,dp) in enumerate(((.515,.007),(.255,.004),(.215,.006),(.182,.005))): G.append(([(x-.08,-.23,z+.025*(-1)**q),(x,-.30,z-.012*(-1)**q),(x+.08,-.24,z+.005)],dp,.011))
        G+=[([(x-s*.02,-.315,.60),(x-s*.028,-.30,.42),(x-s*.01,-.29,.25)],.009,.016),([(x+s*.045,-.29,.56),(x+s*.05,-.27,.40),(x+s*.035,-.26,.27)],.008,.015),([(x-s*.05,-.28,.54),(x-s*.055,-.26,.44)],.007,.013)]
    press(g,G); lumps(g,.0014,34,2); out.append(g)
    # sleeveless sweater
    sw=fuse([ball((0,.22,.63),.205,(1.12,.95,.7)),ball((0,.20-.01*h,.76),.200,(1.09,.94,1.05)),ball((0,.22-.03*h,.94-.01*h),.200,(1.15,.88,1.0))]+limb([(-.13,.225-.03*h,1.055-.02*h),(0,.24-.03*h,1.085-.02*h),(.13,.225-.03*h,1.055-.02*h)],[.094,.100,.094]),M['sweater'],.0095,9)
    press(sw,[([(-.19,.05,.72),(-.08,.0,.70),(.02,.01,.72)],.013,.022),([(.19,.05,.75),(.09,.0,.725),(-.01,.01,.745)],.012,.022),([(-.20,.09,.82),(-.12,.03,.80),(-.05,.02,.815)],.009,.02),([(.20,.1,.86),(.13,.04,.835),(.06,.02,.85)],.009,.02),([(-.18,.1,.665),(0,.0,.655),(.18,.1,.665)],-.010,.022)])
    vy=.965 if not h else .945
    def keep(q):
        if q.z<.645: return False
        if q.y<.21 and q.z>vy+abs(q.x)*1.75-.03: return False
        return abs(q.x)<.196-.25*max(0,q.z-.93) or q.z<.87
    cut(sw,keep); so=sw.modifiers.new('s','SOLIDIFY'); so.thickness=.012; so.offset=-1; out.append(sw)
    out+=hem(sw,.0105,M['sweater2'])
    def onto(o,pts,r,m,off=.004):                                                       # a rib that follows the surface
        dg=bpy.context.evaluated_depsgraph_get(); P=[]
        for p in pts:
            ok,co,n,_=o.closest_point_on_mesh(Vector(p)); P.append(co+n*off)
        t=tube(P,r,5); t.data.materials.append(m); out.append(smooth(t))
    # collar of the kurta, and buttons
    for s in(-1,1): onto(k,[(s*.012,.03,1.005),(s*.05,.06,1.07),(s*.085,.13,1.125),(s*.08,.22,1.14)],.013,M['kurta'],.006)
    # feet
    for s in(-1,1):
        x=s*.150; F=[ball((x,-.215,.095),.052,(1,1,1))]+limb([(x,-.215,.07),(x+s*.008,-.36,.05)],[.050,.048]); 
        for q,(dx,l,r) in enumerate(((-.036,.082,.022),(-.010,.078,.0165),(.012,.070,.0155),(.031,.058,.0145),(.047,.044,.0135))): F+=limb([(x+s*(.008+dx),-.37,.044),(x+s*(.01+dx*1.15),-.37-l,.030)],[r*1.05,r])
        out.append(fuse(F,M['skin'],.0062,5))
    # hands
    def orient(o,w,fwd,palm):
        z=Vector(fwd).normalized(); y=-(Vector(palm)-z*Vector(palm).dot(z)).normalized(); x=y.cross(z); o.matrix_world=Matrix.Translation(w)@Matrix((x,y,z)).transposed().to_4x4(); out.append(o)
    if warm:
        orient(hand_mesh('relax',M,-1),Vector((-.105,-.125,.752)),(.62,-.74,-.10),(.05,-.05,-1)); orient(hand_mesh('relax',M,1),Vector((.108,-.115,.754)),(-.70,-.66,-.10),(-.05,-.05,-1))
    else:
        def hold(side,w,fwd,palm,e,wrist):                                              # the wrist bends to meet the sleeve
            z=Vector(fwd).normalized(); y=-(Vector(palm)-z*Vector(palm).dot(z)).normalized(); x=y.cross(z); d=Vector(e).lerp(Vector(wrist),.80)-Vector(w)
            orient(hand_mesh('hold',M,side,(d.dot(x)*side/.115,d.dot(y)/.115,d.dot(z)/.115)),Vector(w),fwd,palm)
        hold(-1,(-.075,-.196,.905),(.95,-.10,.16),(.10,1,-.05),el[0],wr[0]); hold(1,(.085,-.206,.790),(-.95,-.10,.14),(-.10,1,-.05),el[1],wr[1]); hands=out[-2:]
    # towel
    if warm:                                                                            # folded neatly on his lap
        bits=[]
        for q,(z,w_,d) in enumerate(((.672,.305,.215),(.694,.300,.210),(.716,.296,.206))):
            bpy.ops.mesh.primitive_cube_add(size=1,location=(.004*(-1)**q,-.085,z)); o=bpy.context.object; o.scale=(w_,d,.0235); bpy.ops.object.transform_apply(location=False,scale=True); b_=o.modifiers.new('b','BEVEL'); b_.width=.011; b_.segments=5; bpy.ops.object.modifier_apply(modifier='b'); sb=o.modifiers.new('s','SUBSURF'); sb.subdivision_type='SIMPLE'; sb.levels=3; bpy.ops.object.modifier_apply(modifier='s'); lumps(o,.0028,26,q); o.data.materials.append(M['towel']); out.append(smooth(o))
        for x in(-.115,-.100,.108): 
            t=tube([(x,-.19,.690),(x,-.1945,.718),(x,-.18,.7300),(x,-.085,.7295),(x,.015,.7295)],.0042,3); t.data.materials.append(M['sweater2']); out.append(smooth(t))
    else:
        B=[]
        R_=np.array(((.998,-.112,.082,.027,.010),(.975,-.118,.084,.034,.008),(.925,-.128,.078,.043,.004),(.870,-.136,.072,.047,0),(.800,-.144,.074,.048,0),(.735,-.156,.086,.048,-.004),(.675,-.176,.098,.044,-.006),(.625,-.200,.108,.036,-.008),(.585,-.214,.112,.026,-.010)))
        for z,y,w,r,tl in [R_[i]+(R_[i+1]-R_[i])*f for i in range(len(R_)-1) for f in(0,.25,.5,.75)]+[R_[-1]]: B+=limb([(-w,y,z-tl),(0,y-.012,z+.003),(w,y,z+tl)],r,.020,10)
        t=fuse(B,M['towel'],.0058,8)
        press(t,[([(x*.95,-.2,1.03),(x,-.2,.93),(x*1.05+.004,-.2,.82),(x*1.35,-.2,.70),(x*1.65+.006,-.2,.57)],d,w) for x,d,w in((-.088,.016,.010),(-.058,-.010,.009),(-.034,.018,.009),(-.004,.012,.008),(.026,-.011,.010),(.050,.019,.009),(.082,.014,.010))]); lumps(t,.0022,40,5)
        make_room(t,hands); out.append(t)
        from mathutils.bvhtree import BVHTree
        T=BVHTree.FromPolygons([q.co for q in t.data.vertices],[tuple(f.vertices) for f in t.data.polygons])
        for z in(.700,.684):                                                            # the woven border, lying in the folds
            L=[T.ray_cast(Vector((x,-.6,z+.06*x)),Vector((0,1,0)))[0] for x in np.linspace(-.128,.128,23)]; q=tube([c+Vector((0,-.0008,0)) for c in L if c],.0040,3); q.data.materials.append(M['sweater2']); out.append(smooth(q))
    return out
def joshi(M, mood):
    b=body(M,mood); hd=head(M,mood)
    place(hd, Matrix.Translation((0,.135,1.315)) @ Matrix.Rotation(-.06,4,'Z') @ Matrix.Rotation(-.05,4,'X') @ Matrix.Rotation(.10,4,'Y') if mood=='warm' else Matrix.Translation((-.012,.075,1.285)) @ Matrix.Rotation(-.55,4,'Z') @ Matrix.Rotation(.24,4,'X'))
    return b+hd
def palette():
    M=dict(skin=clay('skin','9C5F3B',.60,.22,30,.10,.12,.6,.4),kurta=clay('kurta','EFE9DC',.82,.20,30,.04,0,.5),pyjama=clay('pyjama','AFC0C6',.84,.2,30,.04,0,.5),sweater=clay('sweater','7C3428',.90,.62,26,.10,0,0,.18,520),sweater2=clay('sweater2','6A2A20',.88,.5,60,.06,0,0,.2),
      hair=clay('hair','F1EEE8',.75,.35,45,.05,0,.0),eye=clay('eye','F3EEE3',.25,0,20,.02,0,0,.5,0,.6),iris=clay('iris','24130D',.55,0,20,.1,0,0,.15),frame=clay('frame','2B1A12',.30,.05,30,.1,0,0,.5,0,.5),towel=clay('towel','E9A11C',.92,.6,70,.08,0,0,.15))
    g=bpy.data.materials.new('glint'); g.use_nodes=True; p=g.node_tree.nodes['Principled BSDF']; p.inputs['Emission Color'].default_value=(1,1,1,1); p.inputs['Emission Strength'].default_value=2.5; M['glint']=g
    l=bpy.data.materials.new('lens'); l.use_nodes=True; n=l.node_tree.nodes; k=l.node_tree.links; t=n.new('ShaderNodeBsdfTransparent'); gl=n.new('ShaderNodeBsdfGlossy'); gl.inputs['Roughness'].default_value=.05; mx=n.new('ShaderNodeMixShader'); mx.inputs[0].default_value=.015; k.new(t.outputs[0],mx.inputs[1]); k.new(gl.outputs[0],mx.inputs[2]); k.new(mx.outputs[0],n['Material Output'].inputs['Surface']); M['lens']=l
    return M
def studio(W,H,S,view):
    """the light and camera every comparison of him uses"""
    from card import use_card
    s=bpy.context.scene
    bpy.ops.mesh.primitive_cube_add(size=1,location=(0,.45,.24)); o=bpy.context.object; o.scale=(1.6,.9,.48); o.data.materials.append(clay('b','D8D2C4'))
    bpy.ops.mesh.primitive_plane_add(size=9); bpy.context.object.data.materials.append(clay('f','8FB5A6')); bpy.ops.mesh.primitive_plane_add(size=9,location=(0,1.4,0),rotation=(math.pi/2,0,0)); bpy.context.object.data.materials.append(clay('w','9CC4B4'))
    w=bpy.data.worlds.new('w'); s.world=w; w.use_nodes=True; w.node_tree.nodes['Background'].inputs[0].default_value=(.75,.86,.9,1); w.node_tree.nodes['Background'].inputs[1].default_value=.45
    for loc,e,sz,c in (((-2.2,-1.8,2.6),70,1.0,(1,.90,.76)),((2.4,-1.5,1.4),14,2,(.7,.85,1)),((.6,1.2,2.4),24,.6,(1,.95,.85))):
        l=bpy.data.lights.new('l','AREA'); l.energy=e; l.size=sz; l.color=c; o=link(bpy.data.objects.new('l',l)); o.location=loc; o.rotation_euler=(Vector((0,.1,1))-Vector(loc)).to_track_quat('-Z','Y').to_euler()
    c=bpy.data.cameras.new('c'); o=link(bpy.data.objects.new('c',c)); T={'face':((-.12,-1.35,1.36),(0,.1,1.29),70),'full':((-.35,-2.9,1.15),(0,0,.76),58),'near':((-.10,-.95,1.33),(0,.05,1.295),110),'side':((1.9,-1.5,1.3),(0,0,.95),70)}[view]; o.location=T[0]; o.rotation_euler=(Vector(T[1])-Vector(T[0])).to_track_quat('-Z','Y').to_euler(); c.lens=T[2]; s.camera=o
    use_card(); s.cycles.samples=S; s.cycles.use_denoising=True; s.render.resolution_x=W; s.render.resolution_y=H; s.view_settings.view_transform='AgX'; s.view_settings.look='AgX - Medium High Contrast'
if __name__=='__main__':
    # joshi.py sculpt <warm|cold>            makes him and keeps him in out/
    # joshi.py render <warm|cold> <W> <H> <samples> <face|full>...
    import sys,os
    job,mood=sys.argv[1:3]; keep=os.path.join(os.environ['OUT'],f'detailed-{mood}.blend')
    if job=='sculpt':
        bpy.ops.wm.read_factory_settings(use_empty=True); joshi(palette(),mood); bpy.ops.wm.save_as_mainfile(filepath=keep)
        print(mood,'faces',sum(len(o.data.polygons) for o in bpy.data.objects if o.type=='MESH'))
    else:
        W,H,S=map(int,sys.argv[3:6])
        for view in sys.argv[6:]:
            bpy.ops.wm.open_mainfile(filepath=keep); studio(W,H,S,view); bpy.context.scene.render.filepath=os.path.join(os.environ['OUT'],f'detailed-{mood}-{view}.png'); bpy.ops.render.render(write_still=True)
