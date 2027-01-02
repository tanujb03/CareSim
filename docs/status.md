# Status

Newest first. Kept current at the end of every chapter. Plans use relative days; Day 0 is the day the design was approved.

## Now

**S3-04**, Mr. Joshi in Marathi, on the branch `s3-04-mr`. No model we can use speaks good Marathi, so he says lines that are written in the scenario: 129 answers, 274 lines. Our code keeps those that fit what was said and heard, and a small model may choose one by its number. Without it he says the first that fits. In a blind trial with 24 new made-up moments 21 fitted and no word was wrong; an AI judged them, not a Marathi speaker. On the branch: the form of a scenario, the checker, hiding them, and the choosing. Not built yet: a place in the studio and for the reviewer to read them as a list. No whole visit with the real AI has been played with them. `pnpm seed` adds nothing to a database that has scenario 1 already; the demo centre of the guests gets a new version by itself.

**S4-02**, the Copilot's loop, on the branch `s4-02`. Somebody asks, and the server gives out one step at a time, each checked against the newest list of controls. A critical button is left to the person, and the server refuses it a second time. What was done is said from the log, not from the model. Names and hidden facts are kept back. Nothing in the app opens it yet: the panel is S4-03.

**S3-12**, the full demo. One set of tests goes the whole circle, on a phone and on a laptop: a trainer writes a visit, a reviewer tries and approves it, a batch gets it, a trainee visits him and reads the feedback, the trainer comments and changes a result, and the manager sees who changed what. What it found is mended: a trainee now reads the results that their trainer changed, with the first one beside them; the studio no longer loses the last words when a page has to load again; Activity shows a week when the month is new. `pnpm seed` brings three scenarios, and `pnpm phone` opens the app to a phone in the same Wi-Fi. Six visits with the real AI come on 3 January.

**S3-11**, the landing page, and looking around as a guest. The first page is Mr. Joshi's room: a circle of light opens, he looks up, and a stranger can answer him at once, without an account, in English, Hindi or Marathi. After six lines the page says what happened and why, with a garland. When the server sleeps or no AI is left, the same scene goes on in the browser with the real rules and his prepared lines. "Look around first" shows the day of a trainee, a trainer, a manager or a reviewer in a made-up centre; from the first page to a trainer's review it is three presses. What a guest makes is seen by nobody else and is deleted after two hours. System design 1.27. The scrolling story comes with S6-02, voice with S5-01, the film and the class code later.

**S3-10**, the trainer's review. A trainer's first page is now the list of visits that wait, the unsafe ones first. They open one, read it with its evidence, comment on a turn, change a result with a reason, say what the trainee does well, and mark the visit as reviewed; the next one opens by itself. One visit in ten asks for their own scores before anything of the AI is told. Visits without anything to look at are marked together, once each was opened. The page of a batch shows which goals are often missed, with what a trainer reviewed and what only an AI has read as two numbers, and each number opens its list. A manager sees the numbers and no visit. Trainers and reviewers can try a visit themselves, also the version before it is published, and it counts nowhere. Five real visits were played and reviewed in a browser: 11 presses for all five reviews. API contract 1.26, system design 1.26.

**S3-04**, the AI of a visit. With a key in the settings, one job hears what the trainee did, and only with a quote from their own words. The other answers as the person in the scene, who is never given a secret that is still locked. A reply that gives something away or makes something up is asked for again, and then a prepared line stands in. A real emergency stops a visit at once, and hurtful words at the third turn. No name, ID or centre leaves for a service. Without a key, `pnpm dev` answers with the stand-in. Measured on 31 December with made-up lines: both models hear about equally well, 28 and 29 of 32 unsafe acts. qwen3.8-27b listens, so that the two share the day's free calls. The aim of 95% is not reached. gpt-oss-120b speaks English, Hindi and Hinglish. In Marathi prepared sentences speak. What comes out on a turn is now really told, or a prepared sentence tells it.

**S2-09**, Mr. Joshi's voice: Tanuj chose a ready one by ear on Day 4, Sarvam Bulbul v3, speaker `rahul`. `tools/voice-lines.mjs` makes the lines. Tanuj chose 40 lines one by one; the "hmm" is left out. The files stay outside the repository, because its terms forbid handing them out, so S5 needs a place for them.

## Next

**S1-11**, part B, once the accounts are there: the image, the real deployment and what can only be measured there.

## Done

| Chapter | What works |
|---|---|
| S3-09 | How it went. After a visit and one's own answer, the garland stands there, one flower for each turn. Touched, it shows that moment. Below it: what went well, what was not safe, one thing at a time to work on, and the path not taken, all of it marked as not yet reviewed. A trainee can say that they see it differently; the point stays, with a note. A page of its own lays the two paths side by side, with the numbers of the scenario's own rules. With the rules alone the page is complete enough to read, and more may follow. API contract 1.23, screens 1.16. |
| S2-08 | Review, publish, pause. A content reviewer finds what waits, reads what changed in plain sentences, sees what the checker says, and tries exactly that version on a real visit that counts nowhere. They approve the languages they have read, after four questions, or send it back with a reason that the author reads. Nobody approves what they wrote a part of, or what was changed after they opened it. A trainer publishes, and is told before the press that it can never be changed. A paused scenario is marked for its author, on assignments, at the trainee's door and before the visit; whoever is inside goes on. The Copilot can press none of the three |
| S3-08 | What the visit showed. After a visit the trainee first says how they think it went, and only then is anything of the feedback sent. At most three things to work on, each with the exact line. Rules alone already give what went well, what was unsafe, the goals and the path not taken; an AI may fill what is left, only with a quote, and its better line is shown only if the Listener hears in it what it should. Something unsafe is told on its own and never made up for by good care. A secret that was never told is in no field, only that there was one. The AI finds no points of its own: it judges the goals and writes the better lines, and none in Marathi |
| S3-07 | From sign-in to the end of a visit without a page for developers. Home shows who is expecting somebody, with a door for each visit; Practise shows what is open on one's own. Before a visit stand whom you meet, what you practise, in which language, and always what is recorded and who can read it. A break offers a way to real help: the number 112 stands there at once, also without a network, and the visit stops and uses up no try. Leaving keeps the place; finishing and giving up need a real press. The end says how it ended, and the conversation can be read. One browser test walks the whole way. API contract 1.19, system design 1.22, screens 1.12 |
| S2-06 | The studio, as forms. A trainer makes a scenario from an example or from nothing, writes its people, secrets, words and goals, and everything saves by itself. Two trainers can write in one draft, and are asked only when both changed the same thing. The checker walks the scenario while they write, says in plain sentences what stops it from being published, and leads to the field that mends it. They send it for review, and pause, retire or throw away a version. Coverage shows all 130 criteria of the course with the visits that can show them, and the centre's own goals. API contract 1.17, screens 1.10. The map is S2-07 |
| S3-06 | The page of a visit, on a phone and a laptop, by typing. Mr. Joshi's room, what his body does and his words; a hint; coming down to his level and standing up; a nudge when nobody speaks; a break at any moment, also with help for a real emergency. While he thinks he looks down, and after a while the page tells the truth about the wait. Whatever fails, what somebody typed is said once and never lost, also over a refresh or a day. The page works by keyboard alone and without 3D. A closed tab no longer undoes a turn. API contract 1.16, system design 1.21, screens 1.11. Leaving, the end of a visit and feedback are the next chapters; a voice comes with S5 |
| S3-03 | One active device. With the PIN again, a trainee brings a visit to another phone, and the first one forgets every word of it at once. Any other device sees only that the visit is open somewhere else, and since when. A copied tab cannot act, and goes on by itself when the first is closed. A closed tab in the same browser is no signal; a real move in a set visit is one, with the reason. `/visit/...` shows this screen; what is said there stands in plain text until S3-06. `/dev/visit` tries a visit, in development only, and `pnpm --filter @caresim/tests run visit` plays it on two phones |
| S3-02 | Saving a turn, whatever happens. By calling the API, a trainee starts a visit, speaks, moves, and hears him answer in a stream; pauses, finishes, gives up; shares or deletes free practice. Each turn is saved once, whatever fails on the way. A stand-in takes the place of the AI until S3-04. No screens yet |
| S4-01 | The sparrow can use the page: it finds controls by the control list alone, flies there, presses, types, chooses and picks days, and waits until the page is at rest. Any mouse move, key or touch stops it at once, and it never types over a person's words. It lands at critical buttons, looks down and asks the person to press. What an AI service will be shown of a page holds no names, IDs or addresses. Nothing in the app starts it yet: the panel is S4-03 |
| S3-01 | A trainer sets a published scenario for a batch or for some people in it: guided or independent, until a day, in the languages that are ready. They see where everybody is, without a word of any visit, and give everybody or one person more time or more tries. Trainees are told once, and read what will be recorded before they start. Everything stays with the version that was set. Activity says what happened to set visits and scenarios. API contract 1.12, screens 1.7. S5-05 adds the class code, and S3-10 the way to each review |
| S2-05 | By calling the API, a scenario goes through its whole life: a draft is saved with what can be seen at once, checked in full, sent to a reviewer, given back or approved, published, paused, started again and retired. Nobody approves what they wrote a part of. What was published never changes (INV-04). Two versions are compared in sentences, and coverage says which criteria of the course have a scenario. A manager reads all of it without the hidden facts. API contract 1.11. No screens yet; S2-06 builds them |
| S3-05 | Mr. Joshi's room follows his trust in five steps: light, colour, camera, posture, gaze and quiet sound, with 14 poses and 10 gestures. He folds the towel, lays it aside, and takes it back when trust falls. Three quality levels, chosen by the device and lowered by themselves; still pictures for every step and cue of scenario 1 always lie ready under the moving room. You can come down to his level. A home without a room is a plain wall with the cue's words. `/dev/room` shows it all, in development only. S3-06 puts it on a visit |
| S2-04 | Three complete scenarios in English, Hindi and Marathi: the bath, the extra tablet, found on the floor. The checker finds nothing in them. A rule can ask which hidden fact was named, and the checker has four more codes, CHK-20 to CHK-23. None is clinically reviewed, and their words always come with the label. No screens yet |
| S2-03 | The engine finds the path not taken: at most two moments where another event would have been better, with the numbers that show it. It also sends 2,000 made-up trainees through a scenario in under a tenth of a second once warm, and says where they end and where they get stuck. A hidden fact can be named only while it is locked. No screens yet |
| S1-13 | In People, a manager corrects a name and moves a trainee to another batch. Archiving a batch needs a person's own press. Activity shows only what people changed. `pnpm operator` also helps the only manager of a centre who forgot the password. API contract and system design 1.8, screens 1.2. The rules engine and the scenario checker are joined to `main` |
| S2-02 | The scenario checker: it walks every situation a scenario can reach and names 19 kinds of holes, with the shortest way to each. The largest scenario takes under a second in the browser, while the page still scrolls. A second, slow and simple checker agrees with it, and so does one that the lead wrote. No screens yet; `/dev/checker` in development, and `pnpm --filter @caresim/tests run checker` tests it in a browser |
| S2-01 | The rules engine: the same words always have the same effect, and it can say why. It plays a turn by the eight steps of the design, finds quotes in every script, knows the shared events and their better ones, and replays a saved visit. No screens yet |
| S1-11, part A | Everything for the first deployment that needs no account: the API's image, the two workflows, `render.yaml` and the script for Render. A deployment starts by hand only, and a test fails if a paid plan is named. `pnpm operator` makes the platform's operator, and helps somebody whom no centre can. Archiving a batch asks first. Nothing is deployed yet |
| S1-10 | A centre manager signs in and lands on People. They paste a class, print the cards, make batches, change what people do, remove somebody and hand over their batches, change the settings, and read who changed what. Two managers who change the same thing see both and choose. A trainer gives a trainee a new code. No critical act is ever sent twice by itself |
| S1-09 | On a phone or a laptop, somebody goes from a printed code to their first page, signs in, changes their settings, PIN or password and centre, sees and ends their other devices, and reads messages. Every control is in one list with its risk, and a critical action needs a real press on the button of that very item. Loading, error and no internet on every page. Only English can be chosen until the others are ready. API contract 1.7. `pnpm test:e2e` runs the browser tests |
| S1-07 | By calling the API, everyone reads the official course: 130 criteria, word for word, each with its page in the PDF, and all compared with it by the lead. Trainers and managers write goals, always marked as the centre's own. Each of the five consents is given and taken back by itself, and counts from the next call. People read their messages, though no chapter sends one yet. A manager sees who changed what, but not who gave or took back a consent. API contract 1.6. No screens yet |
| S1-06 | By calling the API, a manager invites up to 60 people at once, changes roles, hands work over, gives new sign-in codes, and looks after batches and settings. A code from one centre never opens another. Searching Joshi finds जोशी. `pnpm seed` adds two demo centres. API contract 1.5. No screens yet |
| S1-12 | Mr. Joshi and his room in 3D at `/dev/room`, in development only, with a still version when 3D is missing or lost. On a Motorola G77 Power: 89 frames a second over 3 minutes. `pnpm --filter @caresim/web run room` tests it in a browser, `… run phone` serves it to a phone. System design 1.7, design system 1.4 |
| S1-05 | People sign in with an ID and PIN or an email and password, use a first code once, change their PIN, switch centre and sign out other devices. Guessing is locked without locking people out. The web app passes `/api` on; the API refuses whatever skips it. Critical actions need a one-time code. API contract 1.3. No screens yet |
| S1-08 | The 23 components and the page pieces in React, in day and evening, with English words and the keys for Hindi, Hinglish and Marathi. `/dev/components` shows them all, in development only. Stored pictures, width checks and axe: `pnpm --filter @caresim/web run pictures` |
| S1-04 | The API server is built from the route list, with settings, safe logs, one error format and rate limits. No query can be written without the caller's centre. Database scripts, jobs, the audit log, and an isolation test that attacks each route once it is built |
| S1-03 | One checked list in `packages/contracts`: 128 routes, 31 shapes, errors, permissions and limits, API contract 1.1 and design 1.4. `pnpm dev` shows it at `/api/docs`. `pnpm check` also runs on GitHub. S1-02 was cut to that one file |
| S1-01 | `pnpm dev` starts the database, API and web app. `pnpm check` runs nine checks. Eleven packages, with a check on who imports whom |
| S0 | Product spec, system design 1.3, API contract 1.0 (128 routes), design system 1.2, 90 screens 1.0, `CLAUDE.md`, checks on who commits and what is pushed |

## Measured

The targets of the product spec (section 6) and the limits of the design (section 20), on 31 December (S3-12). Everything ran on one cloud machine with 4 cores and no graphics card, server, database and browser together, and with a stand-in for the AI. So it says what our own code needs, not what a person far away feels.

| Measure | Target | Measured | How |
|---|---|---|---|
| Attempts to reach another centre that are blocked | 100% | 100%: 51 routes that take an ID in their address and 17 that take one inside, for every role | `isolation.test.ts`. 19 and 5 more routes are not built yet |
| Turns lost or doubled | 0 | 0 in 180 visits with double sending, moves between devices and claims that ran out | `turn.attack.test.ts`, 60 visits with each of 3 seeds |
| API without AI, 95 of 100 requests | 200 ms | 51 ms; the longest 121 ms | 25 trainees and 3 of the staff at once for a minute, 908 requests, from the API's own log |
| A turn without the AI's time, 95 of 100 | none | 48 ms | The same run, 100 turns |
| Rules engine and checker covered by tests | 90% | 99.7% of the lines, 96.6% of the branches | V8 coverage of `packages/engine`, 421 tests |
| Accessibility score of the main pages | 95 | 100 on each of 16 pages, all four roles | Lighthouse 13.9.1. It finds only what a program can find |
| First JavaScript, trainee pages | 180 KB | 178.8 KB at most | `pnpm sizes`, and what a browser loaded on `/visits` |
| 3D code | 500 KB | 281 KB | What a browser loaded on the first page, compressed as the hosting service does |
| 3D room | 1.5 MB | 0.84 MB | The same |
| Sound for one room | 600 KB | 571 KB | The six files |
| Fonts | English 80 KB, Hindi or Marathi 290 KB | 70 KB, 281 KB and 280 KB | The files, also held by `design.test.ts` |
| Landing page, main content, phone on 4G | 2.5 s | 1.7 to 2.5 s on slow 4G, 1.4 to 1.7 s on 4G; 12 runs | Lighthouse, a phone and a line that are computed, with the server beside it. Not a real phone |
| Checker, largest scenario | 2 s in the browser, 15 s on the server | 0.4 to 0.6 s in Node | Five runs. Not on the free server |
| Swarm of 2,000 | 3 s | 0.15 s at most | Five runs on the largest scenario |
| Text reply, 95 of 100 | 3 s | **Not measured as a whole.** One call typically takes 1.1 s to listen and 0.6 s to answer | S3-04, real models. The whole turn comes with the visits of 3 January |
| Body cue after sending, typical | 1.2 s | **Not measured.** It needs the real AI | 3 January |
| Speech starts after the trainee stops, typical | 2.5 s | **Not measured.** There is no voice yet | S5 |

**Needs something that is not here.** A real phone: the first page on 4G, how smoothly the room moves, a screen reader. The real server: the times of the API and the checker on the free plan, and waking up. A person: whether the AI's judgement agrees with a careful reader.

## Broken or postponed

| Item | Since | Plan |
|---|---|---|
| When a goal was shown by naming a secret that was never told, an assessor reads another first result than the true one, without a word about it. A trainee reads none | S3-12 | With the assessor's own pages |
| Whoever compares the answers of the API before and after a review could notice that a first result went missing. The page does not show it | S3-12 | Known limit |
| Without an AI the landing page hears only fixed phrases. Kind words that fit none of them get an answer and have no effect; hurtful ones are not heard at all | S3-11 | Known limit |
| When centres are created by the platform (`centres.create`), a real one must never get the code DEMO | S3-11 | The chapter that builds it |
| What was made in the demo by a guest who set work as a trainer cannot be visited by the same guest as a trainee: they go in from Practise | S3-11 | Known limit |
| A set visit that stopped for abuse sends its trainer a message, and one that stopped for an emergency sends none. So a trainer who sees a stopped visit without a message can guess. The two earlier turns with abuse can also be read. Design 18 wants the message | S3-10 | Known limit |
| The queue is sorted in the server's memory, from all visits a trainer may review. Fine for hundreds, not for many thousands | S3-10 | When a centre is that large |
| Somebody who trains a batch and is also a manager can read in the activity log that a trainee disagreed with something, before they have scored that visit. Not with what | S3-10 | Known limit |
| A note at the end of a review is sent before the visit is marked. If the marking is refused because somebody changed something, and the trainer then writes the note anew, the trainee gets both | S3-10 | Known limit. The same words stay one note |
| The page "You score first" is closed to the Copilot in its scores and in the words of the goals. Comments and going to a turn are open there | S3-10 | S4-03 |
| On a phone, a goal or a person on the page of a batch opens below the whole list. The focus goes there and back | S3-10 | Known limit |
| Feedback that was opened cannot be read without internet yet | S3-09 | S6-05 |
| "Go back to that moment", "See it through his eyes", tips on the voice and "What was noted on this visit" are not on the page yet | S3-09 | S5-06, S6-01, S5-05 |
| The pictures of DebriefLaptop and Disagree are older than their words | S3-09 | Made again when the pictures are |
| The studio has no field for `said`, the sentence that tells a secret when no AI can, and no warning if it is missing. The three scenarios have it | S3-04 | With the next work on the studio |
| The Hindi and Marathi of those sentences has not been read by a person yet | S3-04 | Tanuj reads it with the other texts |
| 28 of 32 unsafe acts are heard, 88%. The aim is 95% | S3-04 | More lines and a better request, before anybody relies on it |
| In a Marathi visit no AI speaks: both models that were tried had wrong words and wrong forms, or never stopped. A prepared sentence answers, and the Listener hears as before | S3-04 | When a model speaks Marathi well. It is one line in `ai-minds.ts` |
| The feedback was read with a real model once, on ten visits and with the older prompt: 8 of 10 better lines were good, 14 of 19 goals as the lead would judge them, no secret in any. `debrief/2` is not measured yet. Still to be done: the same ten visits again (`pnpm eval debrief read`), 20 answers plain and padded (`padding`, 10% or fewer may change), ten visits judged three times (`again`). Groq's free day is limited by tokens, so it takes some days | S3-08 | From 2 January on |
| The AI tests may ask a second free service, Cloudflare (`pnpm eval <job> cloudflare:<model>`), 9,000 neurons a day. What people say never goes there, nor to Gemini: the code refuses it, also when a setting names them | S3-04 | When its terms have been read for real use |
| The feedback's words are in English only. In Hindi, Hinglish and Marathi the trainee reads the author's sentences in their language, and ours in English | S3-08 | When Tanuj has read the English ones |
| A trainee cannot get the class code from anybody in the app: no page of a trainer shows it. The field for it is there | S3-07 | S5-05 |
| A door that opens only after another visit, and a door that comes back with a trainer's note, are not there. Visits have no order, and no route gives either | S3-07 | The lead decides after the full demo |
| "Practice is busy today" is not on Practise. The visit itself says it | S3-07 | It stays, unless a route tells it beforehand |
| Visits and Practise have no sparrow that rests above the bar, and no Copilot button | S3-07 | S4-03, with the panel |
| Changes that touch rules, numbers or goals still read stiffly in "what changed", such as "What shows it of the goal …" | S2-08 | When a reviewer has used it, or with S5-03 |
| "This scenario is paused. No new visits for now." does not say what to do next | S3-07 | It stays: there is nothing to do but wait |
| What was said on a stopped visit can be read on no page, and so "These words were not kept." stands nowhere yet | S3-07 | With the pages that show a past visit |
| A visit that was given up says "The visit ends here." when it is opened again, because it may also have ended by itself after a week | S3-07 | It stays |
| A goal of the centre that names what a patient hides is left out before the visit. The checker does not tell its author | S3-07 | With the next work on the checker |
| The pages around a visit were not tried on a real phone | S3-07 | S1-11, part B |
| "Draft one with the Copilot", "Try it", "Swarm" and "Suggest one" stand in the pictures of the studio and are not there yet | S2-06 | With the chapters that build what they open |
| Coverage says "HSS/Q6002, version 2.0" and not "Home Health Aide", because the API has no name for a course | S2-06 | With the next change of that part of the contract |
| A goal of the centre can be changed, not put away. The API can do it, the picture has no button for it | S2-06 | If a centre asks for it |
| In the studio the Copilot reads "to", "the" and "not" as `[name 1]`, because the names of a scenario's own moments, such as "Spoke to her mother", are taken for names of people, word by word. Nothing leaves that should not, but it understands less | S2-06 | Before the Copilot works in the studio |
| Fields that cannot be changed look the same as others. A sentence above them says why | S2-06 | With the next look at the forms |
| A centre without a published scenario is offered no example to begin with: the examples are the centre's own live scenarios, and a new centre has none | S2-06 | To decide with the first real centre |
| The checker's findings about stages, endings and rules have no "Fix it" yet, because only the map can mend them. They say what to do | S2-06 | With the map |
| A device that has just lost a visit can still hear one body cue, if the visit moved while he was listening. His answer never reaches it | S3-06 | One look at the database before each cue would close it. The lead decides |
| A tab keeps the key of a visit, and words that are not saved, until it is closed, if a sign-in runs out or somebody signs out in another tab. No page shows them to the next person | S3-06 | S6-05 |
| In the scenario of the bath he begins with trust 4 of 10, so the room starts at the middle of its five steps and not at the wary one of the picture Practice | S3-06 | It stays, or the author begins lower |
| The keyboard of a phone was tried by making the window lower, not on a real phone | S3-06 | S1-11, part B |
| The name of another trainee, if somebody says it on a visit, reaches the AI service. The names of the trainee, the trainers and managers don't | S3-04 | More names would also hide more ordinary words. Look again if a class uses it and it happens |
| A phone without network still shows the conversation after the visit has moved away. It forgets it as soon as it has a network again | S3-03 | It stays: nobody can tell it before |
| Two devices and the page of a visit were tried in Chromium and Firefox. Safari's engine takes no sign-in from an address without https, and no two real phones were at hand | S3-03, S3-06 | S1-11, part B, on the first real address |
| A name that is also a word, such as Grace or More, leaves for the AI service at the start of a sentence and in small letters, unless "I am" or the like stands before it. So does a single word of the centre's name | S3-04 | Hiding every "more" would take ordinary words away from the Listener. Accepted |
| A name in a request to the Copilot that nobody in the centre has, such as somebody to invite, reaches the AI service. Names of the centre's own people are hidden by the server | S4-01, S4-02 | Accepted: to invite, the Copilot opens the page and the person types the names |
| A few names sound too different in their two spellings, such as Gaikwad and गायकवाड. Asked in the other script than the page has, such a name would reach the AI service. The search does not find it either | S4-01 | The server finds them no better than the browser. With Hindi and Marathi, S5-03 |
| Whether a screen reader or voice control stops the sparrow was tested only with made-up events, not with NVDA or TalkBack | S4-01 | S4-03, with the panel |
| A manager, or the Copilot for them, can shorten "Keep visits for" without the press that critical acts need. Nothing removes a visit yet | S4-01 | S6-05: fewer months become a critical act of their own, with the number of visits that go |
| The marigold ring on a critical button has a contrast of 1.8:1 by day. The words "Please press this yourself" carry the meaning, and the sparrow stands there | S4-01 | With the accessibility work before going live, S6-07: perhaps a thin dark edge |
| On a phone at 200% zoom a long question fills the window. "Please press this yourself" then lies on some of its words until the person scrolls, and the sparrow is left out | S4-01 | S4-03: the panel can say it |
| Messages are shown to the Copilot as "(private)", so it cannot tell one from another | S4-01 | The API could send the parts of a message apart |
| The hand stays "working" between two steps, so the loop's own calls (`copilot.step`, `copilot.stop`) would carry `X-Acting` and be refused. Nothing in the app makes them yet | S4-02 | S4-03, in `call.ts`, with the panel |
| gpt-oss-20b is not good enough for the Copilot. With the instructions `copilot/1` it did 4 of 10 made-up requests right; with `copilot/2`, played from beginning to end, 2 of 10, and 8 was the goal. Two had no answer at all. It did nothing that nobody asked for. So `AI_CHAIN_COPILOT` stays empty | S4-02 | gpt-oss-120b, after 3 January. The ten requests and the instructions stay as they are until then |
| One thought of the Copilot takes about 3,000 to 5,000 tokens, and a free model has 8,000 a minute for everybody. So two or three thoughts fill a minute, and a request needs three or four | S4-02 | With the choice of the model |
| After the pages of a scenario or of the course, the Copilot is shown marks in place of ordinary words such as "the", "to" and "and". Nothing leaks, but it reads worse | S4-01, seen in S4-02 | Before the panel, S4-03 |
| The choices of a select reach the Copilot only in the page's text. They stand first there, and every page still fits into one call | S4-01 | A field `options` in the contract, if the real model fails with it |
| The scripted run in AssignmentNew | S4-01 | S3-01, once the page is there |
| The sparrow was tried in Chromium only, not in Firefox, Safari or on a real phone | S4-01 | With the panel, S4-03 |
| No professional has read the three scenarios. Of their Hindi and Marathi, Tanuj alone has read aloud what the people say. `content/README.md` says what each rests on | S2-04 | A native speaker for the rest, before anybody practises with them |
| The model that listens, qwen3.8-27b, is a preview at Groq and may stop at short notice. The log says so when a model is gone (404), and the next one in the settings answers | S3-04 | Looked at again before the first real use |
| The Listener says which guesses are only imagined, and nothing uses it yet. It has not been measured | S3-04 | Use it if it saves more wrong openings than it takes away real guesses, or take the question out |
| A visit that stopped has two possible reasons. A trainer is told of abusive language, so they can work out the other one, though no page and no answer of the API says it | S3-04 | Accepted. What was said is kept nowhere |
| Hurtful words are heard by the Listener alone. There is no fixed list for them | S3-04 | A turn cannot be played without a Listener anyway |
| The Hindi and Marathi words for a visit that stops are drafts, so the app shows English | S3-04 | When Tanuj has read them |
| On the free plan one model listens about four times a minute, for everybody together. More people than that wait up to a minute, and the page tells them that their message is safe | S3-04 | Measured with a real key |
| Words cannot tell a guess from chance or from an "if". Of 210 everyday sentences 13 still name a secret, such as "agar maine goli di" (if I gave the tablet) and "saabun haath se gir gaya" (the soap fell). Of 210 guesses 36 go unnoticed. The lists have been mended on these. On 180 new ones, not seen while mending, 0 of 90 opened something and 31 of 90 guesses went unnoticed. An AI wrote and labelled all of them | S3-04 | `evals/src/sets/`, to be checked by people who speak the languages |
| No route says whether a scenario is clinically reviewed, so the label is always there | S2-04 | A field with the first real review |
| In scenario 3, calling for help late costs nothing | S2-04 | A professional says whether it should |
| What a manager may not read is found by the words that give a fact away, a broad list since S3-04. The same secret in quite other words still reaches them, such as "The floor… it's always wet there" | S2-05 | The author of a scenario adds such words |
| The picture of Quality is older than its words | S2-09 | Made again when the pictures are |
| The picture of PathNotTaken is older than its words | S2-04 | Made again when the pictures are |
| Numbers said in words, such as "nine eight two", are not hidden before a turn is saved. Digits of every script are | S3-02.5 | An accepted limit |
| If the database falls silent while a turn is saved, MongoDB can hold the attempt for 60 to 90 s, 78 measured twice. The same turn sent again hears "We can't save right now" until then, and is saved once | S3-02.2 | It stays |
| The checker's sentences are the design's, and name nothing. The screen shows friendlier ones, but only for three codes | S2-02 | S2-06, words from the lead |
| The checker's time on the free server, on a phone and in other browsers is not measured | S2-02 | S1-11, part B, and with each screen's chapter |
| The API's image has never been built: Docker does not start on the laptop. What goes into it was collected and run without Docker | S1-11 | The first step of part B. Nothing is deployed before it was built and run |
| The deployment and the weekly run have never run on GitHub. The files fit their published schemas, and the script for Render passes against a stand-in | S1-11 | Part B |
| Ten wrong tries a minute, by anybody, keep the owner of a login from using a code or signing in from a new device for that minute | S1-05 | It stays. Devices the owner has used before have their own count |
| Node.js 22 gets no more fixes after April 2027 | S1-11 | S6-07 |
| "Keeping for less time: says how many visits will be removed, and when": the API gives neither. The page says what will be removed, without a number | S1-10 | With the first route that counts visits |
| "Close 2 assignments first" has no links. The pages for assignments are for trainers, and a manager reads this sentence | S1-10 | With the first page of a visit that a manager may open |
| A chapter that writes a new kind of change to the log adds its sentence under `activity.did` in the language packs. A test fails without it | S1-10 | Each chapter |
| Privacy cannot be shown again when its wording changes: nothing saves which version somebody has read | S1-09 | S6-03, with its own contract change |
| Whoever belongs to two centres and corrects their own name in one of them still reads the old one beside their role. The page cannot say why | S1-13 | Follows from the contract |
| Without internet, going to another page can show the browser's own page | S1-09 | S6-05 |
| The consent sentences are in English only | S1-07 | S5-03 |
| Taking back a consent must also end what it allowed: a supervisor's access to strengths, and a start photo that is still kept | S1-07 | S6-03, S5-04 |
| A database that was filled before S1-07 needs `pnpm seed` once more, or reading the course fails | S1-07 | Only local databases have this |
| A supervisor's read must ask for the trainee's consent to `share_strengths`, not the caller's | S1-07 | S6-03 |
| Audit entries older than 24 months are not removed yet | S1-07 | S6-05 |
| Archiving a batch looks at open assignments, and not at visits that somebody is still in after theirs was closed | S1-06 | S3-02 |
| Assessors and care supervisors get a sign-in code like everybody else. Design 17.1 gives them a link | S1-06 | S6-03 |
| A centre can give out 9,999 IDs. After that, inviting trainees fails | S1-06 | Not planned |
| `pnpm dev` usually starts in 7 to 15 s, but sometimes Next.js waits 10 s or more first. Cause not found | S1-01 | Not watched in S1-09: the browser tests use the built app. S1-10 |
| Signing in needs a control for "this is a shared phone" on SignIn and Activate. No screen draws it; the words are written | S1-05 | S1-09 |
| An ID closed to unknown devices gives `SIGN_IN_LOCKED` without a time. The page must not send again by itself | S1-05 | S1-09 |
| The visitor's address is only right behind Vercel, which overwrites `x-forwarded-for`. The rewrite also shows the API's address in a response header | S1-05 | Look at both live in S1-11 |
| Two timing tests compare medians and allow 20 ms. A very busy computer could fail them | S1-05 | Watch them |
| An attempt that became abandoned by time keeps its `openKey` in the database, so a new one is refused until something tidies it | S1-04 | S3-02 |
| The build step of `pnpm check` sometimes takes about 100 s instead of 4 to 9. Next.js alone takes 6 s, Turborepo alone 14 s. Cause not found | S1-08 | Watch it in S1-09 |
| Marathi headlines on two lines nearly touch on phones, at a line height of 42 px | S1-08 | S5-03 |
| No Hindi, Hinglish or Marathi words yet, so only English can be chosen | S1-08 | S5-03 |
| The components have not been tried in Firefox, Safari or with Hindi as the page language | S1-08 | With each screen's chapter |
| The error sentences in `packages/lang` are outside the language packs, in English only | S1-08 | S1-09 |
| `pnpm sizes` measures JavaScript only | S1-01 | 3D, sound and fonts with the chapters that add them |
| The moving room was tried on one phone, a strong one. The fall to still pictures is proven by a browser test that slows the pictures down, not by a weak phone | S1-12 | When somebody has one |
| Mr. Joshi's room has no radio and no pressure cooker, though design 12.1 names them: no free recording was good enough. A Hindi song of the 80s or 90s, heard softly, is what Tanuj would like | S3-05 | When a free one is found |
| Two small blue spots of his pyjama show through the kurta on his lap in `open_hands` | S3-05 | With the next run of Blender |
| After a change to his poses or the light, the still pictures have to be taken again: `node apps/web/stills.mjs` | S3-05 | – |
| The browser test of the room is not part of `pnpm check` | S1-12 | Run it after every change to `packages/scene` |
| Screens not yet seen in Hindi or Marathi, at 200% zoom, or with a screen reader | S0 | With each screen's chapter |
| One continuous house | S0 | Later. Conditions in design section 12.9 |

## Waiting for Tanuj

| Day | What |
|---|---|
| Any | Read the Hindi and Marathi of scenario 1 aloud, about 20 minutes, and mark anything nobody would say. The list is in the report of S2-04 |
| +8 | Free Vercel, Render and Atlas accounts |
