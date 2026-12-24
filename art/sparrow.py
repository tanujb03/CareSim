"""The Copilot: a clay house sparrow with a marigold round its neck. python3 sparrow.py <pose|all> <samples>
Poses: rest, look, press, fly-1, fly-2, hello, sleep. Its feet stand at 50% across, 90% down, in every standing pose."""
import os,sys,math
WHICH,S=sys.argv[1],int(sys.argv[2]); sys.argv=['x','none','8']
from sculpt import *
import objects as OB
D=os.path.dirname(os.path.abspath(__file__)); OUT=os.environ.get('OUT',D)
R=Matrix.Rotation
def paint(o,m): o.data.materials.clear(); o.data.materials.append(m); return smooth(o)
def make(k,name=None,P=None):
    OB.S=S; OB.scene(400,400,2.36,(0,-6,.55),(0,0,.0),-.12)
    br=clay('br','9C5E38',.75,.45,14,.16,0,.6); dk=clay('dk','5E3420',.75,.45,14,.14,0,.5); be=clay('be','EFE4CF',.8,.4,14,.06,0,.5); gr=clay('gr','A9A79B',.8,.4,14,.08,0,.5); bk=clay('bk','2B1D18',.65,.3,20,.08,0,.3); wh=clay('wh','F7F1E4',.8,.35,16,.04,0,.4); bl=clay('bl','4A3A30',.45,.2,20,.08); lg=clay('lg','B87850',.6,.2,20,.08); ey=clay('ey','17100D',.12,0,20,.02,0,0,.6); sp=clay('sp','FFFFFF',.3,0,20,0,0,0); M_=[clay('ma','F5A107',.75,.25,20,.12),clay('mb','E87A0A',.75,.25,20,.12)]
    p=dict(rest=dict(b=.10,h=.0,ht=.55,hz=0,w=0,sq=.10),look=dict(b=.50,h=.42,ht=.30,hz=-.02,w=0,sq=0),press=dict(b=.92,h=.62,ht=.10,hz=-.04,w=.10,sq=0),hello=dict(b=-.02,h=-.06,ht=.72,hz=.03,w=1.15,sq=0),sleep=dict(b=.06,h=.42,ht=.5,hz=-.10,w=0,sq=.14)).get(k) or dict(b=.05,h=.05,ht=.35,hz=0,w={'fly-1':1.35,'fly-2':-.55}[k],sq=0,fly=1)
    p=P or p
    B=[]                                                                                 # body, facing -x
    b=fuse([ball((0,0,0),.44,(1.10,.92,.94)),ball((-.20,0,.02),.40,(1,.95,1)),ball((.34,0,.05),.27,(1.2,.85,.85)),ball((-.28,0,.26),.29,(1,.95,1))],br,.020,8); lumps(b,.008,9,1); B.append(b)
    q=fuse([ball((-.20,0,-.13),.405,(1.02,.93,.88)),ball((.10,0,-.16),.36,(1.15,.90,.80))],be,.020,8); lumps(q,.008,9,2); B.append(q)
    tl=fuse(limb([(.46,0,.06),(.80,0,.10),(1.10,0,.13)],[.15,.12,.115],.03),dk,.016,6); v,n=arr(tl); v[:,2]=.06+(v[:,0]-.46)*.16+(v[:,2]-.06-(v[:,0]-.46)*.12)*.34; put(tl,v); press(tl,[([(.55,y,.12),(.85,y*1.1,.17),(1.15,y*1.2,.2)],.016,.014) for y in(-.05,.03)]); B.append(tl)
    def wing(s):
        w=fuse(limb([(0,0,0),(.26,0,-.05),(.52,0,-.06),(.76,0,-.03)],[.215,.215,.150,.055],.035),dk,.014,7); v,n=arr(w); v[:,1]*=.36; put(w,v)
        press(w,[([(.10+.02*i,s*.1,.13-.075*i),(.40,s*.1,.05-.045*i),(.72-.05*i,s*.1,-.02-.02*i)],.020,.016) for i in range(4)]); lumps(w,.005,10,3)
        bar_=T_([(-.02,s*.085,-.13),(.10,s*.088,-.02),(.16,s*.082,.10)],.026,wh); return [w,bar_]
    def T_(p_,r,m): o=tube(p_,r,6); o.data.materials.append(m); return smooth(o)
    for s in(-1,1):
        w=wing(s); a=p['w'] if (s<0 or p.get('fly')) else 0
        Mx=Matrix.Translation((-.10,s*.37,.12))
        if p.get('fly'): Mx=Mx@R(s*a,4,'X')@Matrix.Translation((0,s*.10,0))@R(s*-1.05,4,'Z')@R(math.pi/2*.0,4,'Y')
        else: Mx=Mx@R(s*-.10,4,'Z')@R(-a if k=='hello' else -a*.4,4,'Y')
        if p.get('fly'):                                                                 # open wing: long, flat, spread to the side
            for o in w: bpy.data.objects.remove(o)
            w=[]; f=fuse(limb([(0,0,0),(.03,s*.32,.0),(.12,s*.66,.0)],[.20,.20,.13],.035)+sum([limb([(.08+.02*i,s*(.04+.125*i),0),(.40+.012*i,s*(.06+.165*i),0)],[.115,.082],.03) for i in range(6)],[]),dk,.015,6); v,n=arr(f); v[:,2]*=.30; put(f,v); press(f,[([(.10+.02*i,s*(-.02+.125*i),.05),(.44+.012*i,s*(-.02+.165*i),.04)],.018,.014) for i in range(1,6)]+[([(.10+.02*i,s*(-.02+.125*i),-.05),(.44+.012*i,s*(-.02+.165*i),-.04)],.018,.014) for i in range(1,6)]); lumps(f,.004,10,3); w=[f]; Mx=Matrix.Translation((-.10,s*.26,.16))@R(s*a,4,'X')@R(.12,4,'Y')
        bpy.context.view_layer.update(); place(w,Mx); B+=w
    H=[]                                                                                 # head, its own centre at the neck
    h=fuse([ball((0,0,.20),.335,(1.02,.98,.96)),ball((-.10,0,.14),.27)],br,.018,7); lumps(h,.006,9,4); H.append(h)
    c=fuse([ball((-.03,0,.30),.300,(1.02,.86,.86))],gr,.018,5); lumps(c,.006,9,5); H.append(c)
    for s in(-1,1):
        ck=fuse([ball((-.13,s*.215,.115),.155,(1.05,.62,.86))],wh,.012,4); H.append(ck)
        if k=='sleep': H.append(T_([(-.262,s*.246,.268),(-.195,s*.300,.232),(-.118,s*.300,.268)],.017,bk))
        else:
            H.append(paint(ball((-.195,s*.228,.262),.098,(1,.60,1.04)),wh)); e=paint(ball((-.205,s*.250,.262),.081,(1,.62,1.06)),ey); H.append(e); H.append(paint(ball((-.238,s*.295,.298),.024,(1,.6,1)),sp)); H.append(paint(ball((-.182,s*.300,.232),.011,(1,.6,1)),sp))
    bb=fuse([ball((-.25,0,-.02),.135,(.9,.95,1.0)),ball((-.20,0,-.13),.13,(.8,1.05,.9))],bk,.012,5); H.append(bb)
    op=.10 if k=='hello' else 0
    up=fuse(limb([(-.29,0,.175),(-.40,0,.165),(-.535,0,.125)],[.082,.062,.014],.012),bl,.008,4); lo=fuse(limb([(-.29,0,.120),(-.38,0,.112-op*.4),(-.485,0,.100-op)],[.060,.044,.012],.012),bl,.008,4); H+=[up,lo]
    place(H,Matrix.Translation((-.33,0,.33+p['hz']))@R(p['ht'],4,'Z')@R(-p['h'],4,'Y'))
    # marigold garland at the neck
    ring=[(-.27+.315*math.cos(a),.345*math.sin(a),.225+.05*math.cos(a)-.02*math.sin(a)) for a in [i*2*math.pi/15 for i in range(15)]]; n0=len(bpy.data.objects); before=set(bpy.data.objects); OB.marigolds(ring,M_,.078); G=[o for o in bpy.data.objects if o not in before]
    A=B+H+G; bpy.context.view_layer.update(); place(A,Matrix.Translation((0,0,-p['sq']))@R(-p['b'],4,'Y')@R(0,4,'Z'))
    L=[]
    if not p.get('fly'):
        for s in(-1,1):
            f=(.02,s*.17,-.72); L.append(T_([(.06,s*.17,-.30-p['sq']*.6),(.075,s*.17,-.52),f],[.050,.036,.034],lg))
            for a in(-.5,0,.5): L.append(T_([f,(f[0]-.13*math.cos(a),f[1]+.13*math.sin(a),-.725),(f[0]-.23*math.cos(a),f[1]+.23*math.sin(a),-.765)],[.034,.031,.016],lg))
            L.append(T_([f,(f[0]+.13,f[1],-.735),(f[0]+.18,f[1],-.775)],[.032,.027,.014],lg))
    else:
        for s in(-1,1): L.append(T_([(.12,s*.13,-.33),(.26,s*.13,-.42),(.34,s*.13,-.40)],[.045,.034,.02],lg))
    bpy.context.view_layer.update(); place(A+L,Matrix.Translation((0,0,-.10))@R(.42,4,'Z'))
    r=bpy.context.scene.render; r.filepath=f'{OUT}/sparrow-{name or k}.png'; bpy.ops.render.render(write_still=True)
if __name__=='__main__':
    for k in('rest','look','press','fly-1','fly-2','hello','sleep'):
        if WHICH in('all',k): make(k)
    if WHICH=='frames':                                                                  # 12 pictures a second, like stop-motion
        r_,l_,p_=dict(b=.10,h=.0,ht=.55,hz=0,w=0,sq=.10),dict(b=.50,h=.42,ht=.30,hz=-.02,w=0,sq=0),dict(b=.92,h=.62,ht=.10,hz=-.04,w=.10,sq=0); mix=lambda a,b,q:{i:a[i]+(b[i]-a[i])*q for i in a}
        for i,f in enumerate([r_,mix(r_,l_,.55),l_,mix(l_,p_,.6),p_,mix(p_,l_,.5),mix(l_,r_,.6)]): make('rest',f'peck-{i}',f)
        for i,w in enumerate((1.35,.75,.05,-.55,.05,.75)): make('fly-1',f'flap-{i}',dict(b=.05,h=.05,ht=.35,hz=0,w=w,sq=0,fly=1))
        make('sleep','blink-0',dict(b=.10,h=.0,ht=.55,hz=0,w=0,sq=.10))
