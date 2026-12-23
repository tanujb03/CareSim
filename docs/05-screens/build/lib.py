import re,json,os
HERE=os.path.dirname(os.path.abspath(__file__))
ICONS=HERE+'/icons/'
USED=set()
def ic(n,label=None):
    USED.add(n); s=open(ICONS+n+'.svg').read(); b=re.sub(r'\s+',' ',re.search(r'<svg[^>]*>(.*)</svg>',s,re.S)[1]).strip(); b=re.sub(r'<(\w+)([^>]*?)\s*/>',r'<\1\2></\1>',b)
    return '<svg class="i" viewBox="0 0 24 24" '+(f'role="img" aria-label="{label}"' if label else 'aria-hidden="true"')+f'>{b}</svg>'
A=lambda n:'@@'+n+'@@'                                   # picture marker; replaced on export
def clay(n,alt='',st=''): return f'<img src="{A(n)}" alt="{alt}"'+(f' style="{st}"' if st else '')+'>'
S={}; ORDER=[]
def screen(name,title,page,html,w=390,h=844,**spec):
    S[name]=dict(name=name,title=title,page=page,html=html,w=w,h=h,spec=spec); ORDER.append(name)
def btn(t,to=None,k='',st='',dis=False,icon=None):
    c='btn'+(f' btn--{k}' if k else ''); s=f' style="{st}"' if st else ''; t=(ic(icon) if icon else '')+t
    return f'<a class="{c}"{s} href="{to}.dc.html">{t}</a>' if to else f'<button class="{c}"{s}{" disabled=\"\"" if dis else ""}>{t}</button>'
def ibtn(i,label,to=None,cls=''):
    inner=ic(i); c=f'btn btn--paper {cls}'.strip()
    return f'<a class="{c}" href="{to}.dc.html" aria-label="{label}">{inner}</a>' if to else f'<button class="{c}" aria-label="{label}">{inner}</button>'
NAMES={'bloom':'Trust rose','half':'No change','droop':'Trust fell','knot':'Safety concern'}
def garland(seq,open_=None,pale=False,nums=True,start=1):
    n=len(seq); w=50; sag=lambda t:4*t*(1-t)*min(26,3*n); ys=[sag((i+.5)/n) for i in range(n)]; W=n*w+60
    d='M0 2 '+' '.join(f'L{30+w*i+25} {ys[i]+27:.0f}' for i in range(n))+f' L{W} 2'
    li=''.join(f'<li data-kind="{k}" class="{"is-open" if open_==i else "f"}" style="margin-top: {ys[i]:.0f}px"><button aria-label="Turn {i+start}. {NAMES[k]}">{clay("flower-"+k)}</button>'+(f'<span class="n" aria-hidden="true">{i+start}</span>' if nums else '')+'</li>' for i,k in enumerate(seq))
    return f'<ol class="garland{" garland--pale" if pale else ""}" style="width: {W}px"><svg class="thread" aria-hidden="true"><path d="{d}" fill="none" stroke="var(--thread)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"></path></svg>{li}</ol>'
def ph(body,theme='day',cls='wall',tall=False): return f'<div class="ph {cls}{" ph--tall" if tall else ""}" data-theme="{theme}">{body}</div>'
def tabs(on):
    T=[('Visits','door-open','Home'),('Practise','house','Practise'),('Garlands','flower-2','Garlands'),('Me','user-round','Me')]
    return '<nav class="dado tabbar" aria-label="Main">'+''.join(f'<a href="{f}.dc.html"{" aria-current=\"page\"" if t==on else ""}>{ic(i)}{t}</a>' for t,i,f in T)+f'<a class="ledge" href="CopilotPhone.dc.html" aria-label="Open Copilot">{clay("sparrow-rest")}<span>Copilot</span></a></nav>'
def room(mood,cls='room--phone',alt=''):
    alt=alt or {'cold-close':'Mr. Joshi sits on his bed, holding a towel to his chest, looking away.','warm-close':'Mr. Joshi sits on his bed and looks at you. The towel lies folded on his lap.','cold-wide':'Mr. Joshi’s room on a grey morning. He holds a towel to his chest.','warm-wide':'Mr. Joshi’s room in warm sun. The towel lies on his lap.'}[mood]
    return f'<div class="room {cls}">{clay(mood,alt)}</div>'
def says(line,lang='hi',cue='',extra='',st=''): return f'<div class="says"{f" style=\"{st}\"" if st else ""}><div class="paper line line--short"><span class="who">Mr. Joshi</span><p class="spoken" lang="{lang}">{line}</p></div>'+(f'<p class="cue">{cue}</p>' if cue else '')+extra+'</div>'
def mic(to,label="Hold to talk",cls="",st=""): return f'<a class="btn talk{cls}" href="{to}.dc.html" aria-label="{label}"'+(f' style="{st}"' if st else '')+f'>{ic("mic")}</a>'
def talkbar(left,mid=None,right=None,to='PracticeListening'):
    mid=mid or globals()['mic'](to)
    return f'<div class="dado talkbar">{left}{mid}{right or btn("Break",None,"paper")}</div>'
def shell(role,on,main,theme='day',person=''):
    N={'trainer':[('To review','inbox','Queue',12),('Assignments','clipboard-list','Assignments',0),('Scenarios','map','Scenarios',0),('Batches','users','BatchPage',0),('Try a visit','door-open','TrainerPractice',0)],
       'reviewer':[('Waiting for you','inbox','ContentReview',2),('Scenarios','map','Scenarios',0),('Coverage','list-checks','Coverage',0)],
       'centre':[('Overview','house','Centre',0),('People','users','People',0),('Batches','graduation-cap','BatchEdit',0),('Coverage','list-checks','Coverage',0),('Evidence access','key-round','Access',0),('Activity','history','Activity',0),('Settings','settings','CentreSettings',0)],
       'assessor':[('Evidence','file-text','Assessor',3)],'supervisor':[('Shared with me','heart-handshake','Supervisor',0)],'operator':[('Centres','building-2','Operator',0),('Usage','gauge','Usage',0)]}[role]
    who={'trainer':'Kavita Deshmukh<br>Trainer','reviewer':'Neha Joglekar<br>Content reviewer','centre':'Sameer Patil<br>Centre manager','assessor':'Ritu Malhotra<br>External assessor','supervisor':'Anil Shetty<br>Care supervisor','operator':'Platform operator'}[role]
    a=''.join(f'<a href="{f}.dc.html"{" aria-current=\"page\"" if t==on else ""}>{ic(i)}{t}'+(f'<span class="count">{c}</span>' if c else '')+'</a>' for t,i,f,c in N)
    return f'<div class="shell wall-soft work" data-theme="{theme}"><nav class="nav dado dado--side" aria-label="Main"><div class="brand">CareSim</div>{a}<div class="who">{who}</div><a class="cop" href="CopilotBar.dc.html" aria-label="Open Copilot">{clay("sparrow-rest")}<span>Copilot</span></a></nav><main class="main">{main}</main></div>'
def tag(i,t,k=''): return f'<span class="tag {k}">{ic(i)}{t}</span>'
def table(cols,rows,on=None,label=''):
    """cols: (name, width%, 'num' or '')"""
    h=''.join(f'<th scope="col" class="{k}" style="width: {w}%">{n}</th>' for n,w,k in cols)
    b=''.join(f'<tr class="{"is-on" if on==i else "r"}">'+''.join((f'<th scope="row" style="font-weight: 650; color: var(--ink); white-space: normal; border-bottom: 1px solid var(--hairline)">{c}</th>' if j==0 else f'<td class="{cols[j][2]}">{c}</td>') for j,c in enumerate(r))+'</tr>' for i,r in enumerate(rows))
    return f'<div class="scroll"><table class="table" aria-label="{label}"><thead><tr>{h}</tr></thead><tbody>{b}</tbody></table></div>'
def field(id,label,ctrl,help='',wrong=''):
    return f'<div class="field{" is-wrong" if wrong else ""}"><label for="{id}">{label}</label>{ctrl}'+(f'<span class="wrong">{ic("triangle-alert")}{wrong}</span>' if wrong else '')+(f'<span class="help">{help}</span>' if help else '')+'</div>'
def inp(id,v='',ph_='',type_='text',extra=''): return f'<input id="{id}" type="{type_}" value="{v}" placeholder="{ph_}"{extra}>'
def sel(id,*o): return f'<select id="{id}">'+''.join(f'<option>{x}</option>' for x in o)+'</select>'
def choice(kind,name,label,sub='',on=False,sw=False):
    return f'<label class="choice{" switch" if sw else ""}"><input type="{kind}" name="{name}"{" checked=\"\"" if on else ""}><span>{label}'+(f'<small class="meta">{sub}</small>' if sub else '')+'</span></label>'
def tablist(*t,on=0,to=None): return '<div class="tabs" role="tablist">'+''.join((f'<a role="tab" href="{to[i]}.dc.html" aria-selected="{"true" if i==on else "false"}">{x}</a>' if to else f'<button role="tab" aria-selected="{"true" if i==on else "false"}">{x}</button>') for i,x in enumerate(t))+'</div>'
def copilot(asked,steps,foot='Say or type',extra='',st=''):
    I={'done':'check','now':'mouse-pointer-click','later':'circle','stop':'hand'}
    li=''.join(f'<li class="{k}">{ic(I[k])}<span>{t}</span></li>' for k,t in steps)
    return f'<section class="copilot" aria-label="Copilot"{f" style=\"{st}\"" if st else ""}><header>{clay("sparrow-hello")}Copilot<button aria-label="Shrink">{ic("minus")}</button><button aria-label="Close">{ic("x")}</button></header><div class="talkback"><p class="asked">{asked}</p><ol class="steps">{li}</ol>{extra}</div><footer><input aria-label="Message to the Copilot" placeholder="{foot}"><button class="btn talk" aria-label="Hold to talk to the Copilot" style="width: 44px; height: 44px; min-height: 44px; background-color: var(--marigold)">{ic("mic")}</button></footer></section>'
def perch(x,y,pose="press"): return f'<div class="pointer" style="left: {x-43}px; top: {y-74}px">{clay("sparrow-"+pose)}</div>'
