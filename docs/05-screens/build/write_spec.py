import json,re
from export import *
R={r['id']:r for r in json.load(open('../../03-api-routes.json'))}
pages=sorted({S[n]['page'] for n in ORDER}); o=[]; w=o.append
crit=sum(k=='critical' for n in ORDER for _,k,_ in S[n]['spec']['controls'])
w(f'''# CareSim: Screens

| | |
|---|---|
| Document | 05, Screens |
| Version | **1.19, locked.** Approved by Tanuj. Changes are listed at the end |
| Written | Day 0, by Claude |
| Built from | `../01-product-spec.md`, `../02-system-design.md`, `../03-api-contract.md`, `../04-design-system.md` |
| Authority | For what is on each screen and its words. For behaviour, `02-system-design.md` wins; for looks, `04-design-system.md` |

## How to use this folder

| File | What it is |
|---|---|
| `pictures/<Name>.jpg` | How the screen looks. Phones are at double size |
| `html/<Name>.html` | The same screen as a page. Open one in a browser and press its buttons: they lead to the next screen. Start at `html/Main.html` |
| `html/screens.css` | Layout, and the pieces the design system had not drawn: sheet, menu, date picker, search, camera light, bars, map, ledge |
| `screens.json` | Everything in this document, as data |
| `build/` | The scripts that make all of it, and the canvas in Claude Design |

**For AI agents.** Before building a screen, open its picture, read its part below, then read the routes it names in `03-api-contract.md`. Use the words on the screen exactly. Take structure and class names from its HTML; build with the React components in `packages/ui`. If a state below has no drawing, build it from the design system and the words given here. Everything named, counted or dated on the drawings is made up.

## Rules for every screen

1. Every control below is registered with `useControl`, with the risk shown (design section 14.2).
2. **Critical** means: a person's press, a confirmation code, and a button that names the act. The Copilot points and stops.
3. The Copilot's sparrow perches on the white wall line: bottom right on phones, at the foot of the side band on laptops. It is absent on all practice screens, sign-in, codes, and "you score first".
4. Every screen has a loading, an empty, an error and a no-internet state. Unless a screen says otherwise, they follow `Waking`, `HomeEmpty` and `Errors`.
5. Phones first for trainees, laptops first for everyone else. Both must work on both. Below 760px the side band becomes a top row and side panels move under the main column.
6. "Demonstration content, not clinically reviewed" is shown wherever an unreviewed scenario starts (INV-20).

## All {len(ORDER)} screens
''')
for p in pages:
    N=[n for n in ORDER if S[n]['page']==p]; w(f'### {p[2:]}: {len(N)}\n'); w('| Screen | Name | Address | Who |\n|---|---|---|---|')
    for n in N: w(f"| {S[n]['title']} | [`{n}`](#{n.lower()}) | `{S[n]['spec']['url']}` | {S[n]['spec']['who']} |")
    w('')
w('---\n')
for p in pages:
    w(f'# {p[2:]}\n')
    for n in [n for n in ORDER if S[n]['page']==p]:
        s=S[n]; q=s['spec']; w(f'## {n}\n'); w(f"**{s['title']}.** `{q['url']}`. {q['who']}. [Picture](pictures/{n}.jpg), [page](html/{n}.html), {s['w']} px wide.\n")
        if q['data']: w('**Data:** '+', '.join(f'`{r}`' for r in q['data'])+'\n')
        if q['controls']:
            w('| Control | Risk | Route |\n|---|---|---|')
            for l,k,r in q['controls']: w(f"| {l} | {'**critical**' if k=='critical' else k} | {f'`{r}`' if r else '–'} |")
            w('')
        if q['states']: w('**States**\n'); [w(f'- {x}') for x in q['states']]; w('')
        if q['notes']: w('**Notes**\n'); [w(f'- {x}') for x in q['notes']]; w('')
        if q.get('after'): w(q['after']+'\n')
used=sorted({r for n in ORDER for r in S[n]['spec']['data']+[c[2] for c in S[n]['spec']['controls'] if c[2]]})
w(f'''---

# Checks done on Day 0

| Check | Result |
|---|---|
| Every route in the API contract appears on at least one screen | {len(used)} of {len(R)} |
| Every control on a critical route is marked critical, and no other is | Pass, {crit} controls |
| Every link between screens leads to a screen | Pass |
| Every field has a name for screen readers; no id is used twice on a page | Pass |
| No text under 14 px; nothing wider than its screen; nothing hidden under the bottom bar | Pass, measured in a browser |
| Claude looked at every screen | Faults found and fixed: stretched radio buttons, a map wider than its box, a safety example that broke the scenario's own rules |

**Not checked yet:** real phones, real screen readers, 200% zoom, Hindi and Marathi versions of the interface itself, and any person but Claude and Tanuj.

**Pictures still to be made:** Mrs. Rao, Mrs. Fernandes and Meera with their rooms; a door for each home; the thirteen other poses of Mr. Joshi.
''')
w('''
# Change log

| Version | Day | Change | Reason | Approved by |
|---|---|---|---|---|
| 1.0 | Day 0 | First version | – | Tanuj |
| 1.1 | Day 1 | Privacy: a part “Who helps” says that words go, as text, to AI services of other companies | It was true and not said | Tanuj |
| 1.2 | Day 2 | People: “Correct the name” and “Move to another batch”. A batch, for the manager: Archive is critical. The pictures of both are older | A typing mistake or a wrong batch could not be put right. Nothing brings an archived batch back | The lead, delegated by Tanuj |
| 1.3 | Day 2 | StudioCheck: sentences come from finding codes up to CHK-23. PathNotTaken: the way to the main ending is counted in good steps, not turns | Design 1.9 has four more codes. One turn can hold several good steps, and the engine counts steps | The lead, delegated by Tanuj |
| 1.4 | Day 3 | Quality: one person scores the conversations, and the page says what that does not show. Its picture is older | Nobody but Tanuj can score | Tanuj, with the lead |
| 1.5 | Day 3 | Quality: the question is “Does it agree with one careful reader?” | It still said “people” | The lead |
| 1.6 | Day 4 | PracticeThinking: over 8 seconds he looks down and stays silent. No sound and no line | No spelling of the “hmm” sounded human to Tanuj | Agreed by the lead |
| 1.7 | Day 4 | AssignmentNew and CopilotAssign: under “Independent” stands “No hints. You can also set tries, the camera and a class code”. Their pictures are older | On a phone the settings stand below, not on the right | Agreed by the lead |
| 1.8 | Day 4 | Elsewhere: the words for a second tab, for a tab that was closed, for bringing a visit back, for a password, for a trainer’s try-out, and for the time it started. No reason is chosen at first. The trainer sees a move of any visit they set. Its picture is older | Building it needed words that were missing. A reason that nobody gave would mislead. Design 5.4 records moves in guided visits too | Agreed by the lead |
| 1.9 | Day 4 | What a trainee reads when abuse stops a visit, after the part Emergency. In a transcript, “These words were not kept” stands in place of the words of a real emergency, for the trainee alone | The sentence for an emergency would be wrong there. A gap without a word looks like a mistake | Agreed by the lead |
| 1.10 | Day 8 | Scenarios: the menu asks why for pausing and starting again. Retiring and throwing away say what happens. StudioCheck: the page has a sentence for every code. They stand in the word pack. The words for no scenarios yet, for a small screen, and under what a person is like | Their routes take no reason. A new centre has no example to begin with. What an author writes goes to the AI service as it is | Agreed by the lead |
| 1.11 | Day 8 | Practice: “Sound is off”, and “him”, “her” or “them” by figure. PracticeType: the help for each language, and what stands there when somebody types a real number or email. PracticeThinking: what is said when every AI service fails, and when no call is left today | No document had these words. “Practice is busy today” must be true. “Say it to him” is wrong for Meera | Agreed by the lead |
| 1.12 | Day 8 | Home, Briefing, Practise, PracticeBreak, Emergency, Leave and VisitEnd: the words for each state. Briefing also stands before a visit on one’s own. Leave has “Go back to him”. Left out until something gives it: “Opens after …” and the trainer’s note at a door. The pictures of Home and Leave are older | Building them needed words that were missing. What is recorded must always be read before the start. Whoever pressed the cross by mistake could only leave. Nothing may stand there that is not true | Agreed by the lead |
| 1.13 | Day 8 | VisitEnd: no answer is chosen at first, and the words after the answer, for a visit without a word, and where no try was used | An answer that nobody gave would say something they do not think. The page with the feedback comes later, and until then the page must say what is true | Agreed by the lead |
| 1.14 | Day 8 | Emergency: what a trainee reads when abuse stops a visit names the kind of words: “abusive language” | “They would hurt somebody” did not say what was wrong, in none of the three languages. Tanuj chose the words | Agreed by the lead |
| 1.15 | Day 8 | ContentReview: the four boxes before approving, the words for each state, and the list `/reviews` behind “Waiting for you”. CopilotStops: what is said before publishing, and after. StudioCheck: what the reviewer should look at, and why a version came back or is paused. Home, Briefing, Assignments and AssignmentProgress: a paused scenario. A visit that tries a version leads back to the review. The pictures of ContentReview and CopilotStops are older | Building them needed words that were missing. Nobody should approve what they have not read, or press a button that can only refuse | Agreed by the lead |
| 1.16 | Day 8 | Debrief, DebriefLaptop, Disagree and PathNotTaken: the words for each state. On a laptop too, what went well and what was not safe stand above the point. The page shows no goals. “Saved for reading without internet” comes with installing the app. “Kavita reads this first in the review”. The pictures of DebriefLaptop and Disagree are older | Building them needed words that were missing. Design 11.3 gives the order, and names no goals. The app does not know who is a “she”. Feedback on free practice is reviewed by nobody, and must not promise it | Agreed by the lead |
| 1.17 | Day 8 | Debrief: a result that the trainer changed, with the reason and the first result beside it. HomeEmpty: “Practise whenever you like”. The picture of HomeEmpty is older | The trainer is told that the trainee reads it, and nothing showed it. A new trainee has no finished visits, and no garlands yet | Agreed by the lead |
| 1.18 | Day 8 | Debrief: a changed result says “The first result”, or nothing when there is none to tell, and stands below “This was not safe” | The rules judge some goals, not an AI. A result that would tell of something hidden was given as another one, which was not true | Agreed by the lead |
| 1.19 | Day 10 | StudioCheck: sentences come from finding codes up to CHK-24 | Design 1.31 has one more code | Agreed by the lead |
''')
open('../README.md','w').write('\n'.join(o))
json.dump([dict(name=n,title=S[n]['title'],group=S[n]['page'][2:],width=S[n]['w'],height=S[n]['h'],url=S[n]['spec']['url'],who=S[n]['spec']['who'],data=S[n]['spec']['data'],controls=[dict(label=l,risk=k,route=r or None) for l,k,r in S[n]['spec']['controls']],states=S[n]['spec']['states'],notes=S[n]['spec']['notes'],links=sorted(set(re.findall(r'href="(\w+)\.dc\.html"',S[n]['html'])))) for n in ORDER],open('../screens.json','w'),indent=1,ensure_ascii=False)
print(len('\n'.join(o)),len(used),len(R),crit)
