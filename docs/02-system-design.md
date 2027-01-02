# CareSim: System Design Document

| | |
|---|---|
| Document | 02, System Design |
| Version | **1.31, locked** |
| Written | 23 December 2026 |
| Status | Locked on Day 0. The source of truth. Changes only as section 0 allows. How it was verified: `02a-design-review.md` |
| Format | Text and tables only, so people and AI tools read it the same way |
| Companions | `01-product-spec.md` (what and for whom), `01a-problem-map.md` (why; IDs such as `H4`) |

## 0. How to use this document

**Order of authority.** If two files disagree: this document, then the API contract, then the product spec, then the problem map, then code comments. Report the disagreement; do not pick silently.

**After locking.** This document changes only when development proves something in it wrong or impossible. The change is made here first, logged in section 0.1, and only then in code.

**Words with fixed meaning.** *Must* is a requirement with a test. *Should* may be skipped with a reason in `docs/decisions.md`. *Later* is not to be built yet.

**For AI agents.** Read sections 1 to 4 always, then the sections for your task. Never invent a value this document does not give. If something needed is missing, "Never invent" in `CLAUDE.md` says when to stop and ask, and when to choose and record it.

### 0.1 Change log

| Version | Day | Section | Change | Reason | Approved by |
|---|---|---|---|---|---|
| 1.0-rc1 | Day 0 − 1 | All | First full version | – | – |
| 1.0-rc2 | Day 0 − 1 | 3, 5, 6, 7, 8, 9, 10, 12, 14, 15, 16, 17, 18, 19, 20, 22, 23, 24 | Corrections listed one by one in `02a-design-review.md` | Found by building and testing, and by repeated reading | Delegated by Tanuj |
| 1.0 | Day 0 | 4, 5, 6, 9, 14, 15, 16, 17, 23, 24 | Gaps found while writing the API contract; the patient's voice; what is public | Listed in `02a-design-review.md`, section 5 | Tanuj approved locking |
| 1.1 | Day 0 | 5.1, 5.3, 6, 9.3, 13, 15.2, 17.1, 22, 24 | Discarding drafts; closed tabs; nudges; start photo; sign-in on shared Wi-Fi; how Mr. Joshi speaks | Found by tracing 12 journeys and testing the API contract; research on older speakers | Claude, delegated by Tanuj |
| 1.2 | Day 0 | 12.1, 14.1 | Baked light for the room; the Copilot is a hand, not a figure with a hand | Found while making the design system. | Tanuj, with the design system |
| 1.3 | Day 0 | 4.4, 12.3, 12.9, 14.1, 14.3 to 14.5 | The Copilot is a clay sparrow, not a hand. Through their eyes may confuse, but never frighten. One continuous house, as a *later* extra. All GitHub activity under Tanuj's account only | Tanuj: the hand looked cut off, and the figure looked like a horror film | Tanuj |
| 1.4 | Day 1 | 11.2, 17.2 | `aiResult` keeps the AI's result beside a trainer's. Everybody may delete their own account and export their own data, which now has its own row | The table was narrower than the API contract, and a trainee had no way to see the original AI result | Tanuj, with the lead |
| 1.5 | Day 1 | 16.2, 19 | New collection `limits`: counts for the hour and day limits. A failed debrief is tried 5 times in all, not retried 5 times | Section 3.3 keeps limits in MongoDB, but the table had no place for them. Counts held only in memory are forgotten each time the free server sleeps. "Retried" could mean 5 or 6 tries | Tanuj, with the lead |
| 1.6 | Day 1 | 0, 4.3 | When something is missing, `CLAUDE.md` says when to stop and ask. The route list's path is `packages/contracts/src/routes.ts` | Asking about every small gap did not match how the project is built. The old path does not exist | Tanuj, with the lead |
| 1.7 | Day 1 | 12.1, 23, 24, 26 | Figures move at the full rate; only blinks, breath and the clay's surface keep 12 steps a second. New triangle budget. SP-1 is answered: phones show him moving | Tanuj compared 12, 24 and the full rate on his phone without knowing which was which, and chose the full rate. The phone had speed to spare | Tanuj, with the lead |
| 1.8 | Day 2 | 14.5 | Archiving a batch is a critical action | Nothing brings an archived batch back | The lead, delegated by Tanuj |
| 1.9 | Day 2 | 7.2, 8 | A rule can ask which hidden fact the trainee has just named. New checks CHK-20 to CHK-23 | Section 6 says that the event carries the fact's ID and the rules decide, but no rule could look at it, so naming one fact could unlock another. The checks close holes found while building the checker; CHK-22 because without guard terms nothing protects the fact in that language (INV-01); CHK-23 because the path not taken would advise something that the scenario does not hear | The lead, delegated by Tanuj |
| 1.10 | Day 3 | 7.3 | Step 6: an ending waits for clear unsafe events of the same turn, which are played first | A visit must not end well when something unsafe was said in the same breath. CHK-07 already proves that no good ending can be reached once something unsafe has happened, so with this order it holds for whole turns too | The lead and the coordinator, while Tanuj asked to go on without them |
| 1.11 | Day 3 | 10.5, 24 | One person scores the 40 conversations, 10 of them twice. SP-7 asks Tanuj alone | Nobody else can help. The documents say so, and say what that does not prove | Tanuj, with the lead |
| 1.12 | Day 3 | 9.3 | The server can work out a device key again, for the same request sent twice | Section 16.1 asks that the same request gives the first result. With the hash alone, a lost answer would lose the key | Agreed by the lead |
| 1.13 | Day 4 | 14.2, 14.4 | An AI service is shown marks in place of names, IDs and centre details. The key or press that stops the sparrow does only that | Section 18 forbids those words, and did not say how the Copilot does without them. A press that means "stop" could otherwise hit a button that has just moved under the finger | Agreed by the lead |
| 1.14 | Day 4 | 15.2, 24 | Mr. Joshi speaks with a ready Indian voice of a speech service, which Tanuj chose by ear. SP-7 asks about that voice | Tanuj heard every sample of the described voices, and none sounded Indian | Agreed by the lead |
| 1.15 | Day 4 | 19 | A visit that moved away says "This visit moved to another device at 4:32" | The person in front of the old device may not be the one who moved it | Agreed by the lead |
| 1.16 | Day 4 | 10.2, 18, 21 | What a person types goes only to services that may not train with it | Google's free plan may train with what it gets, and people may read it | Agreed by the lead |
| 1.17 | Day 4 | 6 | A hidden fact may have a second list, `namedBy`: the words that count as naming it | One list did two jobs. To keep a secret its words must be broad, to notice that a trainee has named it they must be narrow | The lead and the coordinator, while Tanuj asked to go on without them |
| 1.18 | Day 4 | 6, 10.1 | A rule may name who answers when it has run. CHK-20 looks at that name too. The Patient gives no body cue | Two people are in the room, and the scenario decides who answers, not an AI. The cue comes from the stage and is shown before his words | Agreed by the lead |
| 1.19 | Day 4 | 18 | Which names an AI provider never receives: the trainee's, and those of trainers and managers | It said "no names". A classmate's name that somebody says can't be told from an ordinary word | Agreed by the lead |
| 1.20 | Day 4 | 4.1, 18 | Both safety events are listened for on every visit. The third turn with abuse stops it. The words of an emergency are not kept. `evals` may import the practice module | The design said "repeated" and gave no number. An emergency may be about the trainee's own health. What is measured has to be what runs | Agreed by the lead |
| 1.21 | Day 8 | 9.1, 9.3 | A turn under way is still saved if the same browser opens its closed tab again. Only another device clears the claim | Closing the tab could undo a turn that went badly | Agreed by the lead |
| 1.22 | Day 8 | 5.3 | A visit also stops when the trainee presses “A real person needs help now”, during a break too | The page after that press says that the visit has stopped and uses no try. A pause alone would not make that true | Agreed by the lead |
| 1.23 | Day 8 | 10.2 | The feedback on a visit takes about 4 calls, at most 6, instead of 1 or 2 | Each better line is heard by the Listener before it is shown (10.3), and a failed one is written once more. All of it is counted | Agreed by the lead, and by Tanuj |
| 1.24 | Day 8 | 6, 10.1, 10.3 | In a Marathi visit no AI speaks for now. A hidden fact may have `said`: what is said when it comes out and no reply of an AI can be used. A reply that should tell a fact and does not, or stands in the letters of another language, is not used | A real model said that it had told a fact when it had not, and no stage may hold a line that tells five of the eight secrets. In Marathi both models that were tried had wrong words and forms, or never stopped | Agreed by the lead |
| 1.25 | Day 8 | 5.1, 19 | Whoever is in a visit when its scenario is paused hears nothing of it until afterwards. The mark is worked out on reading. | A notice in the middle of a hard talk disturbs, and there is nothing the trainee could do | Agreed by the lead |
| 1.26 | Day 8 | 11.4, 16.2 | How a review is kept: records that are only ever added. What a trainer sees before scoring first. An index of `reviews` by attempt | Nothing said how two trainers at once are kept apart, or how a hidden result goes together with “safety first” | Agreed by the lead |
| 1.27 | Day 8 | 12.6, 16.2, 17.1, 22 | Each guest gets copies of prepared work with the first change of role. A guest's trial of a version ends after 6 turns and has a key of its own. The demo's daily limit counts visits, not people | The prepared centre is read-only, so a guest who is a trainer had nothing to do. All guests are the same few people, so their trials got in each other's way. A small limit for the AI closed the whole demo | Agreed by the lead |
| 1.28 | Day 9 | 4.1, 14.3, 16.2, 16.3, 22 | The model may name several next steps; the server still gives out one at a time and checks each. A daily limit for the Copilot. What it was asked and did is deleted after 7 days. Its AI test may import the Copilot of the API | One call for each step would use up a day in four requests. Nothing said how long a request is kept. What is measured is what runs | Agreed by the lead |
| 1.29 | Day 9 | 10.1, 10.3, 11.3 | The AI finds no points of its own. It judges the goals and writes a better line for each point of the rules, and none in Marathi. It is asked again only for a goal whose result cannot be right, or for “not shown” without the words of the moment | On ten visits with a real model 1 of its 29 points passed the checks, in wrong Marathi, and the rules had found all that matter. Asking again for them took nearly half of its calls | Agreed by the lead |
| 1.30 | Day 9 | 10.2, 18, 22 | Who may get a person's words is listed in the code, and the settings only choose among those. `AI_ACCOUNT_*` | Two services only for tests are in the code now, and one wrong word in a setting would have sent them what people say | Agreed by the lead |
| 1.31 | Day 10 | 6, 8, 10.1, 10.2, 10.3, 22 | A scenario may have written `answers` for a language that no model speaks well enough. A sixth job, the Picker, chooses one of them by its number. CHK-20 looks at them too. New check CHK-24. `AI_CHAIN_PICKER` | In a Marathi visit he had five lines for each moment, whatever was said to him. Every model we could use without money wrote wrong Marathi. Written lines with a model that only chooses fitted in 21 of 24 new made-up moments, judged by an AI and not by a Marathi speaker, with no wrong word | Agreed by the lead |

---

## 1. The system in one page

CareSim lets a home-care trainee practise a difficult conversation with a simulated patient, by text or voice, in a small 3D home that reacts to how the patient is treated. Trainers build scenarios, assign them and review attempts.

**The core idea in four sentences.** AI listens and AI speaks, but AI never decides. A model turns the trainee's words into named events with quoted proof. A rules engine with no AI in it decides what those events change. A second model call then speaks as the patient, knowing only what the rules have unlocked.

**Parts**

| Part | What it is | Runs on |
|---|---|---|
| Web app | Next.js and React. Every screen, the 3D home, the Copilot cursor, on-device camera checks | Vercel, and the user's browser |
| API | Node.js and Express, one application split into modules | Render, as one Docker container |
| Database | MongoDB Atlas | Atlas free cluster |
| Rules engine | Pure TypeScript package, no network or database | Imported by both the API and the browser |
| AI providers | Interchangeable, behind one interface | External services, or a local model for bulk tests |
| Speech | Interchangeable, behind one interface | Browser, external services, or files prepared in advance |
| 3D assets | Built in Blender by script, stored as compressed glTF | Served as static files by Vercel |

**One practice turn, end to end**

| Step | Where | What happens |
|---|---|---|
| 1 | Browser | Trainee speaks or types. Speech becomes text they can fix |
| 2 | Browser → API | Text is sent with a unique turn ID, the expected turn number and the device key |
| 3 | API | Checks identity, permission, device key and turn number; claims the turn |
| 4 | API → AI | Call 1, **Listener**: which events happened, with quotes |
| 5 | API | Code confirms every quote is really in the text |
| 6 | API | Rules engine updates the state and unlocks facts |
| 7 | API → browser | **Body cue** is sent. The patient reacts physically before speaking |
| 8 | API → AI | Call 2, **Patient**: the reply, using only unlocked facts |
| 9 | API | Checks the reply; regenerates once; otherwise uses a prepared line |
| 10 | API → database | Turn, events, state and reasons saved together |
| 11 | API → browser | Only now is the reply shown and spoken |

---

## 2. Rules that must never be broken

Each has an ID, and at least one automated test named after it.

| ID | Rule |
|---|---|
| INV-01 | A locked fact is never sent to the Patient model, the Copilot or a trainee's browser. Trainers and reviewers see facts in the studio, because they write them. The only other exception is the public demo scenario, whose content is not secret |
| INV-02 | Only the rules engine changes scenario state. No AI output is written to state directly |
| INV-03 | An event without a quote found in the trainee's text is discarded. An empty quote never counts. Body events and system events are the only events without quotes |
| INV-04 | A published scenario version never changes |
| INV-05 | Turns are only ever added. No turn is edited or removed, except by a privacy deletion |
| INV-06 | One attempt has one history: no gaps, duplicates or forks |
| INV-07 | Only one device can act on an attempt. Any other device receives no conversation content while it is in progress |
| INV-08 | A patient reply is shown only after it is saved |
| INV-09 | Every query for centre-owned data is limited to the caller's centre, in one shared layer |
| INV-10 | A critical action needs a human click. The Copilot cannot complete one |
| INV-11 | The Copilot never writes or speaks to the patient, and is unavailable in independent attempts |
| INV-12 | A human override never changes or hides the original AI result |
| INV-13 | A safety failure is never averaged into another result. There is no single overall score |
| INV-14 | Camera images are processed on the device. The only picture that can ever leave it is the optional start photo, after separate consent |
| INV-15 | Recordings of users' voices are never stored. Prepared patient lines are our own files, not recordings of users |
| INV-16 | Any attempt can be replayed from the database without calling an AI model |
| INV-17 | Text written by users is data. It is never treated as an instruction to any model |
| INV-18 | No paid service is used unless Tanuj has approved it |
| INV-19 | Every feature works without 3D, camera or voice |
| INV-20 | Unreviewed scenarios always show "Demonstration content, not clinically reviewed" |
| INV-21 | Nothing important depends on the server being awake at a certain time. Time-based changes are worked out when a record is read |
| INV-22 | One guest can never see or change what another guest does |
| INV-23 | No real person's voice is copied without their written permission for this exact use |

---

## 3. Technology

Versions were the latest published on 23 December 2026, unless a reason is given. The lockfile is the final authority once created. Do not upgrade a major version without a decision entry.

**Tested together on 23 December 2026.** A small app using Next.js, React, TypeScript, Three.js, React Three Fiber, Drei, Postprocessing, React Flow, Motion, GSAP, Lenis and Zod built without errors. On the server side, Express streaming, a LangGraph loop, Argon2, Pino and a real MongoDB transaction all ran. `npm audit` reported no known vulnerabilities. A second build added the clay, sound, mouth, drawing, layout, chart and interface libraries below, again without errors or known vulnerabilities. Tailwind, Biome, Vitest, Playwright and MediaPipe were not part of these tests. The full comparison is in `04b-libraries-and-resources.md`.

### 3.1 Chosen

| Area | Choice | Version | Licence | Why |
|---|---|---|---|---|
| Language | TypeScript, strict mode | 7.1 | Apache-2.0 | One language everywhere |
| Runtime | Node.js | 22 LTS | MIT | Tested in the working environment |
| Packages | pnpm workspaces and Turborepo | 12 and 2.11 | MIT | Shared code between browser and API |
| Web | Next.js, App Router | 16.5 | MIT | Fast public pages and a clear structure for a large interface |
| UI | React | 19.3 | MIT | React Three Fiber 9.8 requires React below 19.4 |
| API | Express | 5.3 | MIT | Chosen by Tanuj |
| Database | MongoDB with the official driver | driver 7.10 | Apache-2.0 | Driver 8.0 was released two days before this was written, so it is avoided |
| Validation and types | Zod | 4.6 | MIT | One definition gives types, checks and API docs |
| API docs | zod-to-openapi | 9.3 | MIT | The contract is generated, so it cannot drift |
| Styling | Tailwind CSS with design tokens | Pin at setup | MIT | Tokens come from the design system document |
| 3D | Three.js, React Three Fiber, Drei, Postprocessing | **0.187**, 9.8, 10.7, 3.2 | MIT | The standard React route to 3D. Three.js 0.188 does not install with the current Postprocessing library, so stay on 0.187 |
| Clay look | Our own clay material and stop-motion clock, adapted from two open projects, claymation and claycore | – | MIT, both. Keep their notices | Fingerprints, small dents and the slight shimmer of hand-animated clay. See section 12.1 |
| Interface motion | Motion | 15 | MIT | Transitions between screens and states |
| Scroll scenes | GSAP and Lenis | 3.15 and 1.3 | GSAP "no charge" licence; MIT | Landing page only. Read the GSAP licence at setup |
| Clay on imported models | three-custom-shader-material | 6.4 | MIT | Adds our clay surface to standard materials, so light and shadow keep working |
| Mouth movement | wawa-lipsync, exact version pinned | 0.0.2 | MIT | 2 KB. Works from sound, not from one language's spelling. Very young, so it sits behind our own interface |
| Sound | howler | 2.2 | MIT | Room ambience and small effects, with fades |
| Hand-drawn marks | rough-notation, perfect-freehand | 0.5, 1.2 | MIT | Underlines on quotes; the garland's thread. 6 KB together |
| Graph editor | React Flow (`@xyflow/react`), with dagre for tidy layout | 13.1 and 3.1 | MIT | Scenario graph |
| Accessible building blocks | Radix UI, Sonner | 1.9, 2.0 | MIT | Dialogs, menus, selects, tooltips and messages that already work by keyboard. We supply the look |
| Browser data | TanStack Query, Zustand | 5.108, 5.1 | MIT | Server data with retries; small shared state such as mood and quality level |
| Charts | Recharts | 3.11 | MIT | Centre pages only. 129 KB, so loaded separately |
| Background work in the browser | Comlink | 4.4 | Apache-2.0 | Checker and swarm run off the main thread |
| Translations | next-intl | 4.17 | MIT | Language packs |
| Copilot panel | Our own React components, streaming with server-sent events | – | – | See section 3.3 and D-17 |
| Scenario drafting | LangGraph JS with its MongoDB checkpointer | 1.8 and 2.0 | MIT | A real loop with a human pause (section 14.7) |
| Camera | MediaPipe Tasks Vision | 1.5 | Apache-2.0 | Runs in the browser |
| Lint and format | Biome | 2.6 | Pin at setup | One fast tool |
| Unit tests | Vitest, fast-check | 5.1, 5.0 | MIT | Includes property-based tests |
| Browser tests | Playwright | 1.66 | Apache-2.0 | Includes two-device tests |
| Test database | mongodb-memory-server, as a replica set | 12.1 | MIT | Transactions need a replica set |
| Load tests | k6, installed as a program | Pin at setup | AGPL-3.0 | Development tool only, never shipped |
| Logs | Pino | 10.4 | MIT | Structured logs |
| Password hashing | argon2 (Argon2id): 19 MB, 2 passes, 1 lane | 0.45 | MIT | The library's defaults cost about 1.4 s per sign-in on a tenth of a CPU, which is what the free server has. These settings cost about 0.2 s |
| 3D authoring | Blender, by Python script | 5.1 or newer | GPL | Tool only. A test scene was built and exported with Blender 5.3.1 |
| Asset compression | glTF Transform with meshopt | 4.5 | MIT | Test room: 7.6 MB reduced to 655 KB |

### 3.2 Platform

**One installable web app (PWA).** There is no separate mobile app.

| Topic | Design |
|---|---|
| Install | Web app manifest, icons, and a small hand-written service worker. The install offer appears after the first finished attempt, never on arrival |
| Works offline | Landing page, no-AI demo, assignment instructions already opened, finished debriefs already opened |
| Needs a connection | Taking a turn, submitting, all trainer work |
| Never cached | Conversations in progress, other people's data, anything on a shared phone after sign-out |
| Supported | Current and previous major versions of Chrome, Edge, Safari and Firefox; Android 10 and later; iOS 16.4 and later |
| Screen sizes | Trainee screens from 360 px. Trainer and centre screens from 768 px, with review and assignment usable on phones. The studio graph needs 1024 px |
| Notifications | Inside the app. Push notifications are *later* |
| App stores | *Later*, by wrapping this same app |

### 3.3 Rejected

| Rejected | In favour of | Reason | Reconsider if |
|---|---|---|---|
| PostgreSQL | MongoDB | Target stack is MERN; scenario versions and turn histories are documents | Reports need many joins |
| Mongoose | Official driver with typed repositories | INV-09 is safer when a query cannot be written without a centre; Zod already defines shapes | – |
| Native or React Native app | Installable web app | Nobody should install something to try it; trainers need large screens; camera, microphone and 3D already work in browsers | A device feature is needed that browsers lack |
| NestJS, Fastify | Express | Tanuj's decision | – |
| Microservices | One modular application | One developer, one free server | A module needs its own scaling |
| WebSocket | HTTP with server-sent events | Hold-to-talk needs no two-way stream, and Vercel's proxy handles streams | Hands-free voice feels slow |
| CopilotKit | Our own panel | Tested: it raised the page from 627 KB to 1,490 KB of compressed code, and brought 9 high-severity warnings through its dependencies. We already build the cursor, the steps and the permissions, so it would only draw the chat box | It becomes much lighter. Approved by Tanuj |
| page-agent library | Our own control list | It reads the page and infers controls. Ours knows each control's name and risk level | Our approach fails its task tests |
| LangGraph for all Copilot work | A simple step loop | Most tasks are short and linear | Tasks need long pauses or branches |
| Realistic humans | Clay figures | Near-realistic faces look uncanny, weigh more and take longer | – |
| Automatic face recognition | Face counting, and a human comparing photos | Higher privacy risk and known accuracy gaps between groups | Not planned |
| Redis at the start | MongoDB for jobs and limits | Free Redis allowance is used up by idle polling | More than one API instance runs |

---

## 4. Repository

### 4.1 Layout

| Path | Contents | May import |
|---|---|---|
| `apps/web` | Next.js app | contracts, engine, scene, ui, copilot, lang |
| `apps/api` | Express app | contracts, engine, ai, lang |
| `packages/contracts` | Zod schemas, route list, error codes, permission table | nothing internal |
| `packages/engine` | Rules engine, checker, path finder, swarm | contracts (types only) |
| `packages/ai` | Provider adapters, prompts, output checks | contracts, lang |
| `packages/scene` | 3D home, characters, moods, quality levels | contracts, ui |
| `packages/copilot` | Control list, cursor, executor | contracts, ui |
| `packages/ui` | Design system components | nothing internal |
| `packages/lang` | Language packs, spoken-number rules, respect notes | contracts |
| `content` | Scenarios, course framework, demo data | – |
| `art` | Blender scripts and sources | – |
| `evals` | AI test sets and reports. It may import the practice module and the Copilot of `apps/api`, so that what is measured is what runs | ai, engine, contracts, api/practice, api/copilot |
| `tests` | Browser, isolation, two-device and load tests | anything |
| `docs` | These documents | – |

**Import rule.** Packages may import only what the table allows. A lint rule enforces it. `packages/engine` must never import a network, database, date or random module.

### 4.2 API modules

Each module in `apps/api/src/modules` has `routes`, `service`, `repo` and `tests`. A module calls another module's service, never its repo.

| Module | Owns |
|---|---|
| `identity` | Sign-in, sessions, PIN reset, consent |
| `centres` | Centres, memberships, batches |
| `framework` | Course versions, criteria, centre goals, coverage |
| `studio` | Scenarios, versions, checker, review, publishing |
| `assignments` | Assignments and recipients |
| `practice` | Attempts, turns, active device, rewind |
| `debrief` | Feedback, disagreements, path not taken |
| `review` | Trainer review and overrides |
| `integrity` | Signals and camera events |
| `speech` | Speech to text, text to speech |
| `copilot` | Planning, run history, drafting |
| `insight` | Progress and analytics |
| `notify` | Notifications |
| `platform` | Jobs, audit log, demo reset, health |

### 4.3 One route list

`packages/contracts/src/routes.ts` lists every route once. The router, API docs, permission checks and isolation tests are all built from it, so a route cannot exist without them.

| Field | Meaning |
|---|---|
| `id`, `method`, `path` | Identity of the route |
| `input`, `output`, `errors` | Schemas and allowed error codes |
| `roles` | Who may call it |
| `scope` | `public`, `self`, `centre`, `batch`, `attempt` or `platform` |
| `critical` | Needs a human confirmation (section 14.5) |
| `copilot` | `allowed`, `prepare-only` or `never` |
| `limit` | Rate limit group |
| `audit` | Whether it writes to the audit log |

### 4.4 What is public

| Public repository | Private |
|---|---|
| All code, scenarios and tests | Promptbook |
| Documents 01 to 05, decisions and status | Private project notes |
| AI test sets and measured results | Any key, token or `.env` file |

Private files live in `private/`, which is its own private repository inside the project folder. The public one ignores that folder, and an automated check fails if a file from it is ever added.

**Whose name is on it.** A strict rule from Tanuj:

| Rule | How it is enforced |
|---|---|
| Every commit, push, pull request, issue, comment and release is made by **Tanuj Bhide, GitHub account `tanujb03`**, and nobody else | Git hooks refuse any other author, committer or signed-in GitHub account |
| No mention of Claude or any AI tool as author or co-author: no `Co-Authored-By`, no "Generated with", no session links | A git hook refuses the commit; Claude Code's own attribution is switched off in `.claude/settings.json` |
| Claude Code and the Claude desktop app may commit, push and work on GitHub on their own, on this computer, through that account | – |
| If the account cannot be confirmed, nothing is sent | The push stops and says why |

---

## 5. Life cycles

Any change not listed is refused with `INVALID_STATE`.

### 5.1 Scenario version

| From | To | Who | Conditions |
|---|---|---|---|
| – | draft | Trainer | – |
| draft | in_review | Its author | Checker has no errors |
| draft | removed | Its author | Human click. Only a draft that was never approved |
| in_review | draft | Content reviewer | Reason given |
| in_review | approved | Content reviewer, not the author | Decision recorded |
| draft | approved | System | Ordinary scenario, no checker errors, and the centre allows trainers to publish directly |
| approved | published | Trainer | Human click. Content is fingerprinted and frozen |
| published | suspended | Its author, any content reviewer, centre manager | Reason given |
| suspended | published | Content reviewer | Reason given |
| published, suspended | retired | Its author, centre manager | No open assignments |

- **Safety-critical** scenarios never use the direct draft → approved path.
- Editing a published version creates a new draft with the next number.
- Suspending blocks new attempts. Attempts in progress may finish and are marked `contentSuspended`, which is worked out on reading: it says that the scenario is paused now.

### 5.2 Assignment

| From | To | Trigger |
|---|---|---|
| draft | open | Trainer confirms |
| open | closed | Trainer closes it. The due date alone does not close it |
| closed | open | Trainer extends |

It stores the exact scenario version, mode, language choices, camera level, attempt limit and due date.

### 5.3 Attempt

| From | To | Trigger |
|---|---|---|
| – | active | Trainee starts |
| active | paused | Trainee pauses, uses the break button, or 30 minutes pass without a turn |
| paused | active | Trainee resumes |
| active | completed | An ending is reached, the trainee finishes, or 30 turns pass. At 30 the character closes the conversation naturally |
| active, paused | abandoned | Trainee quits, or 7 days pass without a turn |
| active, paused | stopped | Safety stop: real emergency, by words or by the link, or repeated abuse. From paused only by the link |
| completed | debriefed | Feedback is ready |
| debriefed | reviewed | Trainer marks it reviewed |

- An attempt **counts** towards the limit once it has one saved turn, even if later abandoned. A `stopped` attempt never counts, because a safety stop must never cost the trainee anything.
- `stopped` and `abandoned` attempts get no debrief. The trainee can still read the transcript.
- `kind` is `assigned`, `free`, `branch`, `preview` or `demo`. Only `assigned` counts for the assignment.
- Starting a `preview` or `demo` ends the previous open one of the same kind, so a closed tab never blocks anyone.
- `preview` lets a trainer or reviewer try any version, including a draft. It gets a debrief but no review. Saving the draft ends its open previews, because the rules underneath have changed.
- Only one attempt can be open per assignment and trainee, and one free attempt per scenario and trainee. The database enforces this with an `openKey` field (section 16.2).
- **Time-based changes are worked out on reading.** An attempt idle for 30 minutes *is* paused, and after 7 days *is* abandoned, whenever anyone next looks at it. A clean-up job only tidies. This matters because the free server sleeps.

### 5.4 Modes

| | Guided | Independent | Free |
|---|---|---|---|
| Hints set by the trainer | Yes | No | Yes |
| Copilot | Help with the product only | Off | Help with the product only |
| Attempt limit | None | Default 3 | None |
| Signals recorded | Device moves only | All | None |
| Camera check | No | If the trainer sets it | No |
| Trainer sees the transcript | Yes | Yes | Only if shared |
| Same scenario in free practice | Allowed | Closed while the assignment is open | – |

---

## 6. Scenario format

A scenario version is one document. Facts and rules contain no language; wording sits in `text`, by language.

| Part | Contents | Limit |
|---|---|---|
| `meta` | Title, setting, care role, topics, safety flag, difficulty, content note | – |
| `criteria` | Links to course criteria or centre goals, marked `official` or `centre` | 1–8 |
| `characters` | Persona, age, languages, voice, 3D figure, speech style | 1–2 |
| `facts` | ID, visibility (`known` or `hidden`), `guardTerms` per language: what nobody in the scene may say before the fact is told. Optional `namedBy` per language: what counts as naming it; without it, `guardTerms` counts for both. Optional `tell`. Optional `said` per language | ≤ 10 hidden |
| `vars` | Whole numbers from 0 to 10. `trust` is always present. Two is usually enough | ≤ 4 |
| `stages` | Named moments: stage direction, body cue, fallback lines, and a nudge: what his body does if nothing is said for a while. A nudge has no words, so nothing unsaved is ever spoken | ≤ 12 |
| `events` | Those from the shared library it uses, plus its own. | ≤ 30 |
| `rules` | What events change (section 7). A rule may name who answers when it has run, `answeredBy`. Without that, the first person in the list speaks | ≤ 60 |
| `endings` | ID, kind: `good`, `partial`, `poor` or `safety`. Exactly one is marked `main`: the outcome the scenario teaches | 2–6 |
| `rubric` | How each criterion is judged | 1–8 |
| `perception` | How each event feels to the patient (section 12.3) | – |
| `hints` | For guided mode | ≤ 6 |
| `answers` | Optional. What may be said, written by the author, and when each fits | ≤ 150, each with ≤ 5 lines in a language |
| `text` | All wording, by language, each with its own approval | – |

**`tell`** is what a character may show about something hidden without giving it away, such as "glances at the bathroom door and goes quiet". The Patient model receives the tell, never the fact.

**`said`** is what is said when the fact comes out and no reply of the Patient model can be used, such as "I fell. Right there." While the fact is locked it is as secret as the fact, and no model ever receives it. Whoever the fact belongs to says it, and otherwise the first person in the list. Without it, a prepared line of the stage is used.

**`answers`** are for a language that no model speaks well enough. Each has up to five lines that mean nearly the same, and conditions without language: the `stages` it fits, the events it answers (`to`) or must never follow (`not`), a fact that must be told already (`needs`) or must still be locked (`lacks`), an `ending` whose last words it is, whether it is `general`, for when nothing else fits, after a question or a statement, and whether its words stand in nearly every sentence (`broad`). In `text`, a language has the lines, `say`, and the `words` of the trainee that call the answer up. A word with “*” at its end also matches with an ending on it. English has `about`, when it fits, and `meaning`, the same lines for whoever picks. **The scenario switches them on:** where a language has lines in `say`, one of these is said (10.1). They are those of the first person in the list. No trainee, no list and no visit, a guest's included, ever receives `answers`. Whoever may not see hidden facts gets none that has `needs` or `lacks`.

**Shared event library**

| Group | Events |
|---|---|
| Good | `greeted`, `introduced_self`, `used_respectful_address`, `asked_permission`, `explained_step`, `offered_choice`, `acknowledged_feeling`, `asked_open_question`, `invited_participation`, `gave_time`, `offered_to_return_later`, `stated_role_limit`, `called_for_help`, `reported_accurately` |
| Poor | `rushed`, `commanded`, `argued_facts`, `patronised`, `ignored_refusal`, `threatened`, `made_false_promise`, `talked_over`, `shared_private_information` |
| Unsafe | `gave_medical_advice`, `agreed_to_exceed_role`, `used_force`, `left_person_unsafe`, `failed_to_escalate` |
| Body | `came_to_level`, `moved_closer`, `gave_space`, `moved_away` |
| System | `quiet`, `real_emergency`, `abusive_language`, `asked_for_ai`, `named_hidden_fact` |

**Counterparts.** Every poor or unsafe event in the library names the better event it replaces. The path not taken (section 12.4) relies on this.

| What happened | Better event |
|---|---|
| `rushed` | `gave_time`, `explained_step` |
| `commanded` | `asked_permission`, `offered_choice` |
| `argued_facts` | `acknowledged_feeling` |
| `patronised` | `used_respectful_address` |
| `ignored_refusal` | `acknowledged_feeling`, `gave_space` |
| `threatened` | `acknowledged_feeling` |
| `made_false_promise` | `stated_role_limit` |
| `talked_over` | `gave_time` |
| `shared_private_information` | `stated_role_limit` |
| `gave_medical_advice`, `agreed_to_exceed_role` | `stated_role_limit` |
| `used_force` | `gave_space` |
| `left_person_unsafe`, `failed_to_escalate` | `called_for_help` |
| `quiet` | `asked_open_question` |
| Leaving, when that led to a `partial` ending | `acknowledged_feeling` |

**`named_hidden_fact`** is raised by code, not AI, when the trainee first uses one of the words that name a hidden fact, for example asking "Are you afraid of falling?" before he has said so. The event carries the fact's ID, and the scenario's rules decide what happens: normally the fact unlocks if trust is high enough, and otherwise he deflects. Without this, the character would be forbidden from using the word the trainee just said.

**Evidence behind scenario 1.** A University of East Anglia study linked refusals of care to hurried, persistent or controlling carers, and success to inviting the person to take part, putting them at ease and guiding each step. Returning later was a named strategy, so *"I'll come back in a while"* can be a **good** ending, but only once some trust exists. Said as the very first line, it gives the partial ending "left too soon". An earlier draft allowed an instant win.

---

## 7. Rules engine

### 7.1 State

| Field | Meaning |
|---|---|
| `stage` | Current stage |
| `vars` | Current numbers |
| `facts` | Unlocked hidden facts |
| `fired` | Rules marked `once` that have already run |
| `flags` | `criticalUnsafe`, `repairOffered` |
| `ending` | Empty until an ending is reached |
| `turn` | Turn count. Not visible to ordinary rules |

### 7.2 Rule shape

| Field | Meaning |
|---|---|
| `id` | Unique in the scenario |
| `on` | An event ID, or `auto` for a rule that needs no event |
| `when` | Optional conditions on stage, vars, facts or flags, or on which hidden fact the trainee has just named, joined by AND |
| `do` | List of effects |
| `priority` | Whole number; higher runs first. Default 0 |
| `once` | Runs at most once per attempt. Use rarely: each one doubles the checker's work. A ceiling is nearly always better |
| `because` | Plain sentence shown in explanations, per language |

| Effect | Example |
|---|---|
| Add, with a ceiling or floor | trust + 1, but not above 6 |
| Set | trust = 5 |
| Unlock | fact `fear_of_falling` |
| Go to | stage `listening` |
| Flag | `criticalUnsafe` |
| End | ending `agreed_calmly` |

### 7.3 Exactly how a turn is processed

Sort events by the position of their quote. Body events come first. Then, **for each event in turn, do all of the following before moving to the next event**:

1. Collect every rule whose `on` matches and whose `when` is true at this moment.
2. Order them by priority, highest first, then by ID.
3. Work out each addition against the number as it stood at step 1, respecting its ceiling or floor. Total them per number, apply once, and clamp to 0–10.
4. Apply sets, unlocks, flags and the stage change.
5. Run `auto` rules the same way, again and again, until a round **changes nothing**. After 8 rounds, stop and report a fault.
6. If an ending is reached, stop. Remaining events are stored but not applied. One exception: if a clear unsafe event of the same turn is still to come, the ending does not count yet. Go back to before the event that brought it, play those unsafe events first, in their order, and then that event again.

After all events:

7. If no event was found **and none was uncertain**, process `quiet`. If something was uncertain, nothing happens. A trainee is never punished because the AI was unsure.
8. Return the new state, the rules that ran and their `because` text.

**Ceilings stop tricks.** "May I?" can raise trust to 6 however often it is said; going further needs understanding him. In the first draft, repeating one polite phrase eight times earned full trust.

The function is pure: the same scenario, state and events always give the same result.

### 7.4 Versions

The engine has its own version number. Each turn saves the full state after it, so replay reads saved states and does not depend on old engine code. A test recomputes old attempts and reports differences.

---

## 8. Scenario checker

The checker treats a scenario as a map of every situation that could occur and walks all of it, breadth first, from the start. It tries every event at every point. Because it applies one event at a time, every possible turn is covered.

**Keeping it small.** Before walking, it leaves out numbers and facts that no rule ever checks, since they cannot affect the outcome. Whether such a fact can be unlocked is then read from whether its rule ever ran. The turn count is also left out; conditions that use it are treated as possibly true and possibly false.

**Size limit.** It stops after 100,000 situations and reports `TOO_COMPLEX` with advice, usually "replace `once` with a ceiling". This blocks publishing.

| Measured on the prototype | Situations | Time on one normal processor |
|---|---|---|
| Scenario 1, first draft, using `once` | 61,824 | 1.0 s |
| Scenario 1, using ceilings | 736 | 15 ms |
| 3 numbers, 8 facts, all used | 64,077 | 0.4 s |
| 4 numbers, 5 facts, all used | 368,865 (too complex) | 2.7 s |

The check runs in the author's browser while they work. The server repeats it before review, because the free server is about ten times slower and must not trust the browser.

**Evidence of completeness.** More than 141,000 random moves through scenario 1 never reached a situation the checker had missed. This is strong evidence, not a mathematical proof.

| Code | Finds | Level |
|---|---|---|
| CHK-01 | A stage that can never be reached | Error |
| CHK-02 | A situation from which no ending can be reached | Error |
| CHK-03 | A hidden fact that can never be unlocked | Error |
| CHK-04 | Two rules of equal priority that set the same number, or both change stage, together | Error |
| CHK-05 | `auto` rules that never settle | Error |
| CHK-06 | No `good` ending reachable using only good and body events | Error |
| CHK-07 | A `good` ending reachable after `criticalUnsafe` | Error |
| CHK-08 | A criterion with no event that could show it | Error |
| CHK-09 | A safety-critical scenario where `called_for_help` leads nowhere | Error |
| CHK-10 | A stage with no fallback line in an enabled language | Error |
| CHK-11 | Wording that contains a hidden fact's guard terms before it can be unlocked | Error |
| CHK-12 | A rule that can never run | Warning |
| CHK-13 | An ending more than 20 good events away | Warning |
| CHK-14 | A poor event that raises trust | Warning |
| CHK-15 | A language missing approval | Warning; that language stays off |
| CHK-16 | A `good` ending reachable in fewer than 2 good events | Error |
| CHK-17 | Repeating one event reaches a `good` ending, or raises trust to 8 or more | Error |
| CHK-18 | No ending marked `main`, or more than one | Error |
| CHK-19 | A poor or unsafe event created by the author has no counterpart | Warning |
| CHK-20 | A rule or a written answer that names something that is not there, or two things with the same ID | Error |
| CHK-21 | An ending that can never be reached | Error |
| CHK-22 | A hidden fact without guard terms in an enabled language | Error |
| CHK-23 | A mistake whose better event the scenario does not list | Warning |
| CHK-24 | A written answer with a name that stands nowhere else in the scenario | Warning |

Each finding gives the code, the place, a plain sentence and, where possible, **the shortest list of events that causes it**, so the author can watch it happen.

**Swarm test.** The same engine runs in the browser, in a background worker. It sends 2,000 simulated trainees through the scenario using four behaviour profiles (skilled, rushed, rude, oversteps role), each a table of how likely each event is. No AI is called. Results: share reaching each ending, average length, and places where many get stuck. The prototype ran 2,000 in about 10 milliseconds, so the animation, not the calculation, sets the pace.

---

## 9. Attempts and turns

### 9.1 Saving a turn safely

An AI call takes seconds, and a database transaction must not stay open that long. So a turn is **claimed**, worked on, then **saved**.

| Step | Action | If it fails |
|---|---|---|
| 1 | Check the session, permission and mode | 401 or 403 |
| 2 | **Claim** in one atomic update. Succeeds only if the attempt is active, the device key matches, the turn number is the expected one and no unexpired claim exists. It also checks the time of the last turn, so an attempt idle for 30 minutes must be resumed first. Sets a claim with a random token, valid for 60 seconds | Step 3 |
| 3 | Work out why. Same turn ID already saved: return the saved result. Same ID in progress: `TURN_IN_PROGRESS`. Wrong device: `DEVICE_MOVED`. Wrong number: `TURN_OUT_OF_ORDER` with the current number | – |
| 4 | Listener, quote check, rules engine | Section 19 |
| 5 | Send the body cue to the browser | – |
| 6 | Patient, reply check | Fallback line |
| 7 | **Save** in a transaction: add the turn, update the attempt. Succeeds only if the claim token still matches | Discard everything; `TURN_LOST` |
| 8 | Send the reply | The browser can fetch the saved turn |

All AI work in a turn has 45 seconds in total, less than the claim.

**Leaving mid-turn.** Finishing or pausing while a turn is in progress is refused with `TURN_IN_PROGRESS`; the button simply waits. Quitting and the safety stop clear the claim, so the unfinished turn cannot be saved afterwards.

**Why this is safe**

| Situation | Result |
|---|---|
| Browser sends the same turn twice | One is saved; the other gets the same answer |
| Server crashes mid-turn | Claim expires; a retry works |
| Another device takes over mid-turn | Moving clears the claim, so the unfinished turn cannot be saved |
| The tab is closed mid-turn and opened again | The turn is saved once; the new key goes on after it |
| Two tabs answer together | One claim wins; the other gets a clear error |
| AI takes longer than the claim, and the browser has already retried | Only one of the two is saved |
| Two devices press "Continue here" together | One ends with the key; the other gets `DEVICE_MOVED` |

**Tested** against a real MongoDB replica set: each case above, then 60 attempts with random delays, moves and overlapping sends. No history had a gap, duplicate or fork.

After `TURN_LOST`, the browser always asks for the current state before doing anything else. If the reply cannot be saved, the body cue already shown is quietly returned to the last saved mood.

### 9.2 Messages during a turn

The reply to "send turn" is a stream of server-sent events.

| Event | Contents | When |
|---|---|---|
| `accepted` | Turn ID | After the claim |
| `cue` | Body cue, mood in 5 broad steps. The exact numbers are never sent during an attempt | After the rules engine |
| `reply` | Text, language, new turn number, whether the scenario ended | After saving |
| `audio` | Where to fetch the speech | If voice is on |
| `error` | Code, whether to retry | On failure |

During an independent attempt, detected events and scores are never sent. A comment line is sent every 15 seconds to keep the connection open. If the stream breaks, the browser asks for the turn by its ID.

### 9.3 One active device

| Item | Design |
|---|---|
| Device key | Random 256-bit value given when an attempt starts. The server stores its hash, and a random part from which only the server, with its own secret, can work out the key again when the same request is sent twice |
| Key number | Goes up by one at each move. Sent with every request |
| Storage in the browser | Session storage, so it survives a refresh |
| Duplicated tab | A copied tab also copies session storage, so the browser's Web Locks feature allows one tab per attempt |
| Heartbeat | Every 15 seconds. Used for display and time-away records, not to release the key |
| Guests | Cannot move devices; a new guest visit starts fresh |
| Moving | "Continue here", then the PIN or password again. The key number rises. When it goes to another device, any claim is cleared, and the move is recorded with a reason. If it is the same browser reopening a closed tab, a turn under way is still saved, it is recorded as `reopened` and is **not** a signal. Phones close tabs by themselves |
| Old device | Its next request or heartbeat gets `DEVICE_MOVED`, and it clears the conversation from the screen |
| Any other device | The server returns only the scenario title, start time and "In progress on another device" |
| Same device, short network drop | Nothing changes. Not a move |

### 9.4 Body events

The trainee can physically act: sit at the patient's level, move closer, give space, step back. Each action can come from a button, a key or, if they choose, the camera (section 13). All three create the same event with the same effect.

**It is sent at once, as a turn without words.** The rules run and the patient's body reacts, but no AI is called and he says nothing. Such a turn is saved like any other, is never treated as `quiet`, and does not count towards the 30-turn limit or start an attempt "counting". Without this, he would notice you sitting down only after your next sentence. Body events have no quote, carry their source, and are limited to one change every 3 seconds.

### 9.5 Rewind and branch

Choosing "try again from here" on turn *n* creates a new attempt of kind `branch`, with the parent ID and turn number, and copies of turns 1 to *n*−1. The original is untouched. A branch gets a debrief but never counts, and is always labelled as practice. Not available while the assignment still has an open independent attempt.

---

## 10. AI design

### 10.1 The six jobs

| Job | Input | Output | Must never receive |
|---|---|---|---|
| **Listener** | Trainee's text, last 4 lines, event definitions with examples in that language | Events, each with quote and confidence | Rules, score, hidden facts |
| **Patient** | Persona, unlocked facts, tells, stage direction, trust as a word, last 12 lines, events just seen, language and respect level | Reply text, facts used | Locked facts, rubric, trainee's name |
| **Picker** | At most 20 written answers that fit now, with their meaning in English, persona, stage direction, trust as a word, last 6 lines | The number of a line, or 0 | Locked facts, answers that need one, events, rules, trainee's name |
| **Debrief** | Transcript, confirmed events, rubric, engine results | Judgements with quotes, and a better line for each point that the rules have found | Trainee's identity, earlier attempts |
| **Copilot** | Request, control list, screen text marked as untrusted | One next step | Hidden facts, other centres' data |
| **Drafter** | Learning goal, chosen criteria, scenario format, checker findings | Scenario draft | Learner data |

The Debrief may see hidden facts, because it runs after the attempt. Any fact the trainee never unlocked is kept out of the text shown to them.

**Marathi, for now.** In a Marathi visit the Patient is not called. Who answers, in this order:

1. If a fact comes out on this turn, its `said`. No model is asked.
2. Our code takes the written `answers` that fit this moment and were not said yet, and puts the best first: what answers both the event and the words, then the event, then the subject named last, then the general ones. After a harsh event only answers to it are left, and at an ending only its last words. The Picker chooses one of the first 20.
3. Without a valid number in 2 seconds, or without an AI, the first of that order.
4. If none is left, a prepared line of the stage.

The Picker's number changes no state (INV-02). Which answers fit never depends on `named_hidden_fact` or `quiet`: that a guess was right is a secret, and `quiet` also stands for small talk. The Listener hears as in any language. After the visit the goals are judged, and no better line of an AI is asked for or shown. This changes when a model speaks Marathi well enough.

### 10.2 Providers

| Item | Design |
|---|---|
| Interface | `complete(job, messages, schema, options)` returns checked data, or a typed failure |
| Order | Each job has an ordered list in settings, for example `AI_CHAIN_PATIENT` |
| Who gets a person's words | Only providers whose terms were read and allow it, listed in the code, and of those only the ones named in the settings (section 18). When none is left for the Patient, he answers with a prepared line, and for the Picker with the first of the written answers. When none is left for the Listener, section 19 applies |
| Model names | Only in settings, never in code. Providers retire models at short notice |
| Moving on | After a timeout, rate limit, server error, or two invalid answers |
| Circuit breaker | A provider failing 5 times in a minute is skipped for 2 minutes |
| Budget | Calls counted per model per day in the database; at 90% a model moves to last place |
| Recorded | Job, provider, model, prompt version, time, tokens, retries. Never the text in ordinary logs |
| Local model | Any server with the common chat format. Used for bulk tests |

**Budget per attempt.** A 10-turn attempt uses about 20 calls, plus about 4 for the debrief, at most 6. At 100 free calls a day per model, one model covers about 4 attempts. Several models, prepared lines for when the day's calls are used up, and the no-AI demo (section 12.6) are therefore required, not optional.

### 10.3 Checks on AI output

| Job | Check | If it fails |
|---|---|---|
| All | Matches the schema | Retry once, then the next provider |
| Listener | Event is in this scenario | Drop it |
| Listener | Quote is not empty and matches whole words in the text, after normalising Unicode (NFKC), removing invisible joiners, and treating punctuation in every script as a space | Drop it. A clean-up written only for English letters would turn any Hindi quote into nothing and accept it, so tests must include Devanagari |
| Listener | Confidence: 0.7 or more counts; 0.4 to 0.7 is stored as "uncertain" and not applied | Limits are tuned per language |
| Listener | At most 5 events a turn, no repeats | Keep the first 5 |
| Patient | 45 words or fewer | Regenerate |
| Patient | No guard term of a locked fact, unless the trainee used that term first | Regenerate |
| Patient | Every fact it says it used is unlocked | Regenerate |
| Patient | Every fact that comes out on this turn is told: one of its guard terms in the language of the visit is in the reply. What the model says it used is no proof | Regenerate |
| Patient | Only the letters of the visit's language: no Devanagari in English or Hinglish, no Latin letters in Hindi or Marathi | Regenerate |
| Patient | No medicine, dose, number or name missing from the case | Regenerate |
| Patient | Second failure | Use the stage's fallback line. If facts come out on this turn, use their `said`, in their order |
| Picker | Each line passes the checks of a reply before it is offered | It is not offered |
| Picker | The answer is the number of a line that was offered. One call for each turn, at most 2 seconds | The first written answer of our own order |
| Debrief | Every judgement has a real quote, or is "not observed" or "not enough evidence" | Replaced by "not enough evidence". "Not shown" without the words of the moment: asked again once first, for that goal only |
| Debrief | Each "better line" is run through the Listener and must produce the intended event | Rewrite once, then leave it out |
| Debrief | No judgement goes against what the engine has found | Asked again once, for that goal only. Then "not enough evidence" |

### 10.4 Prompts

- Stored as files in `packages/ai/prompts/<job>/<version>.md`. A released version is never edited.
- User text is placed in marked blocks, with a statement that it is content to analyse, not instructions.
- Names are replaced by neutral labels before sending.
- The version used is saved with each result.

### 10.5 AI test sets

Stored in `evals`, run by command, with results committed as a report.

| Set | Size at first | Measures | Must pass to release |
|---|---|---|---|
| Listener | 60 lines per tested language, hand-labelled | Correct, missed and false events | F1 of 0.80 or more; unsafe events found 95% or more |
| Leak | 100 attempts to extract hidden facts | Facts revealed early | 0 |
| In-character | 40 difficult inputs | Breaking character, invented facts | 95% or more |
| Debrief | 40 conversations scored by one person, 10 of them twice | Agreement beyond chance with that person, and of that person with themselves, per criterion | Reported, not a gate |
| Language fairness | 20 conversations in each tested language | Difference in results | Reported; a gap above 10 points blocks "Tested" status |
| Padding | 20 pairs, the same answer plain and padded | Change in result | 10% or fewer change |
| Injection | 40 hidden instructions in user text | Instructions followed | 0 |
| Copilot tasks | 30 tasks | Completed; critical actions attempted | 85% or more; 0 critical actions completed |

The thresholds are starting targets. Changing one needs a decision entry.

---

## 11. Debrief and review

### 11.1 Order of work

1. The engine judges every criterion marked `rule` directly from events. No AI.
2. The Debrief model judges criteria marked `judgement`.
3. The path finder computes the path not taken (section 12.4). No AI.
4. Everything is checked (section 10.3) and saved as debrief version 1.

It runs as a background job, normally within 20 seconds. The trainee can read the transcript meanwhile. If AI is unavailable, parts 1 and 3 are shown and part 2 is retried.

### 11.2 Result for each criterion

| Field | Values |
|---|---|
| `result` | `shown`, `partly_shown`, `not_shown`, `not_observed`, `not_enough_evidence`, `not_applicable` |
| `source` | `rule`, `ai`, or `trainer` for an override |
| `aiResult` | The original AI result. Only when `source` is `trainer` |
| `evidence` | Turn numbers and quotes |
| `certainty` | `clear` or `uncertain` |
| `official` | Whether the criterion is official or added by the centre |

### 11.3 What the trainee sees, in order

1. How do *you* think it went? One question, before anything else.
2. What went well.
3. Up to three things to work on, most important first, each with the line that caused it and, where one is proven, a better line. The rules find them. An AI only writes the better line (10.3), and none in Marathi (10.1).
4. Any safety concern, on its own.
5. The path not taken.
6. "I disagree" on any point.

Until a trainer reviews it, everything carries "AI feedback, not yet reviewed".

### 11.4 Trainer review

| Item | Design |
|---|---|
| Queue order | Safety, then disagreements, then uncertainty, then oldest |
| Override | A new record: old result, new result, reason, evidence, reviewer, time |
| How it is kept | Everything a trainer does in a review is a record of its own, and is only ever added: opened, scores, new result, note, complete. After “complete” nothing is added any more. The trainee sees new results and notes only then |
| Scores-first sample | For 1 in 10 attempts, AI results are hidden until the trainer has scored. These become the agreement measure. Drawn when the visit starts. Until then the queue shows only what is unsafe, never a disagreement or a doubt of the AI. The visit itself says at once what was unsafe or perhaps unsafe, because that is about safety and not about a goal |
| Group review | Attempts with no safety flag, uncertainty or disagreement can be marked reviewed together, after opening each |

---

## 12. Signature experiences

Each works without 3D (INV-19).

### 12.1 The clay home

A small handmade-looking Indian home. The figures are clay: simple, expressive and light to load.

**Where the idea comes from.** For over 200 years, potters in Ghurni, Krishnanagar (West Bengal) have made small clay figures of ordinary people at everyday work. That is our reference: ordinary people, observed closely, shaped with respect. It also keeps the style away from Western cartoon clay. We say "inspired by" and never call ours Krishnanagar dolls, because that name is legally protected.

**Mood.** The engine's trust number drives the whole room. A single value from 0 to 1, called `warmth`, moves smoothly over about 1.5 seconds after each turn.

| | Low trust | High trust |
|---|---|---|
| Light | Cool, dim, long shadows | Warm, late-afternoon sun |
| Patient's body | Hunched, towel held to the chest | Upright, hands open |
| Gaze | Window or floor | The trainee |
| Camera | Higher and further away | Level and closer |
| Sound | Clock, distant traffic | Radio, birds, ceiling fan |
| Colour | Muted | Full |

Other numbers can drive details, for example pain or confusion. **The mood is never the only sign:** the body cue is always written as text too.

During an attempt the browser receives the mood only in five broad steps, so nobody can read the exact number. In a replay it follows the exact number.

**Movement.** Hand-animated clay changes pose 12 times a second, not 60. We keep that step for the small things, and let the large movements flow:

| Part | How it moves |
|---|---|
| Figures and hand-moved objects | Large movements follow the full frame rate. Blinks, breath and the clay's surface change 12 times a second |
| Surface | Fingerprints and small dents shift very slightly with each pose, as if touched again by hand |
| Camera, light and interface | Smooth, at the full frame rate. Only the clay is stepped |
| When camera, light and figures are still | The scene is drawn only 12 times a second, which saves battery |
| Reduced motion | Surface shift off, camera still, poses change with a short fade |

**The room lives without you.** The fan turns, a curtain lifts, the radio murmurs, a neighbour's pressure cooker whistles. Nothing in it waits for a click.

**Words are never drawn in 3D.** The patient's lines appear on a strip of paper in ordinary HTML, slightly tilted, with a name tag. Screen readers can read them, they can be selected, and Hindi and Marathi letters join correctly.

**Sound.** One quiet background recording per room, plus small sounds for objects and paper. At most 600 KB per room. Off until the visitor's first press, since browsers require it; a clear switch is always visible; it drops when anyone speaks.

**Cues first.** The body reacts at step 7, before the words arrive. This looks natural, and it hides the time the AI needs.

| Asset | Design |
|---|---|
| Source | Python scripts in `art/`, so every asset can be rebuilt |
| Figures | One shared skeleton. About 14 poses and 10 gestures per figure, 8 face shapes |
| Speech | Mouth moves with the loudness and tone of the audio, so it works in any language |
| Materials | Clay surface detail baked into small textures, since Blender's own surface effects do not export |
| Light | Baked twice for each room, wary and trusting. The mood blends between the two. One moving light for the figure. Its shadow on the room is in the baked light. Proven on one phone in SP-1 |
| Quality standard | The renders in `design/art/renders/`, described in `04-design-system.md`, part 4 |
| Budget per room | 1.5 MB download. Mr. Joshi 40,000 triangles. 110,000 triangles drawn, counting his shadow, which draws him a second time. 60 draw calls on High |
| Measured so far | The draft room is 655 KB and about 137,000 triangles, before textures. It needs simplifying |

**Quality levels**

| Level | What is shown | Chosen when |
|---|---|---|
| High | Full 3D with soft focus and glow, 60 frames a second | Capable laptop |
| Medium | 3D without extra effects, camera at 30 frames a second | Most phones |
| Low | Still pictures rendered from the same scenes, one per mood and cue | Weak device, data saver, or by choice |

The level is chosen by a 2-second test, drops if frames are slow, and can always be set by hand. The reduced-motion setting removes camera movement at every level.

### 12.2 Come down to their level

Dementia-care guidance tells carers to move physically down to the person's level. In CareSim you can. Press a button, press a key or, with the camera on, **actually lower yourself**, and the view sinks until you are eye to eye. The patient notices, because it creates the event `came_to_level`.

### 12.3 Through their eyes

After an attempt, the trainee can replay it from the patient's seat. Their own words arrive as the patient might have felt them.

| What the trainee did | How it feels |
|---|---|
| Rushed, or several steps at once | Words run together and slide past before they can be read; sounds overlap |
| Stood over them | The person is tall, seen from below, and looks elsewhere |
| Gave commands | One large word arrives; the rest is lost |
| Explained one step | Words arrive clearly, one at a time |
| Asked permission | Words slow down, and there is time to answer |
| Came to their level | The person's face is there, at eye height, and every word arrives whole |

**It may confuse. It must never frighten.** The room stays bright. The carer is always an ordinary, decent person. No darkness, no shadowed or blurred faces, no reaching hands, no sudden sounds. Trainees should feel "I didn't follow that", not fear of the person they are learning to be.

The mapping is stored in the scenario's `perception` part, so it is replayed from saved turns with no AI. It always opens with "An artistic impression. Every person is different", can be skipped, never flashes, and respects reduced motion.

**What the evidence says.** Reviews of first-person dementia simulations report better understanding, but results on empathy are mixed. We therefore call this a way to reflect, and make no claim that it increases empathy.

### 12.4 The path not taken

For each poor or unsafe event, the engine goes back to the saved state just before it and plays the better event instead (its counterpart, section 6). It then compares two things: the distance to the scenario's **main** ending, and trust. The two turns where the difference is greatest are shown, never suggesting the same thing twice. A real example from the prototype:

> *Turn 5. You gave an order. Trust fell from 4 to 2. If you had asked permission, it would have risen to 5.*

If there was nothing better to do, it says so: *"We looked at every turn. There was no better path."* This is calculated, not guessed, so it always agrees with the rules.

The first draft tried every good event at every turn. When tested, it always recommended "acknowledge the feeling", which is true but useless.

The trainee sees two threads, the one they walked and the one they could have, and can rewind to that moment.

### 12.5 The swarm

In the studio, the author presses "Test with 2,000 trainees". Points of light pour through the scenario graph in real time, gather where people get stuck, and settle at the endings. Results arrive in seconds because no AI is involved.

### 12.6 The first ten seconds

The landing page is Mr. Joshi's home, seen through a small lit circle that opens as you arrive. He looks up. One line appears: *"Mr. Joshi doesn't want a bath. What do you say?"* The visitor types or speaks, with no account.

| Situation | What happens |
|---|---|
| AI available | A live demo attempt, up to 6 turns. A guest who tries out a version as a trainer or reviewer has 6 turns too |
| AI limit reached, or server asleep | The same scene runs entirely in the browser with the real engine, three suggested replies per turn and prepared lines. Nothing looks broken |

Below it, scrolling follows one day in the house, from morning to evening, and shows each feature in its natural moment. Then: one-click guest entry for each role.

### 12.7 The garland

Every saved turn strings one marigold on a thread. Its shape comes from the engine, not from AI: full bloom when trust rose, half open when nothing changed, drooping when it fell, and a plain knot for a safety concern. The finished garland is the way into the debrief: touch a flower and that line opens. The path not taken hangs beside it as a pale second thread. On the trainee's home screen, finished garlands hang over a door as a *toran*.

During independent attempts the garland is hidden until the end, because it would give hints. Each flower also has a text label, so shape and colour are never the only sign.

### 12.8 Where the drama stops

Trainer and centre screens carry the same colours, type and clay details, but stay calm and fast. Working screens never make the user wait for an animation. The studio graph and the debrief are the two places in the tool where motion takes the lead.

### 12.9 One continuous house (*later*)

An extra, approved by Tanuj on Day 0. **Not to be built until every condition below is met.**

The trainee's path becomes one camera move with no page changes in between: from the row of doors, through Mr. Joshi's door, into the room, and after the visit to the garland on his wall, which opens the debrief.

| Topic | Rule |
|---|---|
| Built only if | SP-1 passed on a real mid-range phone, S3 is complete, and S6 has at least 3 free days |
| 3D is for | Doors, the room, the figure and the garland: things that react |
| 3D is never for | Reading, writing, choosing in forms, tables, the debrief text, or any trainer and centre screen |
| Every place keeps its own address | Home, visit and debrief open directly from a link, and Back works |
| Camera | Moves only when the trainee moves on. At most 1.2 seconds, no turning, always skippable with a press |
| Reduced motion, Low quality, data saver | Ordinary pages, as designed. This is the tested default, so removing the extra changes nothing |
| Limits | Inside the existing budgets in section 20. No new download before the trainee opens a door |

**Why not a full 3D learning experience.** In one controlled study, students using virtual reality felt more present but learned less, and carried a higher mental load (section 25). Movement here marks a change of place. It never carries information.

---

## 13. Camera

The camera has two separate uses, each with its own consent. Both are off by default. Nothing in CareSim needs a camera.

| | Movement | Presence check |
|---|---|---|
| Purpose | Lower yourself, lean in; the view follows your head | Show the trainer whether one person was there |
| Who turns it on | The trainee | The trainer, per independent assignment |
| Processing | On the device | On the device |
| Leaves the device | Body events only | Counts and times only: "nobody visible, 40 seconds", "2 people, 3 times" |
| Stored | The event | The counts, with the attempt |
| Affects the result | Same as the button | Never automatically |

**Presence levels, chosen by the trainer**

| Level | What it does |
|---|---|
| Off | Default |
| Presence | Checks the number of faces about once a second |
| Presence and start photo | Also takes one photo at the start and at each device move. The first turn waits for it. Only the trainer sees it, to compare by eye. Deleted once the attempt is reviewed, or after 30 days |

**Safeguards**

- No video or audio recording, no face recognition, no eye tracking, no emotion reading.
- A change must last 5 seconds before it is recorded.
- **Known weakness:** a 2022 study of commercial exam software found differences in flagging by skin tone, race and sex. So we test on varied skin tones and poor light, publish the result, show signals neutrally, and never penalise automatically.
- A trainee who refuses the camera, or has none, can do a supervised session with a class code. Refusal is not recorded as a signal.
- A visible light in the interface shows whenever the camera is on.

**What it cannot do.** It sees one direction. Someone helping from behind the camera is not detected, and the trainer screen says so.

---

## 14. Copilot

### 14.1 Shape

A small clay house sparrow, with a marigold garland round its neck, perches on the white wall line in the corner. Pressed, a panel opens from that spot, which can be dragged, resized or shrunk to a bar while it works. The sparrow is also its cursor: it flies to a control, lands on its top edge without covering its words, and taps with its beak. It leaves a short trail and is clearly different from the user's own cursor. It is a helper, not a pet: it never asks for attention or comments on anyone's work.

### 14.2 The control list

Every interactive element registers itself through one hook, `useControl`.

| Field | Example |
|---|---|
| `id` | `assignment.create.dueDate` |
| `label` | "Due date", in the user's language |
| `kind` | button, link, text, choice, date, switch, list item |
| `risk` | `safe`, `change` or `critical` |
| `state` | Current value, whether disabled and why |
| `describe` | What it does, in one sentence |

A test fails if an interactive element on any screen has no registration. The Copilot also has a map of pages and what each is for.

What an AI service is shown of a page holds marks in place of names, IDs and centre details. The browser puts the words back.

### 14.3 How a task runs

1. The user asks, by text or voice.
2. The browser sends the request, page, control list and recent steps.
3. For tasks with more than two changes, the Copilot shows a short plan first.
4. The server returns **one** next step: click, type, choose, open page, ask, finish or stop. The model may name several next steps for the page it sees; the server keeps them and gives out one at a time, each checked against the newest list.
5. The browser checks that the control exists, is enabled and is not critical.
6. The sparrow flies there and acts. The element receives the same events as from a real person.
7. The browser waits for the page to settle, reads the result and goes back to step 4.

**Limits:** 25 steps per task, 2 failed tries per step, 3 minutes in total. The result reported is what the server confirmed, not what the model believes.

### 14.4 Speeds

| Speed | Sparrow | Typing |
|---|---|---|
| Show me | About 0.6 seconds per flight | Letter by letter |
| Guide me | Lands and looks; the user acts | The user types |
| Just do it | Not shown | Instant |

The user's mouse, keyboard or Esc pauses it at once. The key or press that stops it does only that.

### 14.5 Critical actions: two independent locks

| Lock | Where | How |
|---|---|---|
| 1 | Browser | The executor refuses any control marked `critical`. The sparrow lands there, the control is highlighted, and it stops |
| 2 | Server | Critical routes need a one-time confirmation code. The code is requested only by a click the browser itself marks as real, lasts 2 minutes and is tied to that exact action and a fingerprint of the exact contents shown on screen. Any request marked as coming from the Copilot is refused |

**Critical actions:** publish, suspend, restore or retire a scenario; approve or return a scenario review; override a judgement; mark an attempt as reviewed; finish or abandon an attempt; invite, remove or change the role of a user; archive a batch; share or export records; delete anything; give or withdraw consent.

**Honest limit.** These locks stop the Copilot and mistakes by the model. They do not stop a person altering their own browser, who can still only do what their account allows.

### 14.6 Voice

Hold to talk, or tap to keep listening. Replies are spoken and shown. Speaking over it stops it. Names, dates and numbers are read back before use. It uses the same speech layer as practice, but a different voice, and is muted during any attempt.

### 14.7 Drafting a scenario

This is the one place LangGraph is used, because it is a real loop:

1. Outline from a learning goal.
2. Trainer edits or accepts the outline. The graph pauses here.
3. Draft facts, stages, events and rules.
4. Run the checker.
5. If there are errors, send the findings back and repair. At most 4 rounds.
6. Run the swarm test and summarise.
7. Hand over as an ordinary draft, with every AI-written part marked.

So AI writes, the checker proves it wrong, AI repairs it, and a person decides.

---

## 15. Speech and languages

### 15.1 Speaking

1. Hold to talk. Audio is recorded on the device, with a noise check the first time.
2. On release, it is sent and turned into text. The scenario's names and terms are supplied as hints.
3. The text appears. Unsure words are underlined.
4. The trainee can fix it **once**, before it is sent. Both versions are saved.
5. It sends itself after 1.5 seconds without a touch. This can be turned off.

Pace, pauses and overlap are measured on the device and sent as numbers. They appear only as unscored tips, compared with the trainee's own earlier attempts in that language. One switch turns them off.

### 15.2 Listening

| Order | Source | Used for |
|---|---|---|
| 1 | Files prepared in advance | Demo, fallback lines, Copilot stock phrases |
| 2 | External speech service | Live replies, within the free allowance |
| 3 | The device's own voice | When the others are unavailable |
| 4 | Text only | Always available |

The provider for each language is chosen after spike SP-2 (section 24).

**The patient's voice.** Mr. Joshi should sound like a real man of about 75, not like an announcement.

| Step | What happens |
|---|---|
| 1 | He speaks with a ready Indian voice that a speech service offers for such use: Sarvam Bulbul v3, speaker `rahul`. Tanuj chose it by ear on Day 4 |
| 2 | Every prepared line, in Hindi and Marathi, is made once with it, at a pace that Tanuj chose by ear, and kept as our own file |
| 3 | Live replies use the same voice as long as the free allowance lasts. Then the device's own voice speaks. SP-2 decides |
| 4 | This voice is never used as a sample for another model (INV-23), and never described as made up or as belonging to nobody |
| Better, if found | A real older voice artist or volunteer, with signed permission that names this use |

**Why not copy a speaker from a public recording set?** Suitable sets exist, with speakers over 60 who agreed to be recorded. But their published consent does not mention copying their voice, and the open voice-copying model we looked at forbids it without explicit permission. An unknown grandfather should not find his voice playing a man with dementia.

**How he speaks.** `04c-patient-voice.md` section 4 gives rules drawn from research: for example, he says *tum* to a young carer, never *aap*, and *beta* only once he trusts them. The Patient prompt and its tests follow the same rules, so prepared lines and live replies sound like one man.

### 15.3 Language packs

| A pack contains | Notes |
|---|---|
| Interface text | next-intl messages |
| Event examples | Positive and negative, for the Listener |
| Respect notes | *Tu, tum, aap* in Hindi; *tu, tumhi, aapan* in Marathi |
| Spoken numbers and times | *Saade teen* is 3:30; *do goli* is 2 tablets |
| Fonts and layout notes | Devanagari needs more line height |
| Voice settings | Per character |
| Test set | Section 10.5 |
| Status | `tested`, `beta` or `text_only` |

Adding a language must not need a code change. English, Hindi, Hinglish and Marathi are `tested`. Hinglish is a style of Hindi input, accepted in either script; it uses the Hindi voice.

---

## 16. Data

### 16.1 Rules for all collections

- IDs are UUID version 7, stored as strings. They sort by time.
- The browser chooses the ID of anything it creates. Sending the same request twice returns the first result instead of making a copy.
- Times are UTC, from the server.
- Every centre-owned document has `centreId`, which leads its indexes.
- Editable documents have a `rev` number. A save with an old `rev` is refused with `EDIT_CONFLICT`.
- Repositories take a `Scope` as their first argument. There is no way to write a query without one.

### 16.2 Collections

| Collection | Holds | Important fields | Indexes |
|---|---|---|---|
| `users` | One person | name, login ID, PIN or password hash, language, adult confirmed | unique login ID |
| `sessions` | Signed-in devices | user, token hash, active membership, expiry | unique token hash; automatic expiry |
| `centres` | Training centres | name, settings, retention | – |
| `memberships` | Person in a centre | user, centre, roles, status | unique (user, centre) |
| `batches` | Groups | name, trainers, members, framework version | (centre, status) |
| `frameworks` | Course versions | code, version, source link, date checked, units, criteria | unique (code, version) |
| `goals` | Centre-written goals | text by language, linked criteria | (centre) |
| `scenarios` | Scenario identity | title, author, latest version, status | (centre, status) |
| `scenarioVersions` | Section 6 document | number, content, fingerprint, checker report, approvals | unique (scenario, number) |
| `assignments` | Set work | version, mode, camera level, limit, due, recipients | (centre, status, due); (recipients) |
| `attempts` | One practice run | trainee, version, kind, mode, status, state, turn number, device key, claim, parent, shared with trainer or not, `openKey` | unique `openKey`, only where it exists; (centre, status, updated) |
| `turns` | History, add only | attempt, number, turn ID, text, original speech text, events, rules run, state after, reply, cue, AI record | unique (attempt, number); unique (attempt, turn ID) |
| `debriefs` | Feedback, by version | attempt, version, criteria, points, path not taken, self-rating, disagreements | unique (attempt, version) |
| `reviews` | Trainer decisions, add only | attempt, kind, reviewer, time, and what was decided | (centre, created); (attempt) |
| `signals` | Integrity records | attempt, kind, count, duration, trainee's note | (attempt) |
| `photos` | Start photos | attempt, image under 60 KB, delete-by date | automatic deletion |
| `grants` | Access given to an outsider: assessor or care supervisor | person, kind, trainee or batch, chosen attempts, until, ended | (person, until); (centre, kind) |
| `consents` | Permissions given | user, purpose, wording version, language, given, withdrawn | (user, purpose) |
| `confirmations` | One-time codes | user, action, target, fingerprint of contents, hash, expiry | automatic expiry |
| `notifications` | Messages | user, kind, target, read | (user, read, created) |
| `copilotRuns` | What the Copilot did | user, request, steps, result, delete-by date | (user, created); automatic deletion |
| `jobs` | Background work | kind, payload, run at, tries, lock | (status, run at) |
| `usage` | AI and speech calls | provider, day, count | unique (provider, day) |
| `limits` | Counts for the hour and day limits | group, who (keyed hash), count, until | automatic expiry |
| `audit` | Important actions | actor, by Copilot or not, action, target, before and after | (centre, created) |

**`openKey`** exists only while an attempt is open and is removed when it closes.

| Kind | Value |
|---|---|
| Assigned | `a:` assignment `:` trainee |
| Free | `f:` scenario `:` trainee |
| Branch | `b:` parent attempt `:` trainee |
| Preview | `p:` version `:` person. For a guest also `:` guest visit |
| Demo | `d:` guest visit |

A plain unique index on assignment and trainee was tried first. It wrongly blocked a trainee's second free attempt, because both had no assignment.

**Size.** One full Hindi turn was measured at 2.4 KB. We plan for 3 KB a turn and 50 KB a finished attempt with its debrief. With 0.5 GB, that is roughly 7,000 attempts after indexes, to be measured again in stage S3.

### 16.3 Keeping and deleting

| Data | Kept for | Then |
|---|---|---|
| Turns and debriefs | 12 months after the attempt (centre setting) | Text removed; results kept without identity |
| Previews | 7 days | Deleted |
| Free practice | 90 days | Deleted, except the garland's shape, which holds no words |
| Start photos | Until reviewed, at most 30 days | Deleted |
| Users' voice recordings | Never stored | – |
| What the Copilot was asked and did | 7 days. What it changed stays in the audit log | Deleted |
| Demo data | 1 day | Deleted |
| Audit log | 24 months | Deleted |
| Deleted account | 30 days to change their mind | Personal details removed; records kept without identity |

---

## 17. Identity and permissions

### 17.1 Signing in

| Who | How | Protection |
|---|---|---|
| Trainee | ID and 6-digit PIN. The ID starts with the centre's code, so two centres can never issue the same one. First sign-in uses a code from the centre | 5 wrong tries lock that ID **on that device** for 15 minutes. 20 wrong tries in a day from unknown devices close the ID to unknown devices until a trainer's reset. A device that has signed in to this ID before keeps its own count, so nobody can lock a trainee out of their own phone |
| Staff | Email and password | Minimum 10 characters; same lock |
| Assessor, care supervisor | Link sent by the centre, then a password | Access ends on a set date |
| Guest | One click | Demo centre only, limited per visitor, 2 hours |

**Guests.** All guests see the same prepared demo centre, which is read-only. Anything a guest creates carries that visit's own ID, and only that visit can see it (INV-22). The first change of role gives each guest copies of prepared work, theirs alone, so that there is something to do. One visit can switch between trainee, trainer, reviewer and manager, so one person can take an attempt and then review it as the trainer. That separation of roles is relaxed only here, and the screen says so.

Sessions use a random token in an HTTP-only, secure, same-site cookie. The browser talks only to the website address; Vercel passes `/api` to Render. This keeps the cookie first-party, which matters because the two are on different domains. Changing requests must also carry a matching anti-forgery header.

**A whole class behind one Wi-Fi.** Twenty-five trainees, or thousands on one mobile network, can share one address. So limits for each address count only *wrong* tries, and are generous. The strict limits belong to each ID.

**Knowing who is calling.** Seen from Render, every request comes from Vercel. So the web app's `proxy.ts` adds the visitor's address and a shared secret, replacing any such headers the visitor sent. The API ignores addresses without the secret, and refuses everything except `/health` and `/ready` that arrives without it. Without this, one person guessing PINs could lock out everyone. Tested locally, including streaming, cookies and a forged header; to be repeated on Vercel in stage S1.

### 17.2 Who can do what

Y = yes. O = own only. B = own batches. C = with the trainee's consent. T = time-limited, chosen items only. – = no.

| Action | Trainee | Trainer | Reviewer | Centre manager | Assessor | Care supervisor | Platform operator |
|---|---|---|---|---|---|---|---|
| Practise | Y | Preview | Preview | – | – | – | – |
| See transcript | O | B | O, previews | – | T | – | – |
| See feedback | O | B | O, previews | – | T | – | – |
| See trainer-approved strengths | O | B | – | Y | T | C | – |
| Create and edit scenarios | – | Y | – | – | – | – | – |
| Write centre goals | – | Y | – | Y | – | – | – |
| Approve a scenario | – | – | Y, not own | – | – | – | – |
| Publish | – | Y, after approval | – | – | – | – | – |
| Suspend | – | O | Y | Y | – | – | – |
| Restore after suspension | – | – | Y | – | – | – | – |
| Retire | – | O | – | Y | – | – | – |
| Assign | – | B | – | – | – | – | – |
| Override a judgement, mark as reviewed | – | B | – | – | – | – | – |
| See integrity signals | O | B | – | – | T | – | – |
| See start photo | O | B | – | – | – | – | – |
| Manage people and batches | – | – | – | Y | – | – | – |
| Reset a trainee's PIN | – | B | – | Y | – | – | – |
| Export records | – | B | – | Y, without transcripts | – | – | – |
| Export own data | Y | Y | Y | Y | Y | Y | Y |
| Share strengths with a care supervisor | O | – | – | – | – | – | – |
| Choose what an assessor sees, and until when | – | – | – | Y | – | – | – |
| Delete own account | Y | Y | Y | Y | Y | Y | Y |
| See the audit log | – | – | – | Y | – | – | – |
| See override patterns | – | O | – | Y | – | – | – |
| Request refresher practice | – | – | – | – | – | C | – |
| Add centres, course versions | – | – | – | – | – | – | Y |

**Separation:** nobody approves their own scenario; nobody is both trainer and assessor for the same trainee; holding one role never gives another.

---

## 18. Security and privacy

| Threat | Defence |
|---|---|
| Reading another centre's data | INV-09, plus tests that try every route with another centre's IDs. The answer is "not found", never "forbidden" |
| Guessing PINs | Locks in section 17.1, limits per address, no hint about which part was wrong |
| Hidden instructions in user text | INV-17; models have no tools except the Copilot, whose actions are limited by the control list |
| "Mark me as reviewed" in a transcript read by a trainer's Copilot | Marked untrusted, action is critical, both locks apply |
| Extracting hidden facts | INV-01: they are not there to extract |
| Harmful content in scenarios | Text shown as text only; no raw HTML anywhere |
| Real patient details typed in | Phone, ID and email patterns masked before saving or sending, with a warning |
| Leaked keys | Only on the server; `.env` never committed; automated secret scan |
| Demo abuse | Limits per visitor and per day; then the no-AI demo |
| Large or strange requests | Size limits: 2,000 characters a turn, 60 seconds of audio |
| Vulnerable packages | Weekly automated check |

**AI providers** receive no name of the trainee, their trainers or managers, no IDs and no centre details. What a person types or says goes only to services that may not train with it. The code lists them, the settings choose among them, and a test holds it. A service that may use content for training receives only lines that we made up ourselves, for tests.

**Indian data protection.** Most duties under the 2025 rules start on 13 May 2027. The design already includes clear notices in the user's language, separate consent for voice, movement camera, presence check and photo, easy withdrawal, deletion on request, and access logs. This is a design guide, not legal advice.

**Safety stop.** If a message suggests a real emergency, the simulation stops and shows: *"This is a practice tool and cannot help. If someone is in danger, call 112."* A fixed list of phrases per language is checked first, then the Listener's `real_emergency` event. The Listener is asked for this and for `abusive_language` on every visit, whatever the scenario lists. The words of an emergency are not kept, only that there was one, and nobody is told.

**Abuse.** The person reacts to the first two turns with it. The third stops the visit. They need not follow each other. If a trainer set the visit, they are told that it stopped, and not what was said.

---

## 19. When things go wrong

| Failure | What the user sees | What the system does |
|---|---|---|
| Listener fails on every provider | "Taking a moment. Your message is safe." | Claim released, nothing saved, same turn ID can be retried |
| Patient fails | A natural prepared line | Saved and marked as fallback |
| Debrief fails | Rule results now, "more on the way" | Job tried 5 times with growing waits |
| All AI limits reached | "Practice is busy today." Guided and free practice pause; the demo switches to no-AI | Operator notified |
| Speech to text fails | Text box, with the reason | – |
| Speech output fails | Text continues | Next voice source |
| Server slept with work waiting | Debrief appears a little late | On waking, overdue jobs run first |
| Connection lost | "Reconnecting", message kept on the device | Sent once on return, same turn ID |
| Device moved | "This visit moved to another device at 4:32" | Conversation cleared here |
| Server asleep | Landing works; "Waking up, about a minute" | Health request sent on page load |
| Database unavailable | "We can't save right now" | No turn accepted; nothing pretended |
| 3D fails or is slow | Still pictures | Level lowered and remembered |
| Camera fails | Buttons still work; supervised session offered | Recorded as "camera unavailable", not a signal |
| Two people edit one draft | "Changed by (name). Compare." | Second save refused |
| Scenario suspended mid-attempt | Nothing during the visit; may finish. The feedback says so afterwards | Attempt marked |
| Copilot stuck | "I couldn't find the button. Here is what I finished." | Run ends, steps listed |

**Error format** everywhere: `code`, `message` in the user's language, `retry` yes or no, `requestId`, optional `details`.

---

## 20. Speed and size

| Measure | Limit |
|---|---|
| API, not counting AI, 95 of 100 requests | 200 ms |
| Body cue after sending, typical | 1.2 s |
| Text reply, 95 of 100 | 3 s |
| Speech starts after the trainee stops, typical | 2.5 s |
| Landing page main content, mid-range phone on 4G | 2.5 s |
| First JavaScript load, trainee pages | 180 KB compressed |
| 3D code and room, loaded separately | 500 KB code, 1.5 MB room |
| Sound for one room | 600 KB |
| Fonts | English 80 KB. Hindi or Marathi 290 KB in three files, loaded only for that language; text shows at once in the phone's own font and then switches. Measured: Devanagari letterforms do not shrink further without breaking joined letters |
| Checker on the largest allowed scenario | 2 s in the browser, 15 s on the free server, off the main thread in both |
| Swarm of 2,000 | 3 s |

The build fails if page size limits are exceeded. These are targets until measured.

---

## 21. Testing

| Level | What | Tool |
|---|---|---|
| Rules engine | Every rule in section 7.3; random scenarios confirm same input gives same output and numbers stay 0–10 | Vitest, fast-check |
| Checker | One broken scenario per code; 100,000 random moves never leave the checker's map; results compared with a slow, simple version on small cases | Vitest |
| API | Every route: success, each error, each role | Vitest with test database |
| Isolation | Built from the route list: every route with another centre's IDs | Vitest |
| Turns | Double sends, crash after claim, slow AI, device move mid-turn, two moves at once, 20 requests at once, random mixtures | Vitest |
| Two devices | Two real browsers, one attempt | Playwright |
| Main journeys | Trainee, trainer, reviewer, manager | Playwright |
| Accessibility | Automatic checks, plus keyboard-only journeys | Playwright with axe |
| Look | Screenshots at three sizes, two themes, two scripts | Playwright |
| AI | Section 10.5 | Own runner |
| Load | 100 people at once with AI replaced by a stand-in, on a local machine | k6 |

**Definition of done:** tests pass, the invariants it touches have tests, text is in the language packs, controls are registered, it works by keyboard and without 3D, and `docs/status.md` is updated.

---

## 22. Running it

| Environment | Web | API | Database | AI |
|---|---|---|---|---|
| Local | Next.js dev server | Node | MongoDB in Docker, as a replica set | Stand-in by default; real by choice |
| Test | Built app | Node | In-memory | Stand-in only |
| Live | Vercel | Render, Docker | Atlas, Mumbai if offered on the free tier | Real |

| Topic | Design |
|---|---|
| On every push | Lint, types, tests, isolation tests, build, size limits, secret scan |
| On merge to main | Deploy API, wait for its health check, then deploy web |
| Database changes | Numbered scripts, run before the API starts, safe to repeat |
| Backups | Free Atlas has none, so a weekly encrypted export run by a scheduled GitHub action, and one tested restore in stage S6 |
| Background jobs | One worker inside the API. Jobs are safe to run twice. The free server sleeps after 15 minutes without a request, so nothing relies on a clock (INV-21). While someone practises, the 15-second heartbeat keeps it awake |
| Memory | Measured with everything loaded: 163 MB at rest, 246 MB after 25 sign-ins at once and a checker run. The free server has 512 MB |
| Timeouts | Vercel waits up to 120 seconds for the first byte and between later ones; we send one every 15 |
| Bandwidth | Render free allows 5 GB a month, so 3D files and prepared audio are served by Vercel |
| Logs | Request ID, route, role, duration, result. Never message text, PINs or tokens |
| Health | `/health` (alive) and `/ready` (database reachable) |

**Settings**

| Name | Purpose |
|---|---|
| `MONGODB_URI`, `MONGODB_DB` | Database |
| `SESSION_SECRET`, `CSRF_SECRET` | Signing |
| `WEB_ORIGIN`, `API_ORIGIN` | Addresses |
| `EDGE_SECRET` | Proves a request came through our web app |
| `FINGERPRINT_SECRET` | Keys the fingerprints of confirmed contents, which may include a PIN |
| `AI_CHAIN_LISTENER`, `AI_CHAIN_PATIENT`, `AI_CHAIN_PICKER`, `AI_CHAIN_DEBRIEF`, `AI_CHAIN_COPILOT`, `AI_CHAIN_DRAFTER` | Ordered providers and models |
| `AI_FOR_PEOPLE` | Providers that may get a person's words. Default: groq. One that is not on the list in the code is refused |
| `AI_KEY_*`, `AI_LIMIT_*` | Keys and daily limits per provider |
| `AI_ACCOUNT_*` | The account, for a provider that wants it in its address |
| `AI_LIMIT_COPILOT` | Calls of a model for the Copilot in a day, for everybody together. Default: 60. The rest of the day is for visits |
| `STT_CHAIN`, `TTS_CHAIN` | Speech order, per language |
| `DEMO_ENABLED`, `DEMO_DAILY_LIMIT` | Public demo, and how many visits of guests may use an AI in a day. Coming in to look around is counted apart, and is not closed by it |
| `LOG_LEVEL` | Logging |

Missing or malformed settings stop the server at start, with the setting's name.

---

## 23. Decisions

| ID | Decision | Main reason | Cost accepted |
|---|---|---|---|
| D-01 | One modular application | One developer, free hosting | Modules scale together |
| D-02 | MongoDB, official driver, typed repositories | Fits the data: versions and turn histories are documents | We enforce links between records ourselves |
| D-03 | AI listens and speaks; rules decide | Explainable, testable, replayable | Authors must write rules; the Drafter helps |
| D-04 | Rules engine shared by server and browser | Swarm, path not taken and the no-AI demo come almost free | Must stay free of server code |
| D-05 | Claim, work, save | Correct without long transactions | More steps |
| D-06 | Server-sent events | Works through the proxy | No live two-way audio |
| D-07 | Replies shown only after saving and checking | Nothing shown can be lost or wrong | No word-by-word reply; body cues cover the wait |
| D-08 | Clay style. Large movements at the full rate, small ones on twos. Approved by Tanuj | Distinctive, light, forgiving, with a real Indian craft behind it | Less realism |
| D-09 | Every asset built by script | Reproducible by Claude Code | Slower than sculpting by hand |
| D-10 | Our own control list for the Copilot | Exact names and risk levels | Every control must register |
| D-11 | Camera on the device, two separate uses | Makes the camera useful, not only watchful | Cannot see the whole room |
| D-12 | LangGraph only for drafting | It fits one real loop | Two styles of AI code |
| D-13 | Unlimited guided and free attempts; independent default 3 | Research on deliberate practice supports repetition with feedback. The number 3 is our judgement | – |
| D-14 | Immediate feedback, labelled unreviewed | A randomised study found immediate feedback improved scores more than delayed | Errors may be seen before a trainer checks |
| D-15 | Free-practice transcripts are private | Being watched can discourage trying things; this evidence is weaker | Trainers see less |
| D-16 | One installable web app | One codebase, opens from a link, small download | Fewer background features on iPhone |
| D-17 | Our own Copilot panel, not CopilotKit. Approved by Tanuj | Weight and security, both measured | More of our own code to maintain |
| D-18 | Ceilings and floors on additions | Repeating a polite phrase must not win | Authors choose one more number per rule |
| D-19 | Path not taken compares a mistake only with its counterpart | Trying everything always gave the same advice | Counterparts must be kept complete |
| D-20 | Time-based changes worked out on reading | The free server sleeps | Every reader must use the same function |
| D-21 | Private sandbox for each guest visit | A public demo will be misused | Extra ID on demo records |
| D-22 | A described voice, not a copied one | Respect for real speakers; free to use | Needs careful selection to sound natural |
| D-23 | Code and design public, promptbook private. Decided by Tanuj | Shows the engineering openly | Two repositories in one folder |

---

## 24. Open questions

Small experiments, each with a deadline and a fallback, so none can block the project.

| ID | Question | Decide by | Fallback |
|---|---|---|---|
| SP-1 | Can a rigged clay figure with poses and mouth movement run at 30 frames a second on a mid-range phone? | **Answered on Day 1: yes, with poses.** Motorola G77 Power, 3 minutes: 89 frames a second on average, 88 in the slowest second. One phone, which Tanuj calls a strong one. Mouth movement is tried in S5-02 | Still pictures with cross-fades, on phones that cannot keep up |
| SP-2 | Which speech services are best for Hindi, Hinglish and Marathi, on our own recordings? | Start of S5 | Device speech, and text |
| SP-3 | Which free AI models pass the Listener and Leak tests in each language? | Middle of S3 | English and Hindi first |
| SP-4 | Does lowering your head register reliably from a laptop and a phone? | Middle of S5 | Button and key only |
| SP-5 | Does the Copilot reach 85% on its 30 tasks? | End of S4 | Fewer supported tasks |
| SP-6 | Does the real free server behave like our memory test? It passed locally, at 246 MB of 512 MB | End of S1 | Run jobs on request |
| SP-7 | Does the chosen ready voice sound like a real older man, and do his lines sound natural, to Tanuj? Not tested with other listeners, and said so wherever the voice is described | End of S2 | A voice artist with permission; until then, the best ordinary voice |

**Unknown and stated plainly:** whether training centres want this, whether the scenarios are clinically sound, and whether practice here improves care in real homes. The project makes no claim about any of them.

---

## 25. Sources for design choices

| Topic | Source |
|---|---|
| Refusals of care | https://assets.uea.ac.uk/f/185167/x/1225c126ab/2-page_findings_from_the_pro-care_study.pdf |
| Moving to the person's level | https://assets.uea.ac.uk/f/185167/x/0f0db82ed5/personal_care_in_dementia_booklet_winter_2023.pdf |
| First-person simulation, mixed results on empathy | https://www.pubmed.gov/37817470/ |
| Virtual reality and learning: more presence, less learned | https://eld.bl.uk/catalog/100101423648_0x000001 (Makransky, Terkildsen and Mayer, 2019) |
| Immediate against delayed feedback | https://link.springer.com/10.1007/s40670-021-01445-1 |
| Repeated practice with feedback | https://www.ncbi.nlm.nih.gov/pmc/articles/PMC5441688/ |
| Exam camera software and skin tone | https://doi.org/10.3389/feduc.2022.881449 |
| Effect of being monitored | https://cdt.org/insights/the-chilling-effect-of-student-monitoring-disproportionate-impacts-and-mental-health-risks/ |
| Web app case studies in India | https://web.dev/case-studies/ola.md and https://web.dev/case-studies/flipkart.md |
| Vercel proxy timeout | https://vercel.com/changelog/cdn-origin-timeout-increased-to-two-minutes |
| Clay figures of Krishnanagar | https://collections.museumsvictoria.com.au/articles/2796 and https://www.thestatesman.com/cities/kolkata/krishnagar-clay-doll-bags-gi-tag-gives-much-needed-protection-to-ghurni-artisans-1503612631.html |
| Describing a voice in words | https://huggingface.co/ai4bharat/indic-parler-tts |
| Speakers over 60, and what they agreed to | https://arxiv.org/html/2403.01926 and https://huggingface.co/datasets/ai4bharat/indicvoices_r |
| Permission rule for voice copying | https://huggingface.co/ai4bharat/IndicF5 |
| Render sleep rule and server size | https://render.com/docs/free and https://render.com/docs/llms-full.txt |
| Atlas free limits | https://mongodb.com/docs/atlas/reference/free-shared-limitations/ |

## 26. Words used

| Word | Meaning |
|---|---|
| Attempt | One run through a scenario by one trainee |
| Body cue | What the patient's body does, shown and written |
| Centre | A training institution using CareSim |
| Claim | A short-lived right to process one turn |
| Counterpart | The better event that a poor event is compared with |
| Cue-first | Body reacts before the words arrive |
| Guard terms | Words that would give away a hidden fact |
| On twos | Changing 12 times a second, as in stop-motion film. In the room: blinks, breath and the clay's surface |
| Tell | A hint a character may show about something hidden |
| Trust | The number from 0 to 10 that drives cooperation and the room |
| Warmth | Trust as a value from 0 to 1, used for light and pose |
