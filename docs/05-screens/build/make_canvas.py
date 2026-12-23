"""Builds the Claude Design canvas from the screens. Usage: python3 make_canvas.py <design system link> <its version> ; writes canvas/project/"""
import sys,json,os,shutil,datetime
from export import *
B={k:'/_blob/'+v for k,v in json.load(open('blobs.json')).items()}; R='canvas/project/'; shutil.rmtree('canvas',ignore_errors=True); os.makedirs(R)
pages=[]; [pages.append(S[n]['page']) for n in ORDER if S[n]['page'] not in pages]; pages.sort(); pid=lambda p:'p'+p[0]
boards={}; order=[]
for p in pages:
    x=y=0; rowh=0; lim=7*(1280+80) if p!='2 Trainee' else 10*(390+80)
    N=[n for n in ORDER if S[n]['page']==p]; N.sort(key=lambda n:S[n]['w']>500 if p=='2 Trainee' else 0)
    for n in N:
        s=S[n]
        if x and (x+s['w']>(5440 if p!='2 Trainee' else 4700) or (p=='2 Trainee' and s['w']>500 and S[prev]['w']<500)): x=0; y+=rowh+160; rowh=0
        e={"x":x,"y":y,"w":s['w'],"h":s['h'],"title":s['title'],"page":pid(p),"is_interactive":True}
        if s['w']>500: e['expand']='fill'
        boards[n+'.dc.html']=e; order.append(n+'.dc.html'); x+=s['w']+80; rowh=max(rowh,s['h']); prev=n
        open(R+n+'.dc.html','w').write(dc(s,B))
shutil.copy('../html/screens.css',R); d=R+'ds/caresim/'; src='../../design/project/'
os.makedirs(d+'components'); shutil.copytree(src+'fonts',d+'fonts'); shutil.copy(src+'tokens.css',d); shutil.copy(src+'tokens.json',d); shutil.copy(src+'components/bundle.css',d+'components/')
now=datetime.datetime.now(datetime.UTC).strftime('%Y-%m-%dT%H:%M:%SZ')
json.dump({"v":3,"createdOnFiles":{"v":1,"at":now},"title":"CareSim screens","launch":{"view":"canvas","page":"p1"},"pages":[{"id":pid(p),"name":p[2:]} for p in pages],"boards":boards,"order":order,"notes":{},"designSystems":[{"title":"CareSim","namespace":"caresim","artifact":sys.argv[1],"version":sys.argv[2] if len(sys.argv)>2 else None,"copiedAt":now}]},open(R+'canvas.json','w'),indent=1,ensure_ascii=False)
F=[os.path.join(a,f) for a,_,fs in os.walk('canvas') for f in fs]; F.sort(key=lambda f:(f.endswith('canvas.json'),f))
print(len(F)); print(json.dumps([{"as":f[7:],"path":os.path.abspath(f)} for f in F],separators=(',',':')))
