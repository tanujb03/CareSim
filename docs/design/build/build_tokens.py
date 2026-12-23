import os; HERE=os.path.dirname(os.path.abspath(__file__)); os.chdir(HERE)
import json,base64
P='../project/'
D=lambda a,b:{'day':a,'evening':b}
col=[
('wall','#D3E6DA','#17403F','The page itself: a limewashed wall. Everything rests on it. Text on it: ink, ink-soft, dado, marigold-ink, bucket, kumkum.'),
('wall-soft','#EBF3EE','#1D4A48','The same wall in full daylight. Page background of trainer and centre screens, where people read for hours.'),
('slate','#FFFFFF','#235654','Large reading areas on working screens: tables, editors, long forms. Plain, without texture.'),
('dado','#0F4A48','#0A2928','The glossy lower half of the wall. Where people act: the talk bar, bottom navigation, side navigation.'),
('action','#0F4A48','#EDF6F1','Fill of the main clay button on a wall. One on each screen. Text on it: on-action.'),
('on-action','#FFFFFF','#10302F','Text on action.'),
('dado-deep','#0A3533','#061C1B','The shaded edge of dado and of clay buttons.'),
('wall-line','#FFFFFF','#8FB5AC','The painted line where wall meets dado. Always 4px, always there, nowhere else.'),
('paper','#FFFCF3','#ECE2CB','Anything someone said or wrote: a spoken line, a note, a trainer comment. Text on it: on-paper, on-paper-soft.'),
('ink','#10302F','#EDF6F1','Main text on wall, wall-soft and slate.'),
('ink-soft','#3E5C59','#B4CFC8','Secondary text on wall, wall-soft and slate. Never smaller than the small style.'),
('on-paper','#10302F','#10302F','Main text on paper. Paper stays light in the evening, so this never changes.'),
('on-paper-soft','#3E5C59','#3D5552','Secondary text on paper.'),
('on-dado','#EAF5EF','#EAF5EF','Text and icons on dado and on the main button.'),
('on-dado-soft','#A9C9C1','#A9C9C1','Secondary text on dado.'),
('edge','#5F7E78','#7FA59D','Borders of fields and paper buttons on every ground. The only border colour outside paper.'),
('edge-on-paper','#5F7E78','#6A7F76','The same border, on paper.'),
('hairline','#BCD3C8','#2F6361','Row lines in tables. Decorative only: never the only sign of anything.'),
('chalk','#FFFFFF','#EDF6F1','The main button when it sits on dado, with on-paper text.'),
('marigold','#F5A800','#FFBE3D','Progress, and the Copilot. Nothing else. A fill, never text on a wall. Text on it: on-paper.'),
('marigold-ink','#7A4700','#FFD487','Words about progress, on wall, wall-soft, slate.'),
('bucket','#1C5AA6','#9CC7FF','The blue of the plastic bucket: links, selection and the focus ring, on every light or evening ground.'),
('bucket-on-paper','#1C5AA6','#1C5AA6','Links on paper, in both themes.'),
('thread','#B3142B','#E0475D','The cotton thread of a garland. Decorative.'),
('bucket-soft','#D9E7F7','#24506B','Background of a selected row. Text on it: ink.'),
('focus-on-dado','#9CC7FF','#9CC7FF','The focus ring on dado, in both themes.'),
('kumkum','#B3142B','#FFA9B0','Safety, and actions that cannot be undone. Always with an icon and a word. Text on wall, wall-soft, slate and kumkum-soft.'),
('kumkum-fill','#B3142B','#B3142B','Fill of a button that cannot be undone. Text on it: white (on-kumkum).'),
('on-kumkum','#FFFFFF','#FFFFFF','Text on kumkum-fill.'),
('kumkum-soft','#FBE6E4','#4A2B31','Ground behind a safety message. Text on it: kumkum and ink.'),
]
S=lambda n,s,l,w,f=None,ls=None,u='',smp='':{k:v for k,v in dict(name=n,fontSize=s,lineHeight=l,fontWeight=w,family=f,letterSpacing=ls,usage=u,sample=smp).items() if v not in(None,'')}
tok={'name':'CareSim','version':1,
'color':{'themes':[{'id':'day','name':'Day'},{'id':'evening','name':'Evening'}],'tokens':[{'name':a,'value':D(b,c),'usage':d} for a,b,c,d in col]},
'type':{'fonts':[
 {'family':'Anek Latin','file':'fonts/AnekLatin.woff2','weight':'100 800'},
 {'family':'Anek Devanagari','file':'fonts/AnekDevanagari-400.woff2','weight':'400','unicodeRange':'U+0900-097F, U+1CD0-1CF9, U+200C-200D, U+20B9, U+25CC, U+A830-A839, U+A8E0-A8FF'},
 {'family':'Anek Devanagari','file':'fonts/AnekDevanagari-700.woff2','weight':'700','unicodeRange':'U+0900-097F, U+1CD0-1CF9, U+200C-200D, U+20B9, U+25CC, U+A830-A839, U+A8E0-A8FF'},
 {'family':'Tiro','file':'fonts/TiroHindi-Latin.woff2','weight':'400','unicodeRange':'U+0000-00FF, U+0131, U+0152-0153, U+2000-206F, U+20AC, U+2122'},
 {'family':'Tiro','file':'fonts/TiroHindi-Devanagari.woff2','weight':'400','unicodeRange':'U+0900-097F, U+1CD0-1CF9, U+200C-200D, U+20B9, U+25CC, U+A830-A839, U+A8E0-A8FF'},
 {'family':'Tiro Marathi','file':'fonts/TiroMarathi-Devanagari.woff2','weight':'400','unicodeRange':'U+0900-097F, U+1CD0-1CF9, U+200C-200D, U+20B9, U+25CC, U+A830-A839, U+A8E0-A8FF'},
 {'family':'Kalam','file':'fonts/Kalam-Latin.woff2','weight':'400','unicodeRange':'U+0000-00FF, U+2000-206F'},
 {'family':'Kalam','file':'fonts/Kalam-Devanagari.woff2','weight':'400','unicodeRange':'U+0900-097F, U+200C-200D, U+25CC'}],
 'families':{'app':'"Anek Latin", "Anek Devanagari", system-ui, sans-serif','person':'"Tiro", "Noto Serif Devanagari", Georgia, serif','person-mr':'"Tiro", "Tiro Marathi", "Noto Serif Devanagari", Georgia, serif','hint':'"Kalam", "Comic Sans MS", cursive'},
 'groups':[
 {'name':'The app speaking','family':'app','styles':[
  S('sign','clamp','1',800) if 0 else S('sign','56px','56px',800,ls='-1.1px',u='The landing page and the one big line of a trainee screen. One per screen. 40px on phones.',smp='He doesn\u2019t want a bath'),
  S('title','32px','36px',750,ls='-0.4px',u='Name of a screen.',smp='Batch 3, morning'),
  S('heading','22px','28px',700,u='A section inside a screen; dialog titles.',smp='What went well'),
  S('body','17px','26px',430,u='Reading text on trainee screens. At most 68 characters a line.',smp='Sit beside him first. There is no hurry.'),
  S('label','17px','22px',650,u='Buttons, field names, table headings on trainee screens.',smp='Hold to talk'),
  S('work','15px','22px',430,u='Text on trainer and centre screens.',smp='12 waiting, 2 with a safety flag'),
  S('work-label','15px','20px',650,u='Buttons and headings on trainer and centre screens.',smp='Open review'),
  S('small','14px','20px',450,u='The smallest text allowed anywhere. Times, counts, help under a field.',smp='Late by 2 days')]},
 {'name':'A person speaking','family':'person','styles':[
  S('spoken','28px','40px',400,u='The patient\u2019s words, on paper, during practice. 24px on phones.',smp='नहीं, नहीं। मुझे नहीं नहाना।'),
  S('quote','20px','30px',400,u='Words someone said, shown again: in the debrief, a review, a comment.',smp='Hmm. Baitho.')]},
 {'name':'A hand-written hint','family':'hint','styles':[
  S('hint','20px','28px',400,u='First visit only, pointing at one thing. Never for information people need twice.',smp='press here and speak')]}]},
'spacing':{'tokens':[{'name':a,'value':b,'usage':c} for a,b,c in [('space-1','4px','Between an icon and its word; the wall line.'),('space-2','8px','Inside small controls; between related lines.'),('space-3','12px','Field padding; gap between buttons.'),('space-4','16px','Paper padding on phones; screen margin on phones.'),('space-6','24px','Paper padding; between groups.'),('space-8','32px','Between sections on working screens; screen margin on tablets.'),('space-12','48px','Between sections on trainee screens; screen margin on laptops.'),('space-18','72px','Above and below the one big line.'),('target','48px','Smallest height and width of anything pressed on trainee screens.'),('target-work','36px','Smallest height on trainer screens with a mouse. 44px when the pointer is a finger.'),('dado-phone','136px','Height of the talk bar on a phone.'),('dado-side','232px','Width of the dado as side navigation on laptops.')]]},
'radius':{'tokens':[{'name':a,'value':b,'usage':c} for a,b,c in [('radius-wall','0px','Wall, dado, tables, full-width areas. Buildings have corners.'),('radius-paper','2px','Paper. Cut with scissors.'),('radius-field','5px','Fields and paper buttons.'),('radius-clay','18px','Clay buttons. bundle.css makes the four corners slightly unequal.'),('radius-round','999px','The talk button, switches, count badges.')]]},
'shadow':{'tokens':[
 {'name':'shadow-paper','value':D('0 1px 0 rgba(16,48,47,0.18), 3px 8px 14px -6px rgba(16,48,47,0.30)','0 1px 0 rgba(0,0,0,0.4), 3px 8px 16px -6px rgba(0,0,0,0.6)'),'usage':'Paper resting on the wall. Light always comes from the upper left, as from the window in the room.'},
 {'name':'shadow-clay','value':D('inset 0 2px 0 rgba(255,255,255,0.22), inset 0 -4px 0 rgba(0,0,0,0.26), 2px 6px 9px -3px rgba(16,48,47,0.45)','inset 0 2px 0 rgba(255,255,255,0.18), inset 0 -4px 0 rgba(0,0,0,0.34), 2px 6px 9px -3px rgba(0,0,0,0.6)'),'usage':'A clay button at rest: lit edge above, thick edge below.'},
 {'name':'shadow-clay-pressed','value':D('inset 0 3px 5px rgba(0,0,0,0.35)','inset 0 3px 5px rgba(0,0,0,0.5)'),'usage':'The same button under a thumb.'},
 {'name':'shadow-lifted','value':D('0 2px 0 rgba(16,48,47,0.12), 6px 20px 36px -10px rgba(16,48,47,0.45)','0 2px 0 rgba(0,0,0,0.4), 6px 20px 40px -10px rgba(0,0,0,0.75)'),'usage':'Dialogs, menus and the Copilot panel. Only one lifted thing at a time.'}]},
'duration':{'note':'Working screens use only the first three.','tokens':[{'name':a,'value':b,'usage':c} for a,b,c in [('time-press','90ms','A thumb going into clay; colour changes.'),('time-quick','150ms','Menus, rows, tabs.'),('time-open','280ms','Dialogs, panels, a flower opening its line.'),('time-place','600ms','Paper arriving; a flower joining the thread.'),('time-mood','1500ms','Light in the room after a turn.'),('time-frame','83ms','One clay pose: 12 a second.')]]},
'easing':{'tokens':[{'name':a,'value':b,'usage':c} for a,b,c in [('ease-rest','cubic-bezier(0.2, 0.7, 0.2, 1)','Things that arrive and settle.'),('ease-door','cubic-bezier(0.62, 0.05, 0.1, 1)','The door, and changes of screen. Slow to start, like something with weight.'),('ease-leave','cubic-bezier(0.5, 0, 0.9, 0.4)','Things that go away.')]]},
}
json.dump(tok,open(P+'tokens.json','w'),ensure_ascii=False,indent=1)
v=lambda t,th:t['value'] if isinstance(t['value'],str) else t['value'][th]
o=['/* CareSim — generated from tokens.json */']
for i,th in enumerate(('day','evening')):
    o.append((':root, [data-theme="day"]' if i==0 else '[data-theme="evening"]')+' {'); o+= [f"  --{t['name']}: {v(t,th)};" for f in('color','shadow') for t in tok[f]['tokens']]; o.append('}')
o.append(':root {'); o+=[f"  --{t['name']}: {t['value']};" for f in('spacing','radius','duration','easing') for t in tok[f]['tokens']]; o+=[f"  --font-{k}: {x};" for k,x in tok['type']['families'].items()]; o.append('}')
for g in tok['type']['groups']:
    for s in g['styles']: o.append(f".{s['name']} {{ font-family: var(--font-{g['family']}); font-size: {s['fontSize']}; line-height: {s['lineHeight']}; font-weight: {s['fontWeight']};"+(f" letter-spacing: {s['letterSpacing']};" if 'letterSpacing' in s else '')+' }')
for f in tok['type']['fonts']: o.append(f"@font-face {{ font-family: \"{f['family']}\"; src: url(\"{f['file']}\") format(\"woff2\"); font-weight: {f['weight']}; font-style: normal; font-display: swap;"+(f" unicode-range: {f['unicodeRange']};" if 'unicodeRange' in f else '')+' }')
open(P+'tokens.css','w').write('\n'.join(o)+'\n')
# contrast, as WCAG defines it
def L(h):
    h=h.lstrip('#'); c=[int(h[i:i+2],16)/255 for i in(0,2,4)]; c=[x/12.92 if x<=.03928 else ((x+.055)/1.055)**2.4 for x in c]; return .2126*c[0]+.7152*c[1]+.0722*c[2]
def C(a,b):
    a,b=sorted((L(a),L(b)),reverse=True); return (a+.05)/(b+.05)
pairs=[]
g={t['name']:t for t in tok['color']['tokens']}
def chk(a,bs,m):
    for th in('day','evening'):
        for b in bs: r=C(g[a]['value'][th],g[b]['value'][th]); pairs.append((a,b,th,round(r,2),m,r>=m))
W=['wall','wall-soft','slate']
chk('ink',W+['bucket-soft','kumkum-soft'],7); chk('ink-soft',W+['bucket-soft'],4.5); chk('on-paper',['paper','chalk','marigold'],4.5); chk('on-paper-soft',['paper'],4.5); chk('on-dado',['dado','dado-deep'],7); chk('on-dado-soft',['dado'],4.5); chk('edge',W,3); chk('edge-on-paper',['paper'],3); chk('on-action',['action'],4.5); chk('action',W,3); chk('marigold-ink',W,4.5); chk('bucket',W,4.5); chk('bucket-on-paper',['paper'],4.5); chk('focus-on-dado',['dado'],3); chk('kumkum',W+['kumkum-soft'],4.5); chk('on-kumkum',['kumkum-fill'],4.5); chk('wall-line',['dado'],3); chk('marigold',['dado'],3); chk('dado',['wall','wall-soft','slate'] if 0 else ['chalk'],3)
json.dump(pairs,open('contrast.json','w'))
print(len(pairs),'pairs; failing:',[p for p in pairs if not p[5]])
