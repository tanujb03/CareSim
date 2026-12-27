import os; HERE=os.path.dirname(os.path.abspath(__file__)); os.chdir(HERE)
import re,os,json
P='../project/'; I='icons/'
def ic(n,label=None):
    s=open(I+n+'.svg').read(); body=re.search(r'<svg[^>]*>(.*)</svg>',s,re.S)[1]; body=re.sub(r'\s+',' ',body).strip()
    return f'<svg class="i" viewBox="0 0 24 24" '+(f'role="img" aria-label="{label}"' if label else 'aria-hidden="true"')+f'>{body}</svg>'
A=lambda n:f'../../assets/Clay/{n}.webp'
ALERT,CHECK,CLOCK,MIC,X,EYE,FLAG=ic('triangle-alert'),ic('check'),ic('clock'),ic('mic'),ic('x'),ic('user-round-check'),ic('flag')
def garland(seq,open_=None,pale=False):
    names={'bloom':'Trust rose','half':'No change','droop':'Trust fell','knot':'Safety concern'}; n=len(seq); w=50
    sag=lambda t: 4*t*(1-t)*min(26,3*n)
    ys=[sag((i+.5)/n) for i in range(n)]; W_=n*w+60; pts=[(0,0)]+[(30+w*i+25,ys[i]+27) for i in range(n)]+[(W_,0)]
    d='M0 2 '+' '.join(f'L{x:.0f} {y:.0f}' for x,y in pts[1:-1])+f' L{W_} 2'
    li=''.join(f'<li data-kind="{k}"{" class=is-open" if open_==i else ""} style="margin-top:{ys[i]:.0f}px"><button aria-label="Turn {i+1}. {names[k]}"{" aria-expanded=true" if open_==i else ""}><img src="{A("flower-"+k)}" alt=""></button><span class="n" aria-hidden="true">{i+1}</span></li>' for i,k in enumerate(seq))
    return f'<ol class="garland{" garland--pale" if pale else ""}"><svg class="thread" aria-hidden="true"><path d="{d}" fill="none" stroke="var(--thread)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/></svg>{li}</ol>'
C={}
def comp(name,group,h,html,readme,style='',ground='wall',width=None):
    C[name]=dict(group=group,h=h,html=html,readme=readme,style=style,ground=ground,width=width)
row='display:flex;flex-wrap:wrap;gap:16px;align-items:center'
comp('Button','Pressing',190,f'''<div style="{row}"><button class="btn">Start practice</button><button class="btn is-pressed">Start practice</button><button class="btn btn--paper">Listen again</button><button class="btn btn--text">See the whole conversation</button><button class="btn" disabled>Send</button></div>
<div style="{row};margin-top:20px"><button class="btn btn--final">{ALERT}Delete this attempt</button><span class="work" style="{row};gap:10px"><button class="btn">Open review</button><button class="btn btn--paper">Return to author</button></span><button class="btn" lang="hi">अभ्यास शुरू करें</button></div>''','''A press of the thumb into clay. The main button on each screen is clay; everything else is quieter.

| Class | Use | How many |
|---|---|---|
| `btn` | The one thing this screen is for | One a screen |
| `btn btn--chalk` | The same, when it sits on `dado` | One |
| `btn btn--paper` | Other real choices | Up to three |
| `btn btn--text` | Going somewhere, or a small undo | Any |
| `btn btn--final` | Cannot be undone. Icon and exact words | One, in a dialog |

- Words say what happens: "Start practice", not "Submit". The same words appear in the message afterwards.
- Pressing moves it down 3px and flattens the shadow. No bounce.
- Inside `.work` it is smaller and fits 15px text.
- Disabled buttons lose their clay and keep readable text. Say nearby why.
- `is-guided` is a marigold ring, used only when the Copilot asks a person to press.
- Do not put two clay buttons side by side.''')
comp('Talk','Pressing',330,f'''<div class="dado" style="padding:20px 24px 22px;display:flex;align-items:center;gap:28px;justify-content:center"><button class="btn btn--paper" style="color:var(--on-dado);--edge:var(--on-dado-soft)">Type</button><button class="btn talk" aria-label="Hold to talk">{MIC}</button><button class="btn btn--paper" style="color:var(--on-dado);--edge:var(--on-dado-soft)">Take a break</button></div>
<div class="dado" style="padding:20px 24px 22px;display:flex;align-items:center;gap:28px;justify-content:center;margin-top:16px"><div class="talk-wave" aria-hidden="true">{"".join(f'<i style="height:{h}px"></i>' for h in(8,14,26,38,22,34,16,28,12,8))}</div><button class="btn talk is-listening" aria-label="Listening. Let go to finish">{MIC}</button><span class="label" style="width:150px">Let go to finish</span></div>''','''The talk bar. It is always the lower part of the wall, so a thumb reaches it.

- The talk button is chalk at rest and marigold while listening. The words beside it change too, so colour is never the only sign.
- Hold to talk, or press once to keep listening. Space and Enter do the same. While held it says "Let go to finish"; after a quick press, "Press again to finish", small, under the wave.
- The wave shows real loudness, drawn 12 times a second. With reduced motion it is one steady bar.
- "Type" and "Take a break" never move. A trainee in distress must find the break button without looking. It stays while listening goes on after a quick press; pressing it stops listening and sends nothing. On a phone it shows "Break", and is still spoken as "Take a break".''')
comp('Field','Entering',330,f'''<div style="display:grid;grid-template-columns:1fr 1fr;gap:24px 40px"><div class="field"><label for="a">Your ID</label><input id="a" value="PUNE-0142"><span class="help">On the card from your centre</span></div>
<div class="field is-wrong"><label for="b">Due date</label><input id="b" value="12 December" aria-invalid="true" aria-describedby="bw"><span class="wrong" id="bw">{ALERT}That day has passed. Choose today or later.</span></div>
<div class="field"><label for="p1">PIN</label><div class="pin"><input id="p1" value="•"><input aria-label="Digit 2" value="•"><input aria-label="Digit 3" value="•"><input aria-label="Digit 4"><input aria-label="Digit 5"><input aria-label="Digit 6"></div></div>
<div class="field"><label for="s">Language</label><select id="s"><option>मराठी</option></select></div></div>''','''Name above, help below, one column on phones.

- The name is always visible. Never use placeholder text as the name.
- An error says what is wrong and what to do, with an icon, under its own field. It appears after leaving the field, not while typing.
- The PIN is six boxes but behaves as one field: pasting works, and a screen reader hears "PIN, 6 digits".
- On working screens wrap the form in `.work`.''')
comp('Choice','Entering',270,'''<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px 40px"><fieldset class="field" style="border:0;margin:0;padding:0;gap:0"><legend>How will they practise?</legend><label class="choice"><input type="radio" name="m" checked><span>Guided<br><span class="small soft">Hints, any number of tries</span></span></label><label class="choice"><input type="radio" name="m"><span>Independent<br><span class="small soft">No hints, 3 tries</span></span></label></fieldset>
<div><label class="choice"><input type="checkbox" checked><span>Hindi</span></label><label class="choice"><input type="checkbox"><span>Marathi</span></label><label class="choice switch"><input type="checkbox" role="switch" checked><span>Send by itself after I speak</span></label></div></div>''','''Pick one, pick several, or turn on and off.

- The whole row can be pressed, at least 48px high.
- A switch takes effect at once. If the person must also press Save, use a checkbox.
- Up to five choices are shown openly. More than that uses a select.''')
comp('SpokenLine','Speaking',300,'''<div style="padding:22px 10px 6px;display:grid;gap:40px"><div class="paper line line--short"><span class="who">Mr. Joshi</span><p class="spoken" lang="hi">नहीं, नहीं। मुझे नहीं नहाना।</p></div><div class="paper line" style="margin-left:60px;transform:rotate(.7deg)"><span class="who">Mr. Joshi</span><p class="spoken" lang="mr">तिथली फरशी… ओली असते.</p></div></div>''','''What the patient says, on a strip of paper.

- Always real text in HTML, never drawn in 3D. Set `lang` so letters and screen readers are right.
- The strip tilts between 0.5 and 1.2 degrees, alternating. It never tilts more, and never in a list.
- `spoken` is the only style for it. **The serif means a person is speaking.** Headlines, buttons and the app itself never use it.
- It arrives from the patient's side in `time-place`. The body cue comes first, then the words.
- One strip at a time during practice. Older lines are one press away.''')
comp('BodyCue','Speaking',110,'''<div style="display:grid;gap:10px"><p class="cue">He looks up. His hands loosen on the towel.</p><p class="cue">He glances at the bathroom door and goes quiet.</p></div>''','''What the patient's body does, in words. It appears before he speaks.

- Present tense, one or two short sentences, only what a person could see. "He looks up", never "He feels better".
- Announced politely to screen readers.
- Always shown, even when the 3D room shows the same thing.''')
comp('YourWords','Speaking',170,'''<p class="mine">Dadaji, kya main aapke <u>paas baith</u> sakti hoon?</p><div style="display:flex;gap:16px;align-items:center;margin-top:14px"><button class="btn btn--paper">Fix a word</button><span class="small soft">Sending in 1.5 seconds. Touch to hold it.</span></div>''','''What the app heard, before it is sent.

- Plain letters, no paper: it is not said until it is sent.
- Words the app was unsure of have a wavy marigold line. Pressing one offers other hearings.
- One correction is allowed. After that the button disappears.''')
comp('Garland','Progress',160,garland(['half','droop','bloom','half','droop','bloom','bloom','half'],4),'''The conversation as a string of marigolds, one for each turn.

| Flower | Meaning | Data |
|---|---|---|
| Full bloom | Trust rose | `bloom` |
| Half open | No change | `half` |
| Drooping | Trust fell | `droop` |
| Red knot | Safety concern | `knot` |

- Four different **shapes**, not only colours. Each is a button with a spoken name: "Turn 5. Trust fell."
- The thread draws itself once when the debrief opens, about 100ms a flower, and never again.
- Past 12 turns the garland scrolls sideways on a phone; it never shrinks below 44px a flower.
- `garland--pale` is the path not taken. It hangs beside the real one and is always labelled in words.
- Hidden during independent attempts.
- Never use flowers as decoration elsewhere. A flower always means a turn.''')
comp('DebriefPoint','Progress',400,f'''<article class="paper point"><h3 class="heading">You gave an order</h3><dl class="said"><dt>You said</dt><dd class="quote" lang="hi-Latn">Uthiye, nahane chalna hai.</dd><dt>Try</dt><dd class="quote" lang="hi-Latn"><span class="better">Dadaji, kya hum thodi der mein nahane chalein?</span></dd></dl><p>His hands closed on the towel. Asking first lets him decide, and he had just begun to look at you.</p><p class="unreviewed">{EYE}AI feedback, not yet reviewed by your trainer</p><div style="display:flex;gap:20px;flex-wrap:wrap"><button class="btn btn--paper">Try again from here</button><button class="btn btn--text">I disagree</button></div></article>''','''One thing to work on. At most three on a debrief.

Order inside: what happened, your own words, a better line, why it mattered to him, who checked it, what you can do.

- The title says what the person **did**, in four words or fewer. Never what they are.
- The better line has a marigold highlight, like a pen on paper.
- "Not yet reviewed" stays until a trainer has reviewed it. Never hide it.
- "I disagree" is always there.''')
comp('PathNotTaken','Progress',350,f'''<div style="display:grid;gap:8px"><p class="label" style="margin:0">Your conversation</p>{garland(['half','droop','bloom','half','droop'],4)}<p class="label" style="margin:10px 0 0">If you had asked permission</p>{garland(['half','droop','bloom','half','bloom'],None,True)}<p class="body" style="margin:8px 0 0;max-width:560px">Trust fell from 4 to 2. If you had asked permission, it would have risen to 5.</p></div>''','''The same moment, with the better choice.

- Only the turn that changed differs. Everything before it is the same.
- The sentence uses the engine's real numbers.
- If nothing would have been better: "We looked at every turn. There was no better path."''')
comp('Door','Progress',260,f'''<div style="display:grid;grid-template-columns:1fr 1fr;gap:32px"><a class="door" href="#"><span class="swing"><img src="{A("strip-door")}" alt=""></span><span class="what"><h3 class="heading">Mr. Joshi doesn’t want a bath</h3><p class="body">Guided. Due Friday.</p><span class="btn">Go in</span></span></a><div class="door door--shut"><img src="{A("door-shut")}" alt=""><span class="what"><h3 class="heading">The extra tablet</h3><p class="body soft">Opens after you finish Mr. Joshi’s visit.</p></span></div></div>''','''A visit waiting for a trainee. You are a guest in someone's home, so an assignment is a door. The open one is a strip of 8 pictures: it stands ajar, and swings wide when pointed at or pressed.

- An open door with light and a toran: you can go in. A shut door: not yet, and the words say why.
- The title is the situation in plain words, never a code or the name of a skill.
- Pressing it opens the door fully in `time-mood`, with `ease-door`, and the light fills the screen.
- Used only on the trainee's home. Trainers see the same assignments as table rows.''')
comp('Table','Working',300,f'''<div class="work"><table class="table"><thead><tr><th>Trainee</th><th>Visit</th><th>Needs you because</th><th class="num">Waiting</th></tr></thead><tbody><tr class="is-on"><td><b>Asha Pawar</b></td><td>Mr. Joshi doesn’t want a bath</td><td><span class="tag tag--safety">{ALERT}Safety concern</span></td><td class="num">2 days</td></tr><tr><td><b>Imran Shaikh</b></td><td>The extra tablet</td><td><span class="tag">{FLAG}Disagrees with 1 point</span></td><td class="num">1 day</td></tr><tr><td><b>Sunita Rao</b></td><td>Mr. Joshi doesn’t want a bath</td><td><span class="tag tag--soft">{ic("circle-help")}AI was unsure</span></td><td class="num">5 h</td></tr><tr><td><b>Kiran Jadhav</b></td><td>A fall in the kitchen</td><td><span class="tag tag--soft">{CLOCK}Oldest</span></td><td class="num">3 h</td></tr></tbody></table></div>''','''Trainer and centre lists. Plain, dense and fast.

- No clay, no texture, no tilt. Colour appears only for safety and for the selected row.
- The third column answers "why is this here?" in words.
- Numbers align right and use equal-width digits.
- Arrow keys move, Enter opens. The first row is selected on arrival.
- On a phone each row becomes two lines: name and reason, then visit and time.''',ground='wall-soft')
comp('Tag','Working',90,f'''<div style="{row};gap:26px"><span class="tag tag--safety">{ALERT}Safety concern</span><span class="tag">{CHECK}Reviewed</span><span class="tag tag--soft">{ic("pencil")}Draft</span><span class="tag">{ic("eye")}In review</span><span class="tag tag--soft">{CLOCK}Late by 2 days</span><span class="tag">{ic("ban")}Suspended</span></div>''','''A state, as an icon and a word. No coloured pill.

- Only `tag--safety` has a colour.
- `tag--soft` is for states that need nothing from the reader.
- One tag for each item. If two apply, show the one that needs action.''',ground='wall-soft')
comp('Navigation','Working',330,f'''<div style="display:flex;gap:28px"><nav class="nav dado dado--side" aria-label="Main" style="height:270px"><a href="#" aria-current="page">{ic("inbox")}To review<span class="count">12</span></a><a href="#">{ic("clipboard-list")}Assignments</a><a href="#">{ic("map")}Scenarios</a><a href="#">{ic("users")}Batches</a></nav><div style="flex:1"><div class="tabs work" role="tablist"><button role="tab" aria-selected="true">Waiting</button><button role="tab" aria-selected="false">Reviewed</button><button role="tab" aria-selected="false">Everything</button></div></div></div>''','''On laptops the dado turns into the left side: 232px, with the wall line on its right edge. On phones it is the lower bar with at most four places.

- The current place is darker and bold. Everything else is soft, so the work stands out.
- A count appears only where something waits for this person.
- Tabs switch views of the same list. They never lead to another place.''',ground='wall-soft')
comp('StageNode','Working',250,f'''<div style="position:relative;height:200px"><svg style="position:absolute;inset:0;width:100%;height:100%" aria-hidden="true"><path d="M214 60 C 270 60 270 60 326 60 M540 60 C 590 60 590 60 640 60 M110 96 C 110 150 200 158 326 158" fill="none" stroke="var(--edge)" stroke-width="2"/></svg><div class="stage" style="position:absolute;left:0;top:22px"><h4>Refusing</h4><p>Towel held to his chest</p></div><div class="stage is-on" style="position:absolute;left:328px;top:22px"><h4>Listening</h4><p>Unlocks: fear of falling</p></div><div class="stage stage--end" style="position:absolute;left:642px;top:22px"><h4>Agreed</h4><p>Main ending</p></div><div class="stage is-wrong" style="position:absolute;left:328px;top:122px"><h4>Angry</h4><p>Nothing leads out of here</p></div></div>''','''One moment in a scenario, on the studio's map.

- The author reads the map left to right. Endings have a thick lower edge.
- Selected is blue. A stage the checker has faulted is dashed red **and** says why.
- Lines take the edge colour. A label sits on the line only when it is selected.
- The swarm draws 2,000 marigold points along these lines. It is the one lively thing in the studio.''',ground='wall-soft',width=880)
comp('Finding','Working',270,f'''<div class="work"><div class="finding">{ALERT}<div><h4>One polite phrase wins the visit</h4><p>Asking permission 8 times takes trust to 10.</p><ol class="path"><li>asks permission</li><li>asks permission</li><li>… 6 more</li></ol></div><button class="btn btn--paper">Watch it happen</button></div><div class="finding finding--warn">{ALERT}<div><h4>This rule never runs</h4><p>“Offers tea” needs trust of 11. Trust stops at 10.</p></div><button class="btn btn--paper">Go to the rule</button></div></div>''','''Something the checker found.

- The title is the problem in plain words. The code, such as CHK-17, appears only in the details.
- Errors come first and block publishing. Warnings use the marigold-ink icon and do not.
- Where possible, show the shortest way to make it happen, and a button that plays it.''',ground='wall-soft')
comp('Copilot','Copilot',350,f'''<div style="display:flex;gap:56px;align-items:flex-end;flex-wrap:wrap"><section class="copilot" aria-label="Copilot"><header><img src="{A("sparrow-hello")}" alt="">Copilot<button aria-label="Shrink">{ic("minus")}</button><button aria-label="Close">{X}</button></header><div class="talkback"><p class="asked">Give Batch 3 the bath visit in Marathi, due Friday</p><ol class="steps"><li>{CHECK}Opened Assignments</li><li>{CHECK}Chose “Mr. Joshi doesn’t want a bath”</li><li class="now">{ic("mouse-pointer-click")}Setting the due date to Friday 25 December</li><li class="later">{ic("circle")}Show you before opening it to trainees</li></ol></div><footer><input aria-label="Say or type" placeholder="Say or type"><button class="btn talk" style="width:44px;height:44px;min-height:44px;color:var(--on-paper);background-color:var(--marigold)" aria-label="Hold to talk">{MIC.replace('class="i"','class="i" style="width:20px;height:20px"')}</button></footer></section><div style="flex:1;min-width:300px;align-self:center"><div class="dado" style="position:relative;height:104px;padding:14px 20px;margin-top:90px"><span class="small soft">At rest, perched on the wall line</span><button class="ledge" aria-label="Open Copilot"><img src="{A("sparrow-rest")}" alt=""><span>Copilot</span></button></div></div></div>''','''The Copilot is **a clay house sparrow with a marigold garland round its neck**. Sparrows live in Indian homes, nest behind the photo frames and come when there is something to do. It perches on the white wall line. Asked for help, the panel opens from that spot.

| Pose | When | File |
|---|---|---|
| Rest | Waiting | `sparrow-rest` |
| Look | Showing where to press, and stopping for a person | `sparrow-look` |
| Press | Clicking and typing: it taps with its beak | `sparrow-press`, or the 7 pictures of `strip-peck` |
| Fly | Moving between controls | `sparrow-fly-1`, `sparrow-fly-2`, or the 6 pictures of `strip-flap` |
| Hello | The panel's picture | `sparrow-hello` |
| Sleep | Switched off, during an independent visit | `sparrow-sleep` |

- The marigold border and garland mean "this is the Copilot". Nothing else on the page may look like this.
- It is a helper, not a pet or a mascot. It never chirps for attention, dances, or comments on the person's work.
- Steps are listed as they finish. The current one is bold.
- It says only what the server confirmed.
- Shrunk, it is a bar with the current step and Stop.
- It moves aside if it would cover the control it needs.''')
comp('CopilotSparrow','Copilot',200,f'''<div style="position:relative;height:150px"><button class="btn is-guided" style="position:absolute;left:70px;top:88px">Publish this scenario</button><div class="pointer" style="left:204px;top:14px"><img src="{A("sparrow-look")}" alt=""></div><p class="body" style="position:absolute;left:330px;top:84px;margin:0;max-width:260px">Everything is ready. Please press this yourself.</p><div class="pointer" style="left:640px;top:26px"><img src="{A("sparrow-fly-1")}" alt=""></div><div class="pointer" style="left:740px;top:44px"><img src="{A("sparrow-press")}" alt=""></div></div>''','''The visible cursor. It is 84px wide. **It lands on top of a control and never covers its words.** Its feet are 51% from the left and 88% from the top of every standing picture; put that point on the control's top edge, near the right end. At the very top of a page, where its head would be cut off, it stands beside the control at its foot. At a critical button it covers no word of the question either, and may stand beside the button for that.

- Flies in a slight curve at `ease-rest`, about 600ms in "Show me", wings changing at 12 pictures a second. A short thread of marigold follows and fades.
- Lands, waits 200ms so the eye can catch up, then taps with its beak.
- The control it is using also shows the ordinary focus ring, so the bird is never the only sign.
- At a critical button it stands still and looks down at it. The button gets the marigold ring, and words say who must press.
- The person's own cursor is never hidden or replaced.
- With reduced motion it fades out and appears at the next place.''',width=880)
comp('Notice','Telling',400,f'''<div style="display:grid;gap:14px"><div class="notice notice--safety">{ALERT}<p><strong>This is a practice tool and cannot help.</strong><br>If someone is in danger, call 112.</p><button class="btn btn--final">Call 112</button></div><div class="notice">{ic("wifi-off")}<p><strong>You are offline.</strong><br>Your words are safe on this phone. They will be sent when you are back.</p></div><div class="notice">{ic("smartphone")}<p><strong>You continued on another device.</strong><br>To come back here, enter your PIN again.</p><button class="btn btn--paper">Continue here</button></div><p class="demo-label">Demonstration content, not clinically reviewed</p></div>''','''Something the person must know now, in the place it matters.

- First what happened, then what to do. No apology, no "Oops", no error code in the first line.
- Red is only for safety. Being offline is not a danger.
- The demonstration label is always visible on an unreviewed scenario, at the foot of the wall.''')
comp('Dialog','Telling',290,f'''<div class="dialog" role="dialog" aria-labelledby="dt"><h2 class="heading" id="dt">Publish “Mr. Joshi doesn’t want a bath”?</h2><p>Trainers can assign it from now on. This version can never be changed, only replaced by a new one.</p><div class="acts"><button class="btn">Publish</button><button class="btn btn--paper">Keep as approved</button></div></div>''','''Used only for actions that need a person's click, listed in design section 14.5.

- The title is the question, with the name of the thing.
- The text says what will be different afterwards.
- Buttons repeat the verb. Never "Yes", "OK" or "Cancel".
- Opens from the button that called it. Esc closes it and focus returns there.''')
comp('Toast','Telling',112,'''<div class="toast" role="status">Published. Trainers can assign it now.<button class="btn btn--text">See it</button></div>''','''Confirms something finished. It uses the same verb as the button.

- Lower left on laptops, above the dado on phones. Stays 6 seconds, or while touched or focused.
- Never for errors, and never the only record of anything.''')
comp('Waiting','Telling',140,f'''<div style="display:flex;gap:20px;align-items:center"><div class="diya" aria-hidden="true"><img src="{A("strip-diya")}" alt=""></div><p class="body" style="margin:0" role="status">Mr. Joshi’s house is waking up. About a minute.</p></div>''','''A clay lamp whose flame moves: 8 pictures in one strip, 8 a second, like stop-motion. Nothing ever spins. With reduced motion the flame is still.

- Under 1 second: show nothing. Over 1 second: the lamp, and a sentence saying what is being waited for. Over 10 seconds: also say how long.
- Working screens use the sentence alone.
- With reduced motion the first flame stays still.''')
comp('Empty','Telling',300,f'''<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:28px;align-items:end"><div class="empty"><img src="{A("stool")}" alt=""><h3 class="heading">Nobody to visit yet</h3><p class="body">Your trainer’s next visit will appear here as a door.</p></div><div class="empty"><img src="{A("book")}" alt=""><h3 class="heading">No garlands yet</h3><p class="body">Each visit you finish hangs here.</p></div><div class="empty"><img src="{A("radio")}" alt=""><h3 class="heading">We lost the signal</h3><p class="body">Check your connection, then try again.</p></div></div>''','''A place with nothing in it yet: one clay object from the house, what will appear, and the way to start.

| Object | Page |
|---|---|
| Empty stool | No visits yet |
| Closed book and spectacles | No history, no garlands |
| Radio | Lost connection, page not found |

- One object a page, at 132px. It never moves.
- On working screens there is no object, only the sentence and a button.''')
for n,c in C.items():
    d=P+f'components/{n}/'; os.makedirs(d,exist_ok=True)
    w=f' width={c["width"]}' if c['width'] else ''
    body=f'<body><div class="{"wall" if c["ground"]=="wall" else "wall-soft work" }" style="padding:20px 24px;box-sizing:border-box;min-height:100vh;color:var(--ink)">'  # the ground is inside, because the Design System page clears the body's own
    open(d+'preview.html','w').write(f'<!-- @dsCard group="{c["group"]}" height={c["h"]}{w} -->\n<!doctype html><html lang="en"><head><meta charset="utf-8"><title>{n}</title><style>{c["style"]}</style></head>{body}{c["html"]}</div></body></html>\n')
    open(d+'README.md','w').write(c['readme'].strip()+'\n')
json.dump({n:[c['group'],c['h'],c['ground'],c['width']] for n,c in C.items()},open('comps.json','w'))
print(len(C),'components')
