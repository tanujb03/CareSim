import sys,os
from export import *
from playwright.sync_api import sync_playwright
from PIL import Image
names=sys.argv[2].split(',') if len(sys.argv)>2 else ORDER; os.makedirs(D+'pictures',exist_ok=True); bad=[]
with sync_playwright() as p:
    b=p.chromium.launch(args=['--allow-file-access-from-files'])
    for n in names:
        s=S[n]; pg=b.new_page(viewport={'width':s['w'],'height':s['h']},device_scale_factor=2 if s['w']<500 else 1); pg.goto(f'file://{D}html/{n}.html'); pg.evaluate('document.fonts.ready'); pg.wait_for_timeout(150)
        o=pg.evaluate('''()=>{const W=innerWidth,out=[];const R=document.body.firstElementChild;const sh=document.documentElement.scrollHeight,sw=document.documentElement.scrollWidth;
        const bar=document.querySelector('.tabbar,.footbar,.talkbar');const inn=document.querySelector('.ph>.in');if(bar&&inn){const a=inn.lastElementChild.getBoundingClientRect().bottom,c=bar.getBoundingClientRect().top;if(a>c-6)out.push('content under bar by '+Math.round(a-c))}
        document.querySelectorAll('.ph *, .main *').forEach(e=>{const r=e.getBoundingClientRect();if(r.width&&r.right>W+1&&!e.closest('.room,.g-sm,.g-lg,.scroll')&&getComputedStyle(e).position!='absolute')out.push('wide '+e.tagName+'.'+(e.className.baseVal??e.className)+' '+Math.round(r.right))});
        const fs=[...document.querySelectorAll('body *')].filter(e=>e.childNodes.length&&[...e.childNodes].some(c=>c.nodeType==3&&c.textContent.trim())&&parseFloat(getComputedStyle(e).fontSize)<14).length;if(fs)out.push('small text '+fs);
        return [sh,sw,out.slice(0,4)]}''')
        if o[0]>s['h']+1 or o[1]>s['w']+1 or o[2]: bad.append((n,(s['w'],s['h']),o))
        pg.screenshot(path=D+f'pictures/{n}.jpg',type='jpeg',quality=90); pg.close()
    b.close()
for x in bad: print(x)
ims=[Image.open(D+f'pictures/{n}.jpg').convert('RGB') for n in names]; ims=[i.resize((i.width//2,i.height//2)) if S[n]['w']<500 else i for i,n in zip(ims,names)]
cols=int(sys.argv[1]); 
if len(ims)<=24:
    rows=[ims[i:i+cols] for i in range(0,len(ims),cols)]; W=max(sum(i.width+14 for i in r) for r in rows); H=sum(max(i.height for i in r)+14 for r in rows); B=Image.new('RGB',(W,H),'#777'); y=0
    for r in rows:
        x=0
        for i in r: B.paste(i,(x,y)); x+=i.width+14
        y+=max(i.height for i in r)+14
    B.save('_board.png'); print(B.size)
