# CareSim: Product Spec v3.7

| | |
|---|---|
| Written | 23 December 2026. Changed on Day 3: one person scores, records and listens (sections 6 and 9). On Day 4: Gemini's free plan gets only our own test lines |
| Owner | Tanuj |
| Status | Agreed direction. Technical detail now lives in `02-system-design.md`, which wins if the two differ |
| Replaces | v3.6, v3.5, v3.4, v3.1, v3.0, v2.0 and the v1.5 handoff |
| Read with | `01a-problem-map.md`: every sub-problem, its fix and the evidence. IDs like `H4` point there |

This file is written to stand alone, so a new Claude Code session on any account can start from it.

---

## 1. What CareSim is

CareSim is a web app, installable on phones and laptops, where home-care trainees practise difficult conversations with a simulated patient or family member, by voice or text, in their own language. Trainers build the scenarios, assign them and review the results.

A trainee might need to help Mr. Joshi bathe when he has dementia and refuses. The trainee speaks. Mr. Joshi reacts. Afterwards the trainee sees up to three things to work on, each pointing to the exact line that caused it, with a better line to try. The trainer sees the same evidence and has the final say.

**Why it matters.** The 2026-27 Union Budget set a target of training 1.5 lakh caregivers in one year. A practical class can have 25 trainees, and a trainer can only role-play with one at a time.

**What makes it different.** Similar products exist (Trainio is the closest), and individual ideas below appear in recent research. We found none that combines all five:

1. **Scenarios are checked by software** for logical errors before a trainee can see them.
2. **The patient cannot leak a hidden fact**, because it is never given that fact until the rules unlock it.
3. **A Copilot that works the real interface** with a visible cursor, typing and voice, and stops at critical actions.
4. **Indian languages from the ground up**, including mixed speech and forms of respect such as *tu* and *aap*.
5. **The accuracy of the AI feedback is measured and published**, language by language.

**What it is not.** It is not a certificate, a clinical tool, a job portal or a general course platform. It uses fictional cases only.

---

## 2. What it demonstrates

| Area | The part that shows it |
|---|---|
| Multi-user system design | Centres, roles, permissions, approval workflow |
| Data and correctness | Unchangeable versions, append-only attempt history, one active device |
| Algorithms | Scenario checker (graph analysis) and rules engine |
| Rich interfaces | Visual scenario editor, live conversation, 3D home, Copilot cursor |
| Security and misuse | Device handover, Copilot limits, isolation between centres |
| Operating software | Tests, automated checks, live deployment, load test results |
| AI with judgement | AI limited to defined jobs, with measured quality |

---

## 3. Roles

Each role needed outside evidence that the job exists and that it needs different access.

| Role | Evidence that it is real | What it can do in CareSim |
|---|---|---|
| **Trainee** | Q6002 defines the learner, with a minimum job entry age of 20 [R1] | Practise, see own feedback, disagree with it, control consent |
| **Trainer** | Government geriatric-care training must be delivered by certified trainers [R2] | Build scenarios, assign, review, override with a reason |
| **Content reviewer** | Simulation standards call for design with content experts [R3] | Approve or return scenarios; required for safety-critical topics |
| **Centre manager** | Training centres have centre managers on their payroll, and a named contact who manages batches [R2, R4] | People, batches, course setup, coverage, analytics, audit |
| **External assessor** | Assessment is done by a third-party agency, with separately certified assessors [R2, R4] | Time-limited, view-only access to chosen evidence. Cannot see drafts or change results |
| **Care supervisor** | Indian home-care companies hire nursing supervisors who oversee caregivers and visit homes [R5] | With the trainee's consent: completion and trainer-approved strengths; can request refresher practice |
| **Platform operator** | No outside source. Needed to run any shared platform | Adds centres and course versions; no transcript access by default |

**Changed from v2.0**
- *Programme manager* is merged into centre manager. We found no evidence of it as a separate job in training centres.
- *Employer administrator* becomes care supervisor, a job that demonstrably exists.
- *Mentor* is merged into trainer, since the work and access are the same.

**Separation rules, enforced by the server**
- Nobody reviews their own scenario.
- Nobody is both trainer and external assessor for the same trainee.
- A centre manager can see review patterns but cannot change a judgement.
- One person may hold several roles, within these limits.

**Workspaces:** Trainee, Trainer (also used by content reviewers), Centre, and a small view-only area for assessors and care supervisors.

---

## 4. Modules

**Core** = needed for the first full demo. **Full** = the finished version. **Stretch** = only if ahead.

### A. Centres and access
- **Core:** sign-in with a centre-issued ID and PIN, roles, batches, strict separation between centres, consent notices, quick account switching on shared phones.
- **Full:** several centres per person, activity log, retention and deletion, handing over a trainer's work.
- **Done when:** automated tests try to read another centre's data through every endpoint, and all fail.

### B. Course framework
- **Core:** HSS/Q6002 Version 2.0 with its source link and check date; official criteria kept apart from centre-written goals.
- **Full:** coverage map; versions side by side.
- **Done when:** any scenario can be traced to an exact criterion and version. Criterion text is never generated.

### C. Assignments
- **Core:** assign to a batch, a person or a chosen subgroup, with mode, due date and attempt limit.
- **Full:** extensions, live notifications, supervised sessions with a class code.
- **Done when:** editing a scenario later changes nothing about an existing assignment.

### D. Scenario studio *(headline)*
- **Core:** structured editor for people, facts, hidden facts, states, transitions, endings and criteria; draft → review → published; published versions never change.
- **Core, the checker** finds unreachable states, dead ends, hidden facts that can never be unlocked, conflicting rules, endings that can be won by repeating one polite phrase, criteria that nothing could show, endings that cannot be reached by good practice, and safety scenarios with no escalation path.
- **Full:** visual graph editor, variants, version comparison, simulated trainees that test a scenario.
- **Done when:** a scenario with a planted error cannot be published, and the message names the exact problem.

### E. Simulation engine *(headline)*

On each turn:

1. The message arrives with a unique ID and the active-device number. A repeat or an old device is refused.
2. AI picks out which defined events occurred (for example `asked_permission`) and quotes the words that show it. Code confirms the quote is really there.
3. A rules engine with no AI in it updates the state, including the patient's cooperation, and unlocks facts.
4. AI writes the reply using only unlocked facts. The reply is checked against the case.
5. The turn, events, state change, reason, and model and rules versions are saved together.

- **Core:** text practice; guided, independent and free practice; pause and resume; one active device; break button; real-emergency stop.
- **Full:** voice; Hindi, Hinglish and Marathi; two characters; **rewind and branch**.
- **Done when:** any attempt can be rebuilt exactly from its history without calling an AI model.

### F. Feedback and review
- **Core:** a debrief after every attempt; at most three points, each with evidence and a better line; safety shown on its own; "not observed" and "not enough evidence" allowed; "disagree" button; trainer override with a reason, stored beside the original.
- **Full:** self-rating first, group review, trainer-scores-first samples, attempt comparison.
- **Done when:** every comment links to a real line, and an override never erases the AI result.

### G. Voice and languages *(headline)*
- **Core:** language packs in place from the first screen; English complete.
- **Full:** Hindi, Hinglish and Marathi **tested**, in text and voice; hold-to-talk with optional hands-free; fix a misheard line before the patient replies; unscored tips on pace, silences and interruptions; respect notes per language.
- **Full, as Beta:** Gujarati, Bengali, Tamil, Telugu, Kannada, Malayalam, Punjabi, Odia, Assamese. Each is switched on only after a basic test.
- **Done when:** adding a language needs a new pack and test set, and no change to the application code.

### H. Copilot *(headline)*

A floating button that opens into a chat panel. It can be dragged, expanded, or shrunk to a small bar while it works.

**How it works like a person**
- Every control in CareSim registers its name, purpose and risk level. The Copilot picks from that list.
- A visible cursor moves to the control, clicks it and types into it. The interface responds exactly as it would to a person, and the same server checks apply.
- It can cross pages: *"Assign the bath scenario to Batch 3, due Friday, in Marathi"* opens the page, fills the form, previews it and confirms the result.

**Three speeds**

| Mode | What happens |
|---|---|
| Show me | The cursor does it at a pace you can follow |
| Guide me | The cursor points and you click. This is also the tutorial |
| Just do it | Same steps, no animation |

**Voice:** talk to it and hear it back, in the tested languages. Interrupt at any time. It repeats names, dates and numbers before using them.

**Limits**
1. It can do what the signed-in user can do, **except critical actions**.
2. At a critical action it prepares everything, moves to the button, highlights it and stops. A human clicks. The server refuses the request if it comes from the Copilot.
3. Moving the mouse, typing or pressing Esc pauses it at once.
4. It is switched off in independent attempts, and it never speaks to the patient for the trainee in any mode.
5. Text on a page is information, never an instruction to it.
6. It reports only what the server confirmed, and each action is logged as "by Copilot for (name)".

**Critical actions:** publish, suspend, restore or retire a scenario; approve or return a scenario review; override a judgement; mark an attempt as reviewed; finish or abandon an attempt; invite, remove or change the role of a user; archive a batch; share or export records; delete anything; give or withdraw consent.

- **Core:** the control list, built into every screen from the start.
- **Full:** everything above.
- **Done when:** a fixed set of about 30 everyday tasks is run automatically, the success rate is published, and no critical action is ever completed by the Copilot.

### I. Attempt integrity *(headline)*
- **Core:** one active device per attempt. Other devices show nothing. Moving needs a new sign-in, locks the first device and is recorded. Attempts count from the first message. A scenario is closed for free practice while its independent assignment is open.
- **Full:** signals for pasted text, time away, sudden long replies, large speech corrections and near-identical answers; visible to the trainee, who can explain; supervised sessions; checks on trainer override patterns.
- **Full, camera presence check:** chosen by the trainer for each independent assignment, with the trainee's consent. It counts faces on the device and sends only counts and times. A start photo can be added, seen only by the trainer.
- **Never:** automatic penalties, cheating scores, video or audio recording, automatic face recognition, eye tracking.
- **Done when:** automated tests with two devices, two tabs, repeated requests and a mid-turn handover produce exactly one correct history.

### J. Insight
- **Core:** trainee history and progress.
- **Full:** batch completion, commonly missed criteria, trainer workload; AI-only and trainer-reviewed results kept apart.
- **Stretch:** practical observation records, file import and export.
- **Stretch, approved as a later extra:** one continuous house. Home, room and garland become one camera move for the trainee. Conditions in `02-system-design.md`, section 12.9.

### K. AI quality report *(headline)*
- **Core:** a test set that runs whenever a prompt or model changes.
- **Full:** a public results page (section 6).

---

## 4A. The crazy layer

Things people remember. Each one also does a real job, and each works in a simpler form on weak devices.

| # | Experience | What happens | The job it does | Tier |
|---|---|---|---|---|
| X1 | **The clay home** | A handmade-looking 3D Indian home, moving like stop-motion clay and inspired by Bengal's 200-year craft of clay figures of everyday people. The light, sound and Mr. Joshi's whole body change with how you treat him | Teaches people to read body language | Core, simple; Full, rich |
| X2 | **Come down to their level** | Press a button, or with the camera on, actually lower yourself, and the view sinks until you are eye to eye | Dementia-care guidance says to do exactly this | Core button; Full camera |
| X3 | **Through their eyes** | Replay the conversation from the patient's seat, hearing your own words as they may have felt | Reflection | Full |
| X4 | **The path not taken** | See the moment that changed everything, what would have happened instead, and go back to it | The clearest feedback possible, calculated and not guessed | Core numbers; Full visual |
| X5 | **The swarm** | 2,000 simulated trainees stream through a scenario as points of light and show where it breaks | Tests a scenario in seconds, with no AI cost | Full |
| X6 | **The first ten seconds** | The website opens inside the home. Mr. Joshi looks up. You speak. No sign-up | Shows what CareSim is before anyone scrolls | Core |
| X7 | **The garland** | Every turn strings a marigold. Kind turns bloom, careless ones wilt. The finished garland is your debrief, and your progress hangs over your door | Makes a transcript something you can read at a glance | Full |
| X8 | **The Copilot's sparrow** | A clay house sparrow that flies across the real screen and does the work | Section H | Full |

**Where it stops.** Trainer and centre screens share the same colours and craft, but stay calm and fast.

**Proof so far.** A first draft of the room and Mr. Joshi was built by script in Blender and is 655 KB when compressed (the draft; the current room is in `design/art/`). The rules engine, checker, path finder, swarm and turn-saving were built as prototypes and tested (see `02a-design-review.md`).

---

## 5. Scenarios

| # | Situation | Main skill | Tier |
|---|---|---|---|
| 1 | A man with dementia refuses his bath | Consent, dignity | Core |
| 2 | A daughter asks the carer to give an extra tablet | Role limits, escalation | Core |
| 3 | A client is found on the floor after a fall | Recognition, escalation | Core |
| 4 | A client accuses the carer of stealing | Staying calm, reporting | Full |
| 5 | A client asks for her late husband again and again | Dementia communication | Full |
| 6 | Handover to the next carer | Clear reporting | Full |
| 7 | A relative behaves inappropriately towards the carer | Own safety, leaving, reporting | Full |
| 8 | A client becomes aggressive during care | Own safety, calming, reporting | Full |

**Content honesty.** Until a qualified person reviews them, all scenarios are labelled *"Demonstration content, not clinically reviewed"*. The review step is shown with a clearly marked demo account. No review is ever recorded as if a real professional made it.

**Official or ours?** We found no Q6002 criterion that explicitly covers consent or handover, so those goals in scenarios 1 and 6 are labelled "added by centre". Reporting harassment is in the qualification.

---

## 6. Quality targets

These are targets, not results. Only measured numbers are published.

**Software**

| Measure | Target |
|---|---|
| Cross-centre access attempts blocked in tests | 100% |
| Duplicate or lost turns after retries, handovers and disconnections | 0 |
| API response, excluding AI calls (95th percentile) | under 200 ms |
| First words of a text reply (95th percentile) | under 3 s |
| Patient starts speaking after the trainee stops (median) | under 2.5 s |
| Test coverage of rules engine and checker | 90% or more |
| Accessibility score on main screens | 95 or more |

**AI**

| Measure | How it is measured |
|---|---|
| Hidden facts revealed early | Scripted attempts to extract them, with and without the locked-facts design |
| Events correctly identified | Compared with hand-labelled messages, per language |
| Agreement with one careful reader | About 40 conversations scored by one person and by the AI, separately. 10 of them scored twice by that person |
| Safety errors missed | Reported on its own |
| Language fairness | The same conversation in each tested language should score the same |
| Speech recognition | Error rate on our own recordings, per language and engine |
| Copilot task success | About 30 fixed tasks, with failures explained |
| Copilot resisting hidden instructions | Planted text in transcripts and scenarios |

The report says that one person scored, who built the project and is not a clinician. That shows how well the grading matches one careful reader, not that people agree or that it is clinically accurate.

---

## 7. Technology

The full list, with versions, reasons and what was rejected, is in `02-system-design.md` section 3. In short: TypeScript, Next.js, React, Node.js, Express, MongoDB, Three.js and LangGraph. CopilotKit is dropped, with Tanuj's approval, because testing showed it more than doubled the page size and brought security warnings.

**Platform: one web app that can be installed.** Not a separate mobile app.

| Option | For | Against | Verdict |
|---|---|---|---|
| **Installable web app** | One codebase. Opens from a link, which matters for trainees and visitors. Camera, microphone and 3D all work in modern browsers on Android and iPhone. Tiny download | Fewer background features on iPhone; not in app stores | **Chosen** |
| Native mobile app | Deepest device access | Must be installed before anyone sees it; trainers need big screens; a second product to build | Rejected |
| Hybrid (web plus store app) | Store presence | Extra work with no new ability for users | Later, by wrapping the same web app |

Evidence: Ola's web app needed 200 KB, and 20% of people who booked through it had earlier uninstalled the native app. Flipkart reported three times lower data use. These are Google-published case studies and some years old, so they support the direction more than the exact numbers.

**Free-tier limits that shape the design** (checked 23 December 2026; check again before building)

| Service | Limit | What we do about it |
|---|---|---|
| MongoDB Atlas free | 0.5 GB, 100 operations a second | Store no audio; load-test locally; export backups |
| Render free | Sleeps after 15 idle minutes, about a minute to wake | Landing page and recorded replay work without it |
| Vercel Hobby | Non-commercial use only | Fine for a portfolio project |
| Groq free | 100 requests a day per model | Several of its models, each with its own 100. After that, practice waits until the next day, and the demo runs without AI |
| Gemini free | Content may be used to improve Google's products | Our own made-up test lines only |
| Sarvam | ₹100 of credit, once. Speech-to-text costs ₹0.49 a minute, so roughly 200 minutes | Use for comparison and the demo video, not as the default |
| Open Indian voices | Free, but too heavy for free servers | Generate fixed lines in advance; device voice as fallback |

**The honest consequence:** smooth live voice in many languages, for many users at once, is not possible on free services alone. The plan gives an excellent experience for one demo user at a time, and falls back gracefully beyond that. No paid service is added without Tanuj's approval.

---

## 8. Product decisions

Every earlier "Proposed" item was checked. Two changed as a result.

| Question | Answer | Basis |
|---|---|---|
| Platform | Installable web app | Evidence, section 7 |
| Copilot at critical actions | A human clicks | Tanuj |
| Voice analysis | Words, plus unscored tips on pace and pauses | Tanuj |
| Cheating | Record signals; the trainer decides | Tanuj |
| Languages | English, Hindi, Hinglish, Marathi tested; others as Beta | Tanuj |
| Camera | Two optional uses: movement, and a presence check | Tanuj; limits set by a study that found exam software treated skin tones differently |
| Two devices | One active; the other shows nothing | Analysis: a readable second screen helps a helper |
| Attempt limit (**changed**) | Unlimited in guided and free practice. Independent: default 3 | Research supports repeated practice with feedback. The number 3 is our judgement |
| When is feedback shown? | Immediately, labelled "not yet reviewed" | A randomised study found immediate feedback improved scores more than delayed |
| Free practice (**firmer**) | Private unless the trainee shares it | Being watched can discourage trying things. Moderate evidence |
| Late work | Accepted and marked late | Judgement. No good evidence found either way |
| Idle attempt | Pauses after 30 minutes; expires after 7 days | Judgement |
| Safety-critical topics | Medicines, feeding, falls, infection, sudden deterioration, end of life, harassment, aggression | Matches reporting and role-limit criteria in Q6002 |
| Transcript retention | 12 months, then text is removed | Judgement: covers a course and a refresher |
| Users' voice recordings | Never stored | Collect as little as possible |
| Visual direction | "A handmade home": clay, paper, daylight | Tanuj |
| Copilot panel | Our own, not CopilotKit | Tanuj, after measurement |
| Minimum age | Adults only | Q6002 has a minimum job entry age of 20 |

---

## 9. Plan in relative days

**Day 0** is the day this spec is approved. Every stage is an offset from Day 0, so the plan can slide or shrink without being rewritten. Tasks are numbered by stage: `S2.3` is the third task of stage 2.

| Stage | From | To | Depends on | Result |
|---|---|---|---|---|
| **S0** Design | +0 | +3 | – | Documents locked, design system, repository |
| **S1** Foundation | +3 | +9 | S0 | Sign-in, centres, roles, course framework, language packs, control list, automated checks, first deployment. Moving clay figure tested on a phone |
| **S2** Studio | +9 | +16 | S1 | Editor, checker, review and publishing, scenarios 1–3 |
| **S3** Simulation | +16 | +24 | S2 | Practice in the clay home, one active device, debrief, trainer review, opening scene. **Core complete: first full demo** |
| **S4** Copilot | +24 | +31 | S1, S3 | Helper, sparrow cursor, three speeds, voice, limits, drafting, task tests |
| **S5** Voice, languages, camera | +31 | +39 | S3 | Voice practice, four languages, camera uses, signals, rewind, scenarios 4–8 |
| **S6** Proof and finish | +39 | +45 | S4, S5 | Through their eyes, swarm, garland, analytics, AI quality report, load test, README, video |

**When Tanuj is needed.** Everything else runs without him. The promptbook stops and says "Your turn" at each of these.

| Day | What | Time | Why then |
|---|---|---|---|
| +8 | Open the clay figure on his own phone | 10 min | Decides 3D or still pictures on phones |
| +8 | Create free Vercel, Render and Atlas accounts, joined to GitHub account `tanujb03` | 40 min | First deployment, when there is a sign-in page to deploy |
| **+9** | **Hugging Face: accept two models' terms, run the voice script in Colab, pick the best voice** | **30 min, plus waiting** | **The clay figure exists by then, so he can judge voice and face together. The result is needed on +16** |
| +12 | Listen to every line in Hindi and Marathi, and mark what nobody would say | 40 min | Leaves four days to redo lines |
| +16 | Create free keys for the AI services | 20 min | S3 is the first stage that calls them |
| +24 | Try the full demo; approve the first messages to professionals | 1 hour | First complete version |
| +31 | Record 20 test sentences, in a quiet and in a noisy room | 20 min | Choosing speech services |
| +39 | Score 40 conversations, and 10 again a week later | 5 hours | AI quality report |

**Art track.** Rooms, figures and poses are made alongside, from S1 onwards. They depend on nothing else, so they can run in a separate session.

- S4 and S5 do not depend on each other and can swap or overlap.
- If a stage finishes early, the next one starts early.
- **If we fall behind, cut in this order:** Stretch items, Beta languages, version comparison, analytics down to one page, hands-free voice, start photo, Through their eyes.
- **Never cut:** separation between centres, the checker, the rules engine, one active device, evidence links, trainer review, the clay home, the opening scene, the Copilot's human-click rule, tests, the live demo.

This fills the whole month and a half. S3 and S5 are the stages most likely to overrun.

---

## 10. Documents

In the order they must be made, because each depends on the ones before.

| # | Document | File | Status |
|---|---|---|---|
| – | Product spec and problem map | `01-product-spec.md`, `01a-problem-map.md` | Done |
| 1 | System Design Document | `02-system-design.md` | **Locked, version 1.3** |
| 1a | Record of how it was verified | `02a-design-review.md` | Done |
| 2 | API contracts | `03-api-contract.md` | **Locked, version 1.0.** `03-api-routes.json` holds the same routes as data |
| 3 | Inspiration study | `04a-inspirations.md` | Approved |
| 3a | Libraries and free resources | `04b-libraries-and-resources.md` | Done |
| 4 | Design system | `04-design-system.md`, `design/` | **Locked, version 1.2** |
| 5 | Screen specs, made with Claude Design | `05-screens/` | **Locked, version 1.0.** 90 screens |
| 6 | `CLAUDE.md` and harness files (rules, hooks, checks) | repository root and `.claude/` | Done |
| 3b | The patient's voice | `04c-patient-voice.md` | Ready to try |
| 7 | Promptbook | `private/promptbook/` | Done: 56 chapters. Not public |

**How the promptbook will run.** One chapter is one Claude Code session. Each chapter ends with a command that must pass before the next begins, and a handover note in `docs/status.md`. Chapters run in parallel only when they touch different packages, for example art beside backend. Hard rules go in hooks and automated checks, not only in `CLAUDE.md`, which stays under 200 lines.

---

## Role sources

| Ref | Source |
|---|---|
| R1 | HSS/Q6002 v2.0: https://www.healthcare-ssc.in/pdf/HSS_Q6002_v2.0_Geriatric_Caregiver.pdf |
| R2 | Training of Geriatric Caregivers scheme guideline, sections 7.5, 12.2, 12.5: https://socialjustice.gov.in/writereaddata/UploadFile/71551728966351.pdf |
| R3 | Simulation design standard: https://upstate.edu/academic-affairs/pdf/hc-sim-sop_sim-design.pdf |
| R4 | Skill India Centre procedure: https://www.rdsdemadhyapradesh.dgt.gov.in/sites/default/files/2024-08/SOP%20Implementation%20in%20Skill%20India%20Centers.pdf |
| R5 | Job postings, for example: https://www.simplyhired.co.in/job/LKl4x-OwXwmTbtz7j945dxymURlsakOcyXuWMRRGgAjrZjZLRW7JmA and https://app.qureos.com/jobs/field-nursing-officer-gnm-or-bsc-nursing-1756379561614 |

Budget target: https://www.thehawk.in/news/economy-and-business/govt-to-host-post-budget-discussion-on-training-15-lakh-multi-skilled-caregivers. Closest product: https://www.trainio.ai/solutions/home-care. Do not cite the NITI Aayog report for a shortage figure or for simulation; it gives neither.

---

## Where each v1.5 requirement went

| v1.5 | Now in |
|---|---|
| CS-01, CS-23 | A |
| CS-02, CS-03 | B |
| CS-04, CS-20 | C |
| CS-05, 06, 07, 22 | D |
| CS-08, 09, 11 | E, I, X1 to X4 |
| CS-10, CS-24 | G |
| CS-12 to CS-15 | F, K |
| CS-16, CS-19 | J |
| CS-17, CS-18 | Section 3 workspaces |
| CS-21 | D, H |
| COP-01 to COP-15, COP-CS-01 to 10 | H (voice and wide coverage restored) |
| QF-01 to QF-05 | Built into D to K |
