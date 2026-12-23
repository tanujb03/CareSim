"""Cement floor tile and calendar face, drawn as pictures for the room."""
import cairocffi as c, math, os
D=os.path.dirname(os.path.abspath(__file__))
def rgb(h): return tuple(int(h[i:i+2],16)/255 for i in(0,2,4))
n=512; S=c.ImageSurface(c.FORMAT_RGB24,n*2,n*2); g=c.Context(S); g.scale(n,n)
cream,red,teal,must=map(rgb,('DCCFB4','9A4A34','2B605B','C9923A'))
for x in(0,1):
    for y in(0,1):
        g.save(); g.translate(x,y); g.set_source_rgb(*cream); g.rectangle(0,0,1,1); g.fill()
        g.set_source_rgb(*red)
        for a,b in((0,0),(1,0),(0,1),(1,1)): g.move_to(a,b); g.arc(a,b,.36,0,2*math.pi); g.fill()
        g.set_source_rgb(*cream)
        for a,b in((0,0),(1,0),(0,1),(1,1)): g.arc(a,b,.24,0,2*math.pi); g.fill()
        g.set_source_rgb(*teal)
        for a,b in((0,0),(1,0),(0,1),(1,1)): g.arc(a,b,.13,0,2*math.pi); g.fill()
        g.translate(.5,.5)
        for k in range(4):
            g.save(); g.rotate(k*math.pi/2); g.set_source_rgb(*teal); g.move_to(0,0); g.curve_to(.18,-.10,.16,-.34,0,-.46); g.curve_to(-.16,-.34,-.18,-.10,0,0); g.fill(); g.set_source_rgb(*cream); g.move_to(0,-.12); g.curve_to(.07,-.18,.07,-.30,0,-.37); g.curve_to(-.07,-.30,-.07,-.18,0,-.12); g.fill(); g.restore()
            g.save(); g.rotate(k*math.pi/2+math.pi/4); g.set_source_rgb(*must); g.move_to(0,0); g.curve_to(.07,-.07,.06,-.18,0,-.24); g.curve_to(-.06,-.18,-.07,-.07,0,0); g.fill(); g.restore()
        g.set_source_rgb(*red); g.arc(0,0,.055,0,2*math.pi); g.fill(); g.restore()
S.write_to_png(D+'/tile.png')
W,H=420,600; S=c.ImageSurface(c.FORMAT_RGB24,W,H); g=c.Context(S); g.set_source_rgb(*rgb('F4EFE2')); g.paint(); g.set_source_rgb(*rgb('1C5AA6')); g.rectangle(0,0,W,210); g.fill(); g.set_source_rgb(*rgb('F2C14E')); g.arc(W/2,120,54,0,7); g.fill(); g.set_source_rgb(*rgb('2F7A4F')); g.move_to(0,210); g.curve_to(120,120,260,230,W,140); g.line_to(W,210); g.fill()
g.select_font_face('DejaVu Sans',c.FONT_SLANT_NORMAL,c.FONT_WEIGHT_BOLD); g.set_font_size(30)
for k in range(31):
    col,row=(k+2)%7,(k+2)//7; g.set_source_rgb(*(rgb('B3142B') if col==0 else rgb('22302F'))); t=str(k+1); e=g.text_extents(t); g.move_to(34+col*58-e[2]/2+8,290+row*66); g.show_text(t)
S.write_to_png(D+'/calendar.png')
import random
R=random.Random(11); W,H=900,900; S=c.ImageSurface(c.FORMAT_RGB24,W,H); g=c.Context(S); P=['8E2B34','1F5B77','D9962A','2F6E57','C9587A','E7D9BC','6B3F74','B9502F','24474A','E3B7A0']
n=6; q=W/n; last=None
for i in range(n):
    for j in range(n):
        k=R.choice([p for p in P if p!=last]); last=k; g.set_source_rgb(*rgb(k)); g.rectangle(i*q,j*q,q+1,q+1); g.fill(); t=R.random(); k2=rgb(R.choice(P)); g.set_source_rgba(*k2,.75)
        if t<.35:
            for a in range(5):
                for b in range(5): g.arc(i*q+q*(a+.5)/5,j*q+q*(b+.5)/5,7,0,7); g.fill()
        elif t<.6:
            for a in range(6): g.rectangle(i*q+a*q/6,j*q,q/14,q); g.fill()
g.set_line_width(2.6); g.set_dash([13,9]); g.set_source_rgba(.97,.94,.86,.9)
for k in range(0,W,22): g.move_to(0,k+8); g.line_to(W,k+8); g.stroke()
S.write_to_png(D+'/godhadi.png')
