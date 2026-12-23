import sys,re,json,os,shutil
from lib import *
import importlib
for b in ('b1','b2','b3','b4'):
    if os.path.exists(b+'.py'): importlib.import_module(b)
os.chdir(HERE); D=os.path.dirname(HERE)+'/'; os.makedirs(D+'html',exist_ok=True)
PIC={'warm-wide','cold-wide','warm-close','cold-close'}
def local(m): n=m[1]; return f'img/{n}.webp'
def std(s):
    h=re.sub(r'@@([\w-]+)@@',local,s['html']).replace('.dc.html','.html')
    return f'<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>{s["title"]}</title>\n<link rel="stylesheet" href="../../design/project/tokens.css">\n<link rel="stylesheet" href="../../design/project/components/bundle.css">\n<link rel="stylesheet" href="screens.css">\n</head>\n<body>\n{h}\n</body>\n</html>\n'
def dc(s,blob):
    h=re.sub(r'@@([\w-]+)@@',lambda m:blob[m[1]],s['html'])
    return f'<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>{s["title"]}</title>\n<script src="./support.js"></script>\n<link rel="stylesheet" href="ds/caresim/tokens.css">\n<link rel="stylesheet" href="ds/caresim/components/bundle.css">\n<link rel="stylesheet" href="screens.css">\n</head>\n<body>\n<x-dc>\n<helmet>\n<style>\nbody{{margin:0}}\n</style>\n</helmet>\n{h}\n</x-dc>\n<script type="text/x-dc" data-dc-script data-props=\'{{"$preview":{{"width":{s["w"]},"height":{s["h"]}}}}}\'>\nclass Component extends DCLogic {{\nrenderVals() {{ return {{}}; }}\n}}\n</script>\n</body>\n</html>\n'
if __name__=='__main__':
    for n in ORDER: open(D+f'html/{n}.html','w').write(std(S[n]))
    print(len(ORDER))
