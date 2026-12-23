import json,re
from export import *
R={r['id']:r for r in json.load(open('../../03-api-routes.json'))}
used={}; bad=[]
for n in ORDER:
    sp=S[n]['spec']
    for r in sp['data']+[c[2] for c in sp['controls'] if c[2]]:
        if r not in R: bad.append((n,'no such route',r))
        used.setdefault(r,set()).add(n)
    for l,k,r in sp['controls']:
        if r and R[r]['critical'] and k!='critical': bad.append((n,l,'should be critical',r))
        if k=='critical' and (not r or not R[r]['critical']): bad.append((n,l,'marked critical, route is not',r))
    for t in re.findall(r'href="([\w]+)\.dc\.html"',S[n]['html']):
        if t not in S: bad.append((n,'dead link',t))
    ids=re.findall(r' id="([^"]+)"',S[n]['html']); fors=re.findall(r' for="([^"]+)"',S[n]['html'])
    if len(ids)!=len(set(ids)): bad.append((n,'double id',[i for i in ids if ids.count(i)>1]))
    for f in fors:
        if f not in ids: bad.append((n,'label points nowhere',f))
    for m in re.findall(r'<(?:input|select|textarea)[^>]*>',S[n]['html']):
        i=re.search(r' id="([^"]+)"',m)
        if not ('aria-label' in m or (i and i[1] in fors) or 'type="radio"' in m or 'type="checkbox"' in m): bad.append((n,'no name',m[:80]))
    h=S[n]['html']
    for t in ('div','span','p','ul','li','section','aside','article','nav','main','table','tr','td','th','button','a','label','fieldset','svg','ol','h1','h2','h3','form','textarea','select'):
        o,c=len(re.findall(rf'<{t}[\s>]',h)),h.count(f'</{t}>')
        if o!=c: bad.append((n,'tags',t,o,c))
    if len(re.findall('<h1',h))!=1 and n not in('HisEyes','PracticeCheck'): 
        if not n.startswith(('Practice','TryAgain','Story','LandingTalk','CopilotBar')): bad.append((n,'h1 count',len(re.findall('<h1',h))))
    nx=[t for t in re.findall(r'\{\{|\}\}',h)]
    if nx: bad.append((n,'braces'))
print(len(ORDER),'screens'); print('problems:'); [print(' ',b) for b in bad]
print('routes without a screen:',sorted(set(R)-set(used)))
inb=set(re.findall(r'href="(\w+)\.dc\.html"',''.join(S[n]['html'] for n in ORDER))); print('nothing links to:',[n for n in ORDER if n not in inb])
