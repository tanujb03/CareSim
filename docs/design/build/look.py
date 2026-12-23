import os; HERE=os.path.dirname(os.path.abspath(__file__)); os.chdir(HERE)
import json,sys,re
from playwright.sync_api import sync_playwright
P=os.path.abspath('../project')+'/'; comps=json.load(open('comps.json'))
def page_html(n,theme):
    s=open(P+f'components/{n}/preview.html').read(); head=f'<link rel="stylesheet" href="file://{P}tokens.css"><link rel="stylesheet" href="file://{P}components/bundle.css">'
    return s.replace('<html ',f'<html data-theme="{theme}" ').replace('<head>','<head><base href="file://'+P+f'components/{n}/">'+head)
theme=sys.argv[1]; names=sys.argv[2].split(',') if len(sys.argv)>2 and sys.argv[2]!='all' else list(comps); W=int(sys.argv[3]) if len(sys.argv)>3 else 900
with sync_playwright() as p:
    b=p.chromium.launch(args=['--allow-file-access-from-files']); pg=b.new_page(viewport={'width':W,'height':400}); out=[]
    for n in names:
        f=HERE+'/_t.html'; open(f,'w').write(page_html(n,theme)); pg.set_viewport_size({'width':W,'height':comps[n][1] if n in comps else 288}); pg.goto('file://'+f); pg.evaluate('document.fonts.ready'); pg.wait_for_timeout(120)
        o=pg.evaluate('[document.documentElement.scrollHeight,document.documentElement.scrollWidth]'); h=comps.get(n,[0,288])[1]
        if o[0]>h or o[1]>W: print('OVER',n,o,h)
        pg.screenshot(path=f'_s_{n}.png'); out.append(n)
    b.close()
from PIL import Image
ims=[Image.open(f'_s_{n}.png').convert('RGB') for n in out]; 
cols=2 if len(ims)>4 else 1; cw=W; hs=[0]*cols; pos=[]
for im in ims:
    c=hs.index(min(hs)); pos.append((c*(cw+12),hs[c])); hs[c]+=im.height+12
S=Image.new('RGB',(cols*(cw+12),max(hs)),'#888')
for im,q in zip(ims,pos): S.paste(im,q)
S.save('_board.png'); print(S.size)
