# Status

Newest first. Kept current at the end of every chapter. Plans use relative days; Day 0 is the day the design was approved.

## Now

**S3-02**, saving a turn, whatever happens. Done: S3-02.0, what S1-13 left over, and a time limit on every call to the database. It waits for the lead. Next: S3-02.1, attempts.

## Next

**S2-04**, the first three scenarios, beside it on a branch of its own. **S1-11**, part B, once the accounts are there: the image, the real deployment and what can only be measured there.

## Done

| Chapter | What works |
|---|---|
| S1-13 | In People, a manager corrects a name and moves a trainee to another batch. Archiving a batch needs a person's own press. Activity shows only what people changed. `pnpm operator` also helps the only manager of a centre who forgot the password. API contract and system design 1.8, screens 1.2. The rules engine and the scenario checker are joined to `main` |
| S2-02 | The scenario checker: it walks every situation a scenario can reach and names 19 kinds of holes, with the shortest way to each. The largest scenario takes under a second in the browser, while the page still scrolls. A second, slow and simple checker agrees with it, and so does one that the lead wrote. No screens yet; `/dev/checker` in development, and `pnpm --filter @caresim/tests run checker` tests it in a browser |
| S2-01 | The rules engine: the same words always have the same effect, and it can say why. It plays a turn by the eight steps of the design, finds quotes in every script, knows the shared events and their better ones, and replays a saved visit. No screens yet |
| S1-11, part A | Everything for the first deployment that needs no account: the API's image, the two workflows, `render.yaml` and the script for Render. A deployment starts by hand only, and a test fails if a paid plan is named. `pnpm operator` makes the platform's operator, and helps somebody whom no centre can. Archiving a batch asks first. Nothing is deployed yet |
| S1-10 | A centre manager signs in and lands on People. They paste a class, print the cards, make batches, change what people do, remove somebody and hand over their batches, change the settings, and read who changed what. Two managers who change the same thing see both and choose. A trainer gives a trainee a new code. No critical act is ever sent twice by itself |
| S1-09 | On a phone or a laptop, somebody goes from a printed code to their first page, signs in, changes their settings, PIN or password and centre, sees and ends their other devices, and reads messages. Every control is in one list with its risk, and a critical action needs a real press on the button of that very item. Loading, error and no internet on every page. Only English can be chosen until the others are ready. API contract 1.7. `pnpm test:e2e` runs the browser tests |
| S1-07 | By calling the API, everyone reads the official course: 130 criteria, word for word, each with its page in the PDF, and all compared with it by the lead. Trainers and managers write goals, always marked as the centre's own. Each of the five consents is given and taken back by itself, and counts from the next call. People read their messages, though no chapter sends one yet. A manager sees who changed what, but not who gave or took back a consent. API contract 1.6. No screens yet |
| S1-06 | By calling the API, a manager invites up to 60 people at once, changes roles, hands work over, gives new sign-in codes, and looks after batches and settings. A code from one centre never opens another. Searching Joshi finds जोशी. `pnpm seed` adds two demo centres. API contract 1.5. No screens yet |
| S1-12 | Mr. Joshi and his room in 3D at `/dev/room`, in development only, with a still version when 3D is missing or lost. On a Motorola G77 Power: 89 frames a second over 3 minutes. **S3-05 builds the moving room for phones**; stills are its Low level. `pnpm --filter @caresim/web run room` tests it in a browser, `… run phone` serves it to a phone. System design 1.7, design system 1.4 |
| S1-05 | People sign in with an ID and PIN or an email and password, use a first code once, change their PIN, switch centre and sign out other devices. Guessing is locked without locking people out. The web app passes `/api` on; the API refuses whatever skips it. Critical actions need a one-time code. API contract 1.3. No screens yet |
| S1-08 | The 23 components and the page pieces in React, in day and evening, with English words and the keys for Hindi, Hinglish and Marathi. `/dev/components` shows them all, in development only. Stored pictures, width checks and axe: `pnpm --filter @caresim/web run pictures` |
| S1-04 | The API server is built from the route list, with settings, safe logs, one error format and rate limits. No query can be written without the caller's centre. Database scripts, jobs, the audit log, and an isolation test that attacks each route once it is built |
| S1-03 | One checked list in `packages/contracts`: 128 routes, 31 shapes, errors, permissions and limits, API contract 1.1 and design 1.4. `pnpm dev` shows it at `/api/docs`. `pnpm check` also runs on GitHub. S1-02 was cut to that one file |
| S1-01 | `pnpm dev` starts the database, API and web app. `pnpm check` runs nine checks. Eleven packages, with a check on who imports whom |
| S0 | Product spec, system design 1.3, API contract 1.0 (128 routes), design system 1.2, 90 screens 1.0, `CLAUDE.md`, checks on who commits and what is pushed |

## Broken or postponed

| Item | Since | Plan |
|---|---|---|
| A rule cannot tell which hidden fact was named: the event carries its ID, but the contract has no condition for it. Naming one could unlock another | S2-01 | S2-04, with a contract change |
| `keepProven` checks only the quote. An AI could still raise `quiet`, a body event, `named_hidden_fact`, an event that is not in the scenario, or the same event several times | S2-01 | S3-04 |
| `playTurn` trusts that events from words went through `keepProven` | S2-01 | S3-02 |
| If the database falls silent in the middle of a transaction, it may hold what that touched for 60 to 90 s. The same change sent again is safe, but may hear "We can't save right now" until then. For a turn, the attempt itself could be held | S3-02.0 | S3-02.2 |
| `state.turn` counts movements without words too. The limit of 30 must count spoken turns | S2-01 | S3-02 |
| Rules that lead nowhere, and two things with one ID, come back beside the findings, without a code | S2-02 | CHK-20, S2-04 |
| An ending that no rule can reach has no code. If a rule leads to it, that rule is CHK-12 | S2-02 | CHK-21, S2-04 |
| A hidden fact without guard terms in a language is not reported, so CHK-11 cannot protect it there | S2-02 | CHK-22, S2-04 |
| CHK-11 does not look at the IDs that an author makes, and a hidden fact can be named again after he has told it | S2-02 | S2-03 |
| The checker's sentences are the design's, and name nothing. The screen shows friendlier ones, but only for three codes | S2-02 | S2-06, words from the lead |
| `checkInThread` sets no limit on how many run at once | S2-02 | S2-05 |
| The checker's time on the free server, on a phone and in other browsers is not measured | S2-02 | S1-11, part B, and with each screen's chapter |
| The API's image has never been built: Docker does not start on the laptop. What goes into it was collected and run without Docker | S1-11 | The first step of part B. Nothing is deployed before it was built and run |
| The deployment and the weekly run have never run on GitHub. The files fit their published schemas, and the script for Render passes against a stand-in | S1-11 | Part B |
| Ten wrong tries a minute, by anybody, keep the owner of a login from using a code or signing in from a new device for that minute | S1-05 | It stays. Devices the owner has used before have their own count |
| Node.js 22 gets no more fixes after April 2027 | S1-11 | S6-07 |
| "Keeping for less time: says how many visits will be removed, and when": the API gives neither. The page says what will be removed, without a number | S1-10 | With the first route that counts visits |
| "Close 2 assignments first" has no links yet: there are no pages for assignments | S1-10 | S3-01 |
| The sign-in cards and the box with a new code must be left out of the page text that the Copilot gets. Their controls are closed already | S1-10 | S4-01 |
| A chapter that writes a new kind of change to the log adds its sentence under `activity.did` in the language packs | S1-10 | Each chapter |
| Privacy cannot be shown again when its wording changes: nothing saves which version somebody has read | S1-09 | S6-03, with its own contract change |
| Names of people and IDs of messages and centres are in the control list, and names are in answers that the Copilot may ask for, such as Activity. AI services may not get them | S1-09, S1-13 | S4-01 |
| Whoever belongs to two centres and corrects their own name in one of them still reads the old one beside their role. The page cannot say why | S1-13 | Follows from the contract |
| Without internet, going to another page can show the browser's own page | S1-09 | S6-05 |
| The consent sentences are in English only | S1-07 | S5-03 |
| Taking back a consent must also end what it allowed: a supervisor's access to strengths, and a start photo that is still kept | S1-07 | S6-03, S5-04 |
| A database that was filled before S1-07 needs `pnpm seed` once more, or reading the course fails | S1-07 | Only local databases have this |
| A supervisor's read must ask for the trainee's consent to `share_strengths`, not the caller's | S1-07 | S6-03 |
| `createMessages` trusts its caller to name only people of the centre. The first chapter that sends a message adds an INV-09 test | S1-07 | S3-01 |
| A guest cannot mark a prepared message as read: the unread number stays | S1-07 | S3-11 |
| Audit entries older than 24 months are not removed yet | S1-07 | S6-05 |
| Archiving a batch looks at open assignments. Opening one at that same moment is not guarded yet, nor are visits still in progress | S1-06 | S3-01, S3-02 |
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
| No stand-in for AI in `pnpm dev` yet | S1-01 | S3-04 |
| Hidden facts must not reach the Copilot when a trainer opens it in the studio. No schema can stop that | S1-03 | S4-02 |
| `pnpm sizes` measures JavaScript only | S1-01 | 3D, sound and fonts with the chapters that add them |
| The moving room was tried on one phone, a strong one. A weaker phone is still to be tried | S1-12 | S3-05 |
| Wide screens: the still picture is cropped through his forehead, and at 640 x 360 the wall ends before the edge | S1-12 | S3-05, with the wide pictures |
| The folds at his left elbow look crumpled close up | S1-12 | S3-05 |
| The browser test of the room is not part of `pnpm check` | S1-12 | Run it after every change to `packages/scene` |
| Screens not yet seen in Hindi or Marathi, at 200% zoom, or with a screen reader | S0 | With each screen's chapter |
| One continuous house | S0 | Later. Conditions in design section 12.9 |

## Waiting for Tanuj

| Day | What |
|---|---|
| +8 | Free Vercel, Render and Atlas accounts |
| +9 | Hugging Face terms, then the voice script |
