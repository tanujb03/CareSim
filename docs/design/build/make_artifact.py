"""Prepares the Design System artifact for Claude, on any account.
1. Make a Design System artifact called "CareSim".
2. Upload the 21 pictures in ../project/assets/Clay/ and the 2 in ../project/assets/Texture/ to it.
3. Write blobs.json here: {"Clay/book.webp": "<id it was given>", ..., "Texture/paper.png": "<id>"}
4. python3 make_artifact.py   writes artifact/project/
5. Send every file in artifact/ to the artifact, project/design-system.json last.
blobs.json belongs to one artifact only, so it is not kept here."""
import os,json,re,glob,shutil,datetime
HERE=os.path.dirname(os.path.abspath(__file__)); os.chdir(HERE); B=json.load(open('blobs.json')); P='artifact/project/'
shutil.rmtree('artifact',ignore_errors=True); shutil.copytree('../project','artifact/project')
size={k:os.path.getsize('../project/assets/'+k) for k in B}
for f in glob.glob(P+'assets/*/*'):
    if not f.endswith('.md'): os.remove(f)
for f in glob.glob(P+'components/*/preview.html'):
    s=open(f,encoding='utf-8').read(); s=re.sub(r'\.\./\.\./assets/([\w/.-]+)',lambda m:'/_blob/'+B[m[1]],s); open(f,'w',encoding='utf-8').write(s)
G={}
for k,v in sorted(B.items()):
    g,n=k.split('/'); G.setdefault(g,{"name":g,"tile":"m","order":[],"files":{}}); G[g]['order'].append(n); G[g]['files'][n]={"name":n,"blob":v,"size":size[k],"type":"image/"+n.rsplit('.',1)[1]}
now=datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
json.dump({"v":3,"layout":"files","createdOnFiles":{"v":1,"at":now},"title":"CareSim","namespace":"CareSim","libraries":[],"sections":{},"groups":sorted(G),"assetGroups":G,"blobs":{},"docs":{"readme":"project/README.md","sections":[]},"lastChange":{"by":"Tanuj","at":now,"via":"Claude","note":"Made from docs/design"}},open(P+'design-system.json','w'),indent=1)
print(sum(len(f) for _,_,f in os.walk('artifact')),'files')
