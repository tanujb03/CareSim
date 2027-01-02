# CareSim: API Contract

| | |
|---|---|
| Document | 03, API Contract |
| Version | **1.29, locked** |
| Written | 23 December 2026 (Day 0) |
| Authority | Second only to `02-system-design.md`. Once locked, it changes the same way: here first, logged, then in code |
| As data | `03-api-routes.json` lists the same 129 routes. `packages/contracts/src/routes.ts` starts from it, and a test fails if the two ever differ |

**For AI agents.** Never invent a route, field or error code. If something is missing, stop and ask.

### Change log

| Version | Day | Change | Approved by |
|---|---|---|---|
| 1.0-rc1 | Day 0 | First full version | – |
| 1.0 | Day 0 | 20 corrections, listed in `02a-design-review.md` section 6. Locked after testing | Claude, delegated by Tanuj |
| 1.1 | Day 1 | Section 3: `theme` in Settings, `missedSomething` in Debrief, `factsNeverFound` in Evidence, and the original AI result beside a trainer's. Section 6 promised the last three, but no field carried them | Tanuj, with the lead |
| 1.2 | Day 1 | Sections 3 and 4.1: `sharedPhone`, optional when signing in and activating, and in Me. Section 2.1 shortens the session of someone who "chose shared phone", but nothing sent that choice | Tanuj |
| 1.3 | Day 1 | Section 8: a known device has its own count of sign-in tries, so a stranger cannot use up a trainee's. Section 7.2: `SIGN_IN_LOCKED` says how long each lock lasts, as in design 17.1. Section 4.2: `people.resetSecret` can answer `INVALID_STATE` | Tanuj, with the lead |
| 1.4 | Day 1 | Section 1: a day without a time is the day in India. In UTC, somebody who practises before 5:30 in the morning would be shown as last here the day before. The path of the route list, which is in `src` | Tanuj, with the lead |
| 1.5 | Day 1 | Section 4.1: what someone who holds an invitation can learn, and what `newSecret` is for someone who has a secret already. One login can belong to two centres, and a code from one must not open the other | Tanuj, with the lead |
| 1.6 | Day 1 | Section 3: `about` in Notification, because the screen Messages shows whose visit a message is about. Section 4.13: `audit.list` leaves out giving and withdrawing consent. That is the person's own matter, and they see it under Privacy. Section 4.1: `me.share` can answer `CONSENT_REQUIRED` | Tanuj, with the lead |
| 1.7 | Day 2 | Section 3: `secret` in Me. The page chose between PIN and password by the role, the server by the login, so a trainee whose login is an email could not change their password | Tanuj, with the lead |
| 1.8 | Day 2 | Section 4.2: new route `people.rename`; `batches.archive` is critical. Section 4.13: `audit.list` leaves out signing in | The lead, delegated by Tanuj |
| 1.9 | Day 2 | Section 4.4: one more condition in a scenario's rules, `names`. The event carries the fact's ID, but no rule could look at it, so naming one hidden fact could unlock another. Section 3: finding codes up to CHK-23. `people.rename`: an invitation gives no power over a stranger's own name | The lead, delegated by Tanuj |
| 1.10 | Day 3 | Section 5.1: `closed` in `reply`. The 30th turn closes a visit without an ending, and the page could not know | Agreed by the lead |
| 1.11 | Day 3 | Section 3: Version has `note`, `pausedBecause` and `findingsAre`, all optional. Both screens show what the author told the reviewer and why a scenario was paused, and nothing could. A page must not read "nothing found" at once as "checked" | Agreed by the lead |
| 1.12 | Day 4 | Section 3: Assignment has `scenarioId`, optional, for a trainer or manager only. A draft could not say which languages are ready. Section 4.5: update, open and reopen can answer `LANGUAGE_NOT_READY`, because a language can be switched off while a draft waits | Agreed by the lead |
| 1.13 | Day 3 | Sections 4.6 and 7.2: `attempts.move` can answer `DEVICE_MOVED`; `DEVICE_MOVED` says when. Two devices can ask at once; the screen Elsewhere shows the time. Section 3: AttemptView elsewhere has `sameBrowser`, when the visit was last held by this same sign-in. The page can then say Carry on | Agreed by the lead |
| 1.14 | Day 4 | Section 4.4: a fact in a scenario may have `namedBy`, optional, beside `guardTerms`. One list could not both keep a secret and notice that a trainee has named it | The lead and the coordinator, while Tanuj asked to go on without them |
| 1.15 | Day 4 | Section 4.4: a rule in a scenario may have `answeredBy`, optional. Two people are in the room, and the scenario decides who answers, not an AI. `reply` in TurnView has `by`, optional, because the page could not say who spoke. Section 5.1: `safetyStop` has a `kind`, because the two lead to different pages. TurnView has `wordsNotKept`: what somebody says in a real emergency is not kept, and only the trainee sees that there was one | Agreed by the lead |
| 1.16 | Day 8 | AttemptView also has `briefing`, `opening` and `scene`, which only AttemptStart had. New in it: `description`, what his body does in words; `hint`; and in `scene` the `people` with their names | After a refresh the room was empty. The page could not say what his body does before the first turn, who speaks, or give the first hint | Agreed by the lead |
| 1.16 | Day 8 | `AI_BUSY` of attempts.turn may have `details.usedUp` | “Practice is busy today” must be true. A service that only fails may be back in a minute | Agreed by the lead |
| 1.17 | Day 8 | Section 3, Scenario: each of `versions` has `mine`: true if the caller is a trainer and counts as the author of this version. They made it, or it is a draft and its author no longer works here | Only its author may send or throw away a version. The page knew the author of the scenario only, so whoever made version 2 of a colleague’s scenario could do neither | Agreed by the lead |
| 1.18 | Day 8 | Section 3. Assignment for a trainee: `people`, `practise`, `trainers`, `openAttemptId`. LibraryItem: `people`, `practise`. AttemptView: `ending`, only once the visit is over, and `trainers`, only for the trainee of a visit that was set | The pages before and after a visit say whom one meets, what there is to practise, who can read it, where one left off and how it ended. No answer gave any of it | Agreed by the lead |
| 1.19 | Day 8 | Section 4.6: attempts.pause may have `emergency`, optional. The visit is then stopped and uses no try. A visit that is over stays as it is. No reason is stored | “A real person needs help now” only paused the visit, and the page then says that it has stopped and uses no try | Agreed by the lead |
| 1.20 | Day 8 | Section 3, Debrief: a point has `title`, and `instead`, what to do in its place. Its `better` may be missing. What went well has its turn and its quote. A moment of `pathNotTaken` has its words, and how far the main ending was. `did` and `better` there only for events of the library. `nothingSaid`. Section 4.7: `debrief.selfRate` counts once, and a grant alone does not open the feedback | The screens show a heading and the line that caused it, and nothing carried them. A better line that does not work is left out (design 10.3). The ID of an author's own event can tell a hidden fact (INV-01) | Agreed by the lead, and by Tanuj |
| 1.21 | Day 8 | Section 4.4: the wording of a fact may have `said`, optional, in each language: what is said when the fact comes out and no reply of an AI can be used | Five of the eight secrets of our scenarios had no prepared line that tells them. The visit counted them as told, and nobody had said them | Agreed by the lead |
| 1.22 | Day 8 | Section 3. Version: `author`, and `wrote`, only if the caller wrote a part of it. Assignment: `paused`. Debrief, and so Evidence: `contentSuspended`, worked out on reading. Section 4.4: `versions.decide` needs the `rev` that was read, and answers `EDIT_CONFLICT` if the version has changed since. | A reviewer must see who wrote it, and that they may not approve it, before they press. They could approve words that they never saw, if the version was sent back, changed and sent again while their page was open. Nobody could see that a set visit is paused | Agreed by the lead |
| 1.23 | Day 8 | Section 3, AttemptView: `garland`, one flower for each turn, only once the visit is over | The page after a visit begins with the garland. `moodChange` counts broad steps, so a fall from 5 to 4 would look like no change beside “Trust fell from 5 to 4” | Agreed by the lead |
| 1.24 | Day 8 | Section 3. Evidence: `rev`, `visit`, `goals`, `scoresNeeded`, `scores`, `perhapsUnsafe`, `trust`, `garland`, `strengths`. `status` and `version` are missing where there is never feedback. An override of a goal that nobody had judged has `notJudged` in place of the first result. Debrief: a result from a trainer has its `reason`. Section 4.8: `review.override` and `review.complete` need the `rev` that was read, and answer `EDIT_CONFLICT` if a part was added since. `review.comment` may answer `INVALID_STATE`. A reason or a note that names a hidden fact the trainee never heard is refused | The page of a review shows whose visit it is, every goal, what was scored first, and something unsafe that was heard only uncertainly, and no answer carried them. Two trainers at once would not have noticed each other. The trainee reads reasons and notes, so one could give a secret away (INV-01) | Agreed by the lead |
| 1.25 | Day 8 | Section 3. QueueItem: `opened` and `scoresDiffer` | The page that marks several visits says which ones can be marked together, when each was opened, and why the others cannot, before anybody presses. No answer carried that | Agreed by the lead |
| 1.26 | Day 8 | Section 4.12. insight.batch: `visits`, how many wait and are reviewed. `trainees`: for each person in the batch how many set visits they have finished, and the last day of one. For a trainer of the batch, each goal in `missed` has `visits`: whose, and whether it is reviewed | The page of a batch shows these numbers, and every number there can be explained by opening something. No answer carried them. Free practice, stopped visits and previews are in none of them. A visit that waits for a trainer’s own scores is in no number of `missed` | Agreed by the lead |
| 1.27 | Day 9 | Section 7.2: `AI_BUSY` of the Copilot may have `details.until` | The Copilot has a limit for each day. A page that knows when it ends can say “tomorrow” and not “in a moment” | Agreed by the lead |
| 1.28 | Day 9 | Section 5.2: `ask` and `handover` carry `n`, which goes on counting as with a step | The same answer to two questions, one after the other, could not be told from one that was sent twice | Agreed by the lead |
| 1.29 | Day 10 | Section 4.4: a scenario may have `answers`, and its wording too. No trainee, no list and no visit, a guest's included, receives them, and a manager none that waits for a hidden fact. Section 3: finding codes up to CHK-24 | Design 1.31: written lines for a language that no model speaks well enough | Agreed by the lead |

---

## 1. Rules for every call

| Topic | Rule |
|---|---|
| Address | `/api/v1/…` on the web app's own address. Never call the API server directly |
| Format | JSON in UTF-8, except audio, photos and file downloads |
| Names | `camelCase`. Unknown fields in a request are refused, so typing mistakes are caught |
| IDs | UUID version 7. **The browser chooses the ID of what it creates.** The same request sent twice returns the first result |
| Times | A moment is UTC, for example `2026-12-23T13:34:00.000Z`. A day without a time, such as `lastSeen` or `due`, is the day in India (Asia/Kolkata), for example `2026-12-23`. Always the server's clock |
| Empty values | A missing field is left out. `null` means "remove this value", and only in `PATCH` |
| Lists | `limit` (25 unless given, at most 100) and `cursor`. Newest first unless stated |
| Languages | Wording for the reader comes in the person's language. Editors receive every language as Text |
| Editing | Send back the `rev` you read. If it is old: `EDIT_CONFLICT` |
| Deleting and state changes | Named actions with `POST`, such as `/publish`. There is no `DELETE` method, so nothing is removed by accident |
| Success | `200` with a body, `201` when something was created, `204` for "Nothing" |
| Caching | Everything is `no-store`, except the course framework |
| Compatibility | Adding an optional field is allowed in version 1. Anything else that breaks a client needs a new version |

---

## 2. Who is calling

### 2.1 Session

A random token in a cookie named `cs_session`: HTTP-only, secure, same-site `Lax`. It lasts 12 hours for staff, 30 days for a trainee's own phone, 12 hours if they chose "shared phone", and 2 hours for a guest.

A second cookie, `cs_device`, holds a random value that only recognises a browser. It lets the server tell a trainee's usual phone from a stranger's, so a stranger's wrong PINs cannot lock the trainee out.

### 2.2 Headers

| Header | When | Purpose |
|---|---|---|
| `X-Anti-Forgery` | Every call except `GET`, once signed in | Value from Me |
| `X-Device-Key`, `X-Device-No` | Routes marked **D** | Proves this is the active device |
| `X-Confirm` | Routes marked **C** | One-time code from a person's click |
| `X-Acting: copilot` | Whenever a call results from a Copilot step | Recorded in the audit log. Refused on **C** routes |
| `Origin` | Every call except `GET` | Must be the web app's own address. Protects signing in, where no anti-forgery value exists yet |
| `X-Request-Id` | Always returned; may be sent | Finds one call in the logs |
| `X-Caresim-Edge`, `X-Caresim-Visitor` | Added by the web app's server only | Design section 17.1. Removed if a browser sends them |

### 2.3 Active device

`POST /attempts` and `POST /attempts/:id/device` return `deviceKey` and `deviceNo`. The browser keeps them in session storage only. If either is wrong, the answer is `DEVICE_MOVED`, and the page clears the conversation.

### 2.4 Confirming a critical action

| Step | What happens |
|---|---|
| 1 | The person presses the button. The page checks that the browser marks the click as real |
| 2 | The page sends `POST /confirmations` with the route ID, the target's ID and `bodyHash`: the SHA-256 of the exact bytes it is about to send. For an empty body, the hash of nothing |
| 3 | The server returns a code. It works once, for 2 minutes, for this person, this route, this target and these exact contents |
| 4 | The page calls the critical route with `X-Confirm` |

For the person it is one click. If anything changes between seeing and sending, the code no longer fits.

- The fingerprint is stored only in a keyed form, because the contents can include a PIN.
- **Never send a critical call again automatically.** If the answer is lost, fetch the item and look at its state. One-time codes for new people are shown once; if that answer is lost, reset them.

### 2.5 Limits on every answer

The server works out the centre from the session, never from the request. A route's `scope` then narrows it further.

| Scope | Can reach |
|---|---|
| `public` | No session needed |
| `self` | The caller's own things |
| `batch` | Batches the caller trains, or belongs to. A centre manager reaches every batch in the centre |
| `centre` | The active centre |
| `attempt` | One attempt, if it is yours, you train its batch, or a grant covers it now |
| `platform` | Shared things. Changing them needs the operator role |

---

## 3. Shapes

Only the fields that matter to a caller. Exact limits live in the Zod schemas.

| Shape | Contents |
|---|---|
| **Page of X** | `items`, `next` (empty at the end) |
| **Text** | Wording by language, for example `{ "en": "…", "hi": "…" }`. English is always present |
| **Session** | Me, and the cookie is set |
| **Me** | `id`, `name`, `kind`: person or guest, `memberships` (`id`, centre name, `roles`), `active` membership, `settings`, `allowed` (route IDs this role may call), `needsConsent`, `antiForgery`, `unread`, `sharedPhone`: yes or no, `secret`: pin or password, absent for a guest, `deletesOn` if leaving. For a guest also `demoScenarioId` |
| **Settings** | `language`, `sceneLevel`: auto, high, medium or low; `theme`: auto, day or evening; `motion`: full or reduced; `sound`, `autoSend`, `voiceTips`, `copilotSpeed` |
| **Consent** | `purpose`: voice, movement_camera, presence_check, start_photo or share_strengths; `wordingVersion`, `text`, `given`, `withdrawn` |
| **Centre** | `id`, `rev`, `name`, `code`, `languages`, `keepMonths`: 3 to 24, `trainersPublishDirectly`, `independentLimit` |
| **Person** | `id`, `rev`, `name`, `login` or `email`, `roles`, `batches`, `status`: invited, active or removed; `lastSeen` (day only) |
| **Batch** | `id`, `rev`, `name`, `framework`, `trainers`, `memberCount`, `status` |
| **Grant** | `id`, `kind`: assessor or supervisor, `person`, `scope`, `until`, `ended` |
| **Framework** | `id`, `code`, `version`, `sourceUrl`, `checkedOn`, `units` with `criteria` |
| **Goal** | `id`, `rev`, `text`, `criterionIds`, `active`, `addedByCentre`: always true |
| **Scenario** | `id`, `title`, `author`, `safetyCritical`, `versions` (`n`, `status`, `updated`, `mine`), `live`: published version |
| **Version** | `id`, `scenarioId`, `n`, `rev`, `status`, `content`, `author`: who made this version, `wrote`: only if the caller wrote a part of it, `fingerprint`, `findings`, `findingsAre`: quick or full (quick ones were found without walking, and say nothing about the rest), `decisions`, `note`: what the author told the reviewer, `pausedBecause`, `languages` with their approval |
| **CheckReport** | `ok`, `findings` (`code`, `level`, `place`, `message`, `path`: shortest list of events), `size`, `ignored`, `ms`, `engine`. Finding codes go up to CHK-24 |
| **DraftRun** | `id`, `status`: outlining, waiting, writing, repairing, done, stopped or failed; `outline`, `round`: 1 to 4, `findings`, `version` |
| **LibraryItem** | `scenarioId`, `title`, `briefing`, `contentNote`, `languages`, `open`: yes or no, `whyClosed`, `myBest`: ending kind, `people` and `practise` as in Assignment |
| **AssignmentSettings** | `batchId`, `recipientIds` or everyone, `mode`: guided or independent, `languages`, `inputs`: text, voice or both, `due`, `limit`, `camera`: off, presence or presence_photo; `supervised`, `hints`, `exceptions` (`traineeId`, `due`, `limit`) |
| **Assignment** | `id`, `rev`, `status`, scenario title and `version`, AssignmentSettings, `paused`: only if its scenario is paused now, never why, for a trainer or manager also `scenarioId`, for a trainee also `briefing`, `contentNote`, `attemptsLeft`, `myStatus`, `people` (`name`, `age`), `practise`: the centre's own goals in the scenario, as texts, `trainers`: the names of who trains the batch now, `openAttemptId`: their own open visit, and what will be recorded, **before** they start |
| **AttemptStart** | AttemptView, `deviceKey`, `deviceNo` |
| **AttemptView** | `id`, `kind`, `mode`, `status`, `n`, `language`, `mood`: 1 to 5, `cue`, `description`: what his body does, in words, `nudge`, `hint`: only for the trainee while the visit goes on, `spokenTurns`, `briefing`, `opening` (`text`, `cue`, `audioUrl`): the first line, which no turn holds, `scene`: which `room` and `figures`, and the `people` (`id`, `name`), `turns` (TurnView), `endedAs`, `ending`: how it ended, in the scenario's own words, only once the visit is over, `garland`: one flower for each turn, as in AttemptSummary, and missing while the visit goes on, `trainers`: as in Assignment, only for the trainee, on a visit that was set. **On any other device only:** `id`, `title`, `startedAt`, `elsewhere`: true, and `sameBrowser`: true if the visit was last held by this same sign-in |
| **AttemptSummary** | `id`, `kind`, `title`, `status`, `started`, `garland`: list of bloom, half, droop or knot; `reviewed`, `shared` |
| **TurnInput** | `turnId`, `n`: the last turn number seen, `text`: up to 2,000 characters, `heard`: speech before correction, `input`: text or voice, `body`: up to 3 of `event`, `source`; `voice`: `ms`, `pauses`, `wordsPerMinute`, `overlaps`. **`text`, `body` or both, never neither** |
| **TurnView** | `turnId`, `n`, `at`, `text`, `wordsNotKept`: yes, if it sounded like a real emergency, and for the trainee alone, `body`, `cue`, `reply` (`text`, `language`, `audioUrl`, `by`: the character who says it, only when the scenario has more than one), `hint`, `nudge` (`afterMs`, `cue`, `description`): what his body does if nothing is said for a while. After the attempt also `events`, `moodChange`, `because` |
| **Debrief** | `status`: preparing, ready or partial; `version`, `selfRating`, `contentSuspended`: only if its scenario is paused now, `nothingSaid`: only if nobody said a word, `wentWell` (up to 3: `turn`, `text`, `quote` if it was said), `points` (up to 3: `id`, `turn`, `title`, `quote`, `why`, `instead`: what to do in its place, `better`: a line to say, only if it is proven to work), `safety` (`turn`, `text`, `quote`), `criteria` (design section 11.2, with `aiResult` and `reason` when a trainer changed it), `missedSomething`: yes or no, `pathNotTaken` (up to 2 moments, or `nothingBetter`. A moment: `turn`, `didText`, `betterText`, `trustBefore`, `trustAfter`, `trustCould`, `stepsAfter` and `stepsCould`: the good steps to the main ending, left out if there is no way to it. `did` and `better` are the IDs, only for events of the library), `tips`, `disagreements`, `reviewed`, `trainerNotes` |
| **QueueItem** | `attemptId`, trainee, scenario, `flags`: safety, disagreement or uncertain; `scoresFirst`, `waitingSince`, `opened`: when the caller opened it, missing also if something was added since; `scoresDiffer`: only if what was scored first is not what the results say |
| **Evidence** | Everything in Debrief, all TurnView fields, `rev`: goes up with each part that is added to the results; `visit` (`trainee`, `title`, `kind`, `mode`, `language`, `status`, `started`, and for the trainer `nth`, `tries`, `freeTries`: how many earlier free tries of the same scenario); `goals`: every goal with `criterionId`, `text`, `official`, for an assessor without one whose words name a hidden fact never told; `scoresNeeded`: only while the trainer has to score first, and then nothing here says what the AI thinks; `scores` (`results`, `by`, `at`); `factsNeverFound`, `perhapsUnsafe` (something unsafe that was heard only uncertainly: `turn`, `text`, `quote`) and `trust` (`turn`, `before`, `after`): for the trainer only, never a trainee or an assessor; `garland`: missing for a visit that stopped; `strengths`; `overrides` (AI result, or `notJudged` if there was none, trainer result, `reason`, who, when), `comments`, `signalCount`, `versions`: scenario, engine, prompts and models. `status` and `version` are missing where there is never feedback, because the visit stopped or was given up |
| **Signal** | `id`, `kind`: device_move, pasted, away, long_reply, speech_changed, similar_answers, nobody_visible or several_people; `count`, `ms`, `turn`, `note` |
| **CopilotScreen** | `page`, `controls` (design section 14.2, at most 150), `text`: visible text, always treated as untrusted, `language` |
| **CopilotRun** | `id`, `request`, `status`: working, asking, waiting_for_person, done or stopped; `steps` (`n`, `did`, `result`), `summary` |
| **Notification** | `id`, `kind`, `text`, `about`: optional, such as whose visit it is, in the reader's language; `link`, `at`, `read` |
| **AuditEntry** | `id`, `at`, `actor`, `byCopilot`, `action`, `target`, `before`, `after`. Never conversation text |

---

## 4. Routes

**Reading the tables**

| Mark | Meaning |
|---|---|
| **C** | Critical. Needs a person's confirmation; the Copilot may only prepare it |
| **N** | The Copilot may never use it |
| **D** | Needs the active device headers |
| **A** | Written to the audit log |
| **G** | Closed to guests |

A route without **C** or **N** is open to the Copilot, within the person's own permissions. Paths leave out `/api/v1`. "Errors" lists only those beyond the common ones in section 7.1.

### 4.1 Signing in and account

No route reveals whether an ID or email exists, with one exception. Someone who holds a valid, open invitation for a login can learn from `auth.activate` whether that login already has a secret. Their wrong tries count towards the locks.

In `auth.activate`, `newSecret` is the **existing** secret for someone who has one: the code accepts the invitation, and the secret stays as it is. It is a new one for someone who never had a secret, after a reset, and when the centre that ended the old secret invites them again.

| Route | Who | Send | Get back | Errors | Marks |
|---|---|---|---|---|---|
| **auth.signIn**<br>`POST /auth/sign-in` | public | `login`, `secret`, `sharedPhone` if it is one | Session | `BAD_CREDENTIALS`, `SIGN_IN_LOCKED` | **N** **A** |
| **auth.activate**<br>`POST /auth/activate` | public | `login`, `code`, `newSecret`, `adultConfirmed`, `sharedPhone` if it is one | Session | `CODE_INVALID` | **N** **A** |
| **auth.guest**<br>`POST /auth/guest` | public | – | Session | `DEMO_LIMIT` | **N** |
| **auth.signOut**<br>`POST /auth/sign-out` | signed in | – | Nothing | – | **N** |
| **me.get**<br>`GET /me` | signed in | – | Me | – | – |
| **me.update**<br>`PATCH /me` | signed in | Any of Settings | Me | `LANGUAGE_NOT_READY` | – |
| **me.switch**<br>`POST /me/membership` | signed in | `membershipId`, or `role` for a guest | Me | – | – |
| **me.changeSecret**<br>`POST /me/secret` | signed in | `current`, `next` | Nothing. Other devices are signed out | `BAD_CREDENTIALS` | **N** **A** **G** |
| **me.sessions**<br>`GET /me/sessions` | signed in | – | List of device, last seen, this one or not | – | **N** |
| **me.endSession**<br>`POST /me/sessions/:id/end` | signed in | – | Nothing | – | **N** **A** |
| **me.confirm**<br>`POST /confirmations` | signed in | `route`, `path`, `bodyHash` | `code`, `expiresAt` | – | **N** |
| **me.consents**<br>`GET /me/consents` | signed in | – | List of Consent, with current wording | – | – |
| **me.giveConsent**<br>`POST /me/consents` | signed in | `purpose`, `wordingVersion`, `language` | Consent | – | **C** **A** |
| **me.withdrawConsent**<br>`POST /me/consents/:purpose/withdraw` | signed in | – | Consent, and what stops working | – | **C** **A** |
| **me.shares**<br>`GET /me/shares` | trainee | – | Who can see my strengths, until when; and `canShareWith`: the centre's care supervisors | – | – |
| **me.share**<br>`POST /me/shares` | trainee | `id`, `supervisorId`, `until` (at most 6 months) | Grant | `CONSENT_REQUIRED` | **C** **A** **G** |
| **me.endShare**<br>`POST /me/shares/:id/end` | trainee | – | Grant | – | **A** **G** |
| **me.export**<br>`POST /me/export` | signed in | – | One ZIP file with everything held about me | – | **C** **A** **G** |
| **me.delete**<br>`POST /me/deletion` | signed in | `secret` | `deletesOn`, 30 days ahead | `BAD_CREDENTIALS`, `HAS_OPEN_WORK` | **C** **A** **G** |
| **me.cancelDelete**<br>`POST /me/deletion/cancel` | signed in | – | Me | `INVALID_STATE` | **N** **A** **G** |

### 4.2 Centres, people and batches

| Route | Who | Send | Get back | Errors | Marks |
|---|---|---|---|---|---|
| **centres.list**<br>`GET /centres` | operator | – | Page of Centre | – | – |
| **centres.create**<br>`POST /centres` | operator | `id`, `name`, `code`, `languages`, first manager's `email` | Centre, one-time link | `ID_IN_USE` | **C** **A** |
| **centres.managerLink**<br>`POST /centres/:id/manager-link` | operator | `email` | New one-time link, if the first was lost or old | `INVALID_STATE` | **C** **A** |
| **centre.get**<br>`GET /centre` | trainer, reviewer, manager | – | Centre | – | – |
| **centre.update**<br>`PATCH /centre` | manager | `rev`, any of Centre settings | Centre | `EDIT_CONFLICT` | **A** **G** |
| **people.list**<br>`GET /people` | trainer, manager | `q`, `role`, `batchId`, `status` | Page of Person. A trainer sees own batches only | – | – |
| **people.get**<br>`GET /people/:id` | trainer, manager | – | Person | – | – |
| **people.invite**<br>`POST /people` | manager | `people`: 1 to 60 of `id`, `name`, `roles`, `email` (staff), `batchId` | For each: Person, one-time code or link, shown once | `ID_IN_USE`, `EMAIL_IN_USE` | **C** **A** **G** |
| **people.setRoles**<br>`PUT /people/:id/roles` | manager | `rev`, `roles` | Person | `EDIT_CONFLICT`, `LAST_MANAGER` | **C** **A** **G** |
| **people.rename**<br>`PATCH /people/:id` | manager | `rev`, `name` | Person | `EDIT_CONFLICT` | **N** **A** **G** |
| **people.remove**<br>`POST /people/:id/remove` | manager | `handOverTo` for a trainer | Person | `HAS_OPEN_WORK`, `LAST_MANAGER` | **C** **A** **G** |
| **people.resetSecret**<br>`POST /people/:id/reset` | trainer, manager | – | One-time code, shown once. Signs out all devices | `INVALID_STATE` | **N** **A** **G** |
| **batches.list**<br>`GET /batches` | trainer, manager | `status` | Page of Batch | – | – |
| **batches.create**<br>`POST /batches` | manager | `id`, `name`, `frameworkId`, `trainerIds`, `memberIds` | Batch | `ID_IN_USE` | **A** |
| **batches.get**<br>`GET /batches/:id` | trainer, manager | – | Batch with its people | – | – |
| **batches.update**<br>`PATCH /batches/:id` | manager | `rev`, any of the fields above | Batch | `EDIT_CONFLICT` | **A** |
| **batches.archive**<br>`POST /batches/:id/archive` | manager | – | Batch | `HAS_OPEN_WORK` | **C** **A** **G** |
| **grants.list**<br>`GET /grants` | manager | – | Page of Grant | – | – |
| **grants.create**<br>`POST /grants` | manager | `id`, `assessorId`, `attemptIds` (1 to 50), `until` (at most 90 days) | Grant | `SEPARATION_OF_DUTY` | **C** **A** **G** |
| **grants.end**<br>`POST /grants/:id/end` | manager | – | Grant | – | **A** **G** |

### 4.3 Course framework

Official criteria are never edited or generated here.

| Route | Who | Send | Get back | Errors | Marks |
|---|---|---|---|---|---|
| **frameworks.list**<br>`GET /frameworks` | signed in | – | List of `id`, `code`, `version`, source link, date checked | – | – |
| **frameworks.get**<br>`GET /frameworks/:id` | signed in | – | Framework with units and criteria | – | – |
| **frameworks.create**<br>`POST /frameworks` | operator | Framework | Framework | `ID_IN_USE` | **A** |
| **goals.list**<br>`GET /goals` | trainer, reviewer, manager | – | List of Goal | – | – |
| **goals.create**<br>`POST /goals` | trainer, manager | `id`, `text`, `criterionIds` | Goal, always marked "added by centre" | `ID_IN_USE` | **A** |
| **goals.update**<br>`PATCH /goals/:id` | trainer, manager | `rev`, `text`, `criterionIds`, `active` | Goal. Published versions keep the old wording | `EDIT_CONFLICT` | **A** |
| **coverage.get**<br>`GET /coverage` | trainer, reviewer, manager | `frameworkId` | For each criterion: published scenarios that can show it | – | – |

### 4.4 Scenario studio

`:n` is the version number. Content follows section 6 of the design document. One more condition, `names` with the ID of a hidden fact. True only for the event `named_hidden_fact` about that fact. A fact may have `namedBy`: the words in each language that count as naming it. Without it, `guardTerms` counts for that too. The wording of a fact may have `said`: what is said when it comes out and no reply of an AI can be used. Until then it is as secret as the fact. A rule may have `answeredBy`, the ID of the character who answers when it has run. `answers`, if there are any: `id` and optional `stages`, `to`, `not`, `needs`, `lacks`, `ending`, `general` and `broad`, as section 6 of the design explains them. Their wording has `say`, `words`, `about` and `meaning`. Only the routes of this section give them out: to a manager without those that have `needs` or `lacks`.

| Route | Who | Send | Get back | Errors | Marks |
|---|---|---|---|---|---|
| **scenarios.list**<br>`GET /scenarios` | trainer, reviewer, manager | `status`, `criterionId`, `q` | Page of Scenario | – | – |
| **scenarios.create**<br>`POST /scenarios` | trainer | `id`, `title`, optional `copyFrom` version | Scenario with draft 1 | `ID_IN_USE` | **A** |
| **scenarios.get**<br>`GET /scenarios/:id` | trainer, reviewer, manager | – | Scenario with its versions | – | – |
| **versions.create**<br>`POST /scenarios/:id/versions` | trainer | `from`: a version number | Version, `draft` | `INVALID_STATE` | **A** |
| **versions.get**<br>`GET /scenarios/:id/versions/:n` | trainer, reviewer, manager | – | Version. A manager gets everything except hidden facts | – | – |
| **versions.compare**<br>`GET /scenarios/:id/versions/:n/changes` | trainer, reviewer, manager | `since`: a version number | List of changes in plain words | – | – |
| **versions.save**<br>`PUT /scenarios/:id/versions/:n` | trainer | `rev`, `content` | Version, with quick findings | `EDIT_CONFLICT`, `INVALID_STATE` | – |
| **versions.check**<br>`POST /scenarios/:id/versions/:n/check` | trainer, reviewer | – | CheckReport | – | – |
| **versions.submit**<br>`POST /scenarios/:id/versions/:n/submit` | trainer | `note` | Version: `in_review`, or `approved` where the centre allows it | `CHECKER_FAILED`, `INVALID_STATE` | **A** |
| **versions.decide**<br>`POST /scenarios/:id/versions/:n/decision` | reviewer | `rev` of what was read, `decision`: approve or return, `reason`, `languages` approved | Version | `EDIT_CONFLICT`, `SEPARATION_OF_DUTY`, `INVALID_STATE` | **C** **A** |
| **versions.publish**<br>`POST /scenarios/:id/versions/:n/publish` | trainer | – | Version, `published`, with its fingerprint | `CHECKER_FAILED`, `INVALID_STATE` | **C** **A** |
| **versions.suspend**<br>`POST /scenarios/:id/versions/:n/suspend` | trainer, reviewer, manager | `reason` | Version | `INVALID_STATE` | **C** **A** |
| **versions.restore**<br>`POST /scenarios/:id/versions/:n/restore` | reviewer | `reason` | Version | `SEPARATION_OF_DUTY`, `INVALID_STATE` | **C** **A** |
| **versions.retire**<br>`POST /scenarios/:id/versions/:n/retire` | trainer, manager | – | Version | `HAS_OPEN_WORK`, `INVALID_STATE` | **C** **A** |
| **versions.discard**<br>`POST /scenarios/:id/versions/:n/discard` | trainer | – | Nothing. Only a draft that was never approved | `INVALID_STATE` | **C** **A** |
| **drafting.start**<br>`POST /scenarios/:id/drafting` | trainer | `id`, `goal`, `criterionIds`, `languages`, `setting` | DraftRun | `AI_BUSY` | **A** |
| **drafting.get**<br>`GET /drafting/:id` | trainer | – | DraftRun. Ask every 2 seconds while it works | – | – |
| **drafting.answer**<br>`POST /drafting/:id/answer` | trainer | `outline`, edited or accepted | DraftRun | `INVALID_STATE`, `AI_BUSY` | – |
| **drafting.stop**<br>`POST /drafting/:id/stop` | trainer | – | DraftRun | `INVALID_STATE` | – |

### 4.5 Assignments

A trainer reaches only their own batches.

| Route | Who | Send | Get back | Errors | Marks |
|---|---|---|---|---|---|
| **assignments.list**<br>`GET /assignments` | trainee, trainer, manager | `status`, `batchId` | Page of Assignment. A trainee sees their own | – | – |
| **assignments.create**<br>`POST /assignments` | trainer | `id`, `scenarioId`, `version`, AssignmentSettings | Assignment, `draft` | `ID_IN_USE`, `INVALID_STATE`, `LANGUAGE_NOT_READY` | **A** |
| **assignments.get**<br>`GET /assignments/:id` | trainee, trainer, manager | – | Assignment | – | – |
| **assignments.update**<br>`PATCH /assignments/:id` | trainer | `rev`, any setting while `draft`. Once open: only a later `due`, a higher `limit`, or `exceptions` | Assignment | `EDIT_CONFLICT`, `INVALID_STATE`, `LANGUAGE_NOT_READY` | **A** |
| **assignments.open**<br>`POST /assignments/:id/open` | trainer | – | Assignment, `open`. Trainees are notified | `INVALID_STATE`, `LANGUAGE_NOT_READY` | **A** |
| **assignments.close**<br>`POST /assignments/:id/close` | trainer | – | Assignment, `closed` | `INVALID_STATE` | **A** |
| **assignments.reopen**<br>`POST /assignments/:id/reopen` | trainer | `due` | Assignment, `open` | `INVALID_STATE`, `LANGUAGE_NOT_READY` | **A** |
| **assignments.progress**<br>`GET /assignments/:id/progress` | trainer, manager | – | For each trainee: not started, open, done, late or reviewed, and `attemptIds` of counted attempts. No content | – | – |
| **assignments.classCode**<br>`POST /assignments/:id/class-code` | trainer | – | `code`, valid 3 hours. An older code stops working | `INVALID_STATE` | **A** |

### 4.6 Practice

Routes marked **D** need the device headers from section 2.3. A trainee's own attempts only.

| Route | Who | Send | Get back | Errors | Marks |
|---|---|---|---|---|---|
| **library.list**<br>`GET /library` | trainee, trainer, reviewer | `language`, `criterionId` | Page of LibraryItem | – | – |
| **attempts.start**<br>`POST /attempts` | trainee, trainer, reviewer | `id`, `kind`, `language`, one of `assignmentId`, `scenarioId` or `versionId`; `classCode` if supervised | AttemptStart | `ID_IN_USE`, `ATTEMPT_OPEN`, `ATTEMPT_LIMIT`, `PRACTICE_CLOSED`, `ASSIGNMENT_CLOSED`, `SCENARIO_SUSPENDED`, `CONSENT_REQUIRED`, `CLASS_CODE_INVALID`, `DEMO_LIMIT` | **N** |
| **attempts.list**<br>`GET /attempts` | trainee, trainer, reviewer | `kind`, `scenarioId`, `status` | Page of AttemptSummary, own only | – | – |
| **attempts.get**<br>`GET /attempts/:id` | trainee, trainer, reviewer | – | AttemptView. Only a stub on any other device | – | – |
| **attempts.turn**<br>`POST /attempts/:id/turns` | trainee, trainer, reviewer | TurnInput | Stream (section 5) | `TURN_IN_PROGRESS`, `TURN_OUT_OF_ORDER`, `TURN_LOST`, `DEVICE_MOVED`, `INVALID_STATE`, `PHOTO_NEEDED`, `AI_BUSY` | **N** **D** |
| **attempts.savedTurn**<br>`GET /attempts/:id/turns/:turnId` | trainee, trainer, reviewer | – | TurnView, or `TURN_IN_PROGRESS` | `TURN_IN_PROGRESS`, `DEVICE_MOVED` | **N** **D** |
| **attempts.heartbeat**<br>`POST /attempts/:id/heartbeat` | trainee, trainer, reviewer | `visible`: yes or no | `status`, `n` | `DEVICE_MOVED` | **N** **D** |
| **attempts.pause**<br>`POST /attempts/:id/pause` | trainee, trainer, reviewer | `break`: yes or no. `emergency`, optional: yes, when a real person needs help. The visit is then stopped, during a break too, and a turn under way is dropped | AttemptView | `TURN_IN_PROGRESS`, `DEVICE_MOVED`, `INVALID_STATE` | **N** **D** |
| **attempts.resume**<br>`POST /attempts/:id/resume` | trainee, trainer, reviewer | – | AttemptView | `DEVICE_MOVED`, `INVALID_STATE` | **N** **D** |
| **attempts.finish**<br>`POST /attempts/:id/finish` | trainee, trainer, reviewer | – | AttemptView, `completed` | `TURN_IN_PROGRESS`, `DEVICE_MOVED`, `INVALID_STATE` | **C** **D** |
| **attempts.abandon**<br>`POST /attempts/:id/abandon` | trainee, trainer, reviewer | – | AttemptView, `abandoned` | `DEVICE_MOVED`, `INVALID_STATE` | **C** **D** |
| **attempts.move**<br>`POST /attempts/:id/device` | trainee | `secret`, `reason`: closed_tab, battery, network or other | AttemptStart with a new device key | `BAD_CREDENTIALS`, `SIGN_IN_LOCKED`, `DEVICE_MOVED`, `INVALID_STATE`, `CONSENT_REQUIRED` | **N** **A** **G** |
| **attempts.photo**<br>`PUT /attempts/:id/photo` | trainee | JPEG, at most 60 KB | Nothing | `CONSENT_REQUIRED`, `DEVICE_MOVED`, `INVALID_STATE` | **N** **D** **G** |
| **attempts.signals**<br>`POST /attempts/:id/signals` | trainee | 1 to 20 of `kind`, `count`, `ms`, `turn` | Nothing | `DEVICE_MOVED` | **N** **D** |
| **attempts.transcript**<br>`GET /attempts/:id/turns` | trainee, trainer, reviewer | – | List of TurnView, once no longer in progress | `INVALID_STATE` | – |
| **attempts.replay**<br>`GET /attempts/:id/replay` | trainee, trainer, reviewer | – | Saved states and perception cues, for Through their eyes | `INVALID_STATE` | – |
| **attempts.branch**<br>`POST /attempts/:id/branches` | trainee | `id`, `turn` | AttemptStart | `ATTEMPT_OPEN`, `INVALID_STATE`, `PRACTICE_CLOSED` | **N** |
| **attempts.share**<br>`POST /attempts/:id/share` | trainee | – | AttemptSummary. Free practice only | `INVALID_STATE` | **C** **A** |
| **attempts.unshare**<br>`POST /attempts/:id/unshare` | trainee | – | AttemptSummary | `INVALID_STATE` | **A** |
| **attempts.delete**<br>`POST /attempts/:id/delete` | trainee | – | Nothing. Free practice and branches only | `INVALID_STATE` | **C** **A** |

### 4.7 Debrief

| Route | Who | Send | Get back | Errors | Marks |
|---|---|---|---|---|---|
| **debrief.get**<br>`GET /attempts/:id/debrief` | trainee, trainer, reviewer | – | Debrief. Until the self-rating is given, only `selfRatingNeeded`. A grant alone does not open it: an assessor reads the evidence | `INVALID_STATE` | – |
| **debrief.selfRate**<br>`PUT /attempts/:id/self-rating` | trainee | `answer`: 1 to 5, `note` | Debrief. Counts once: the same again changes nothing, another one is `INVALID_STATE` | `INVALID_STATE` | **N** |
| **debrief.disagree**<br>`POST /attempts/:id/disagreements` | trainee | `id`, `about`: a criterion or point, `note` | Debrief | `INVALID_STATE` | **N** **A** |

### 4.8 Trainer review and evidence

| Route | Who | Send | Get back | Errors | Marks |
|---|---|---|---|---|---|
| **review.queue**<br>`GET /review/queue` | trainer | `show`: waiting, reviewed or all; `batchId`, `assignmentId`, `traineeId`, `only`: safety, disagreement or uncertain | Page of QueueItem, in the order of design section 11.4 | – | – |
| **review.get**<br>`GET /review/attempts/:id` | trainer, assessor | – | Evidence. In a scores-first sample, AI results are left out until `review.scores` | – | **A** |
| **review.scores**<br>`PUT /review/attempts/:id/scores` | trainer | A result for each criterion | Evidence, now with AI results | `INVALID_STATE` | **N** **A** |
| **review.override**<br>`POST /review/attempts/:id/overrides` | trainer | `id`, `rev`, `criterionId`, `result`, `reason`, `evidence` turns | Evidence | `INVALID_STATE`, `SCORES_FIRST`, `EDIT_CONFLICT` | **C** **A** |
| **review.comment**<br>`POST /review/attempts/:id/comments` | trainer | `id`, `text`, optional `turn` | Evidence | `INVALID_STATE` | **A** |
| **review.complete**<br>`POST /review/attempts/:id/complete` | trainer | `rev`, `strengths`: approved, up to 3 | Evidence, `reviewed` | `INVALID_STATE`, `SCORES_FIRST`, `EDIT_CONFLICT` | **C** **A** |
| **review.completeGroup**<br>`POST /review/complete-group` | trainer | `attemptIds`, 1 to 30, each opened before | What was marked, and what was skipped and why | – | **C** **A** |
| **review.patterns**<br>`GET /review/patterns` | trainer, manager | `trainerId`, `from`, `to` | How often and where results were changed | – | – |
| **grants.mine**<br>`GET /evidence` | assessor | – | List of `attemptId`, `title`, `until` | – | – |

### 4.9 Integrity

Signals are facts, never scores.

| Route | Who | Send | Get back | Errors | Marks |
|---|---|---|---|---|---|
| **signals.get**<br>`GET /attempts/:id/signals` | trainee, trainer, assessor | – | List of Signal | – | – |
| **signals.explain**<br>`PUT /attempts/:id/signals/:signalId/note` | trainee | `note` | Signal | `INVALID_STATE` | **N** **A** |
| **photos.get**<br>`GET /attempts/:id/photo` | trainee, trainer | – | JPEG, never cached | – | **N** **A** |

### 4.10 Speech

| Route | Who | Send | Get back | Errors | Marks |
|---|---|---|---|---|---|
| **speech.toText**<br>`POST /speech/text` | signed in | Audio, at most 60 seconds and 2 MB; `language`, `use`: practice or copilot, `attemptId` | `text`, `unsure` parts, `noise`: ok or high | `CONSENT_REQUIRED`, `SPEECH_UNAVAILABLE`, `UNSUPPORTED_MEDIA` | **N** |
| **speech.audio**<br>`GET /speech/audio/:token` | signed in | – | Audio. The link works 10 minutes, for this session only | `SPEECH_UNAVAILABLE` | **N** |

### 4.11 Copilot

Refused while the person has an independent attempt open.

| Route | Who | Send | Get back | Errors | Marks |
|---|---|---|---|---|---|
| **copilot.start**<br>`POST /copilot/runs` | signed in | `id`, `request`, `speed`, CopilotScreen | Stream (section 5) | `COPILOT_OFF`, `AI_BUSY` | **N** |
| **copilot.step**<br>`POST /copilot/runs/:id/steps` | signed in | `n`, result of the last step, CopilotScreen, optional `answer` | Stream (section 5) | `COPILOT_OFF`, `AI_BUSY`, `INVALID_STATE` | **N** |
| **copilot.stop**<br>`POST /copilot/runs/:id/stop` | signed in | `by`: person, limit or critical | CopilotRun | – | **N** |
| **copilot.runs**<br>`GET /copilot/runs` | signed in | – | Page of CopilotRun, own only | – | – |

### 4.12 Progress, sharing and export

AI-only and trainer-reviewed results are always separate fields.

| Route | Who | Send | Get back | Errors | Marks |
|---|---|---|---|---|---|
| **insight.me**<br>`GET /insight/me` | trainee | – | Progress, garland shapes, suggested refreshers | – | – |
| **insight.batch**<br>`GET /insight/batches/:id` | trainer, manager | – | Completion, visits that wait and are reviewed, each person's finished visits, criteria often missed. Groups under 5 show no percentages. The visits behind a criterion only for a trainer of the batch | – | – |
| **insight.centre**<br>`GET /insight/centre` | manager | `from`, `to` | The same for all batches, and trainer workload | – | – |
| **strengths.get**<br>`GET /people/:id/strengths` | trainee, trainer, manager, assessor, supervisor | – | Trainer-approved strengths and completion only | – | **A** |
| **shared.list**<br>`GET /shared-with-me` | supervisor | – | List of trainees who shared: `id`, `name`, `until` | – | – |
| **refreshers.request**<br>`POST /people/:id/refresher-requests` | supervisor | `id`, `topic`, `note` | Nothing. The trainee and trainer are notified | – | **A** |
| **export.records**<br>`POST /exports` | trainer, manager | `batchId`, `from`, `to` | CSV file. No transcripts | – | **C** **A** **G** |

### 4.13 Notifications and platform

| Route | Who | Send | Get back | Errors | Marks |
|---|---|---|---|---|---|
| **notifications.list**<br>`GET /notifications` | signed in | `unread` | Page of Notification | – | – |
| **notifications.read**<br>`POST /notifications/read` | signed in | `ids`, or `all` | Number still unread | – | – |
| **audit.list**<br>`GET /audit` | manager | `actorId`, `action`, `from`, `to` | Page of AuditEntry, without signing in, and without giving and withdrawing consent | – | – |
| **platform.usage**<br>`GET /platform/usage` | operator | `day` | Calls to each AI and speech service against its limit | – | – |
| **health.live**<br>`GET /health` | public | – | `ok` | – | **N** |
| **health.ready**<br>`GET /ready` | public | – | `ok`, or 503 | `DB_UNAVAILABLE` | **N** |

Two health routes sit outside `/api/v1`: `/health` and `/ready`.

**Details that are easy to get wrong**

| Route | Rule |
|---|---|
| `attempts.start` | A trainee may use `assigned`, `free` and, as a guest, `demo`. Trainers and reviewers may use only `preview`. `branch` is made only by `attempts.branch` |
| `attempts.turn` | If the attempt has been idle for 30 minutes, the answer is `INVALID_STATE` with status `paused`. The page resumes, then sends the same `turnId` again |
| `attempts.finish` | Works only when `active`. The page resumes a paused attempt first |
| `attempts.get` | Device headers are optional. Without the right ones, an open attempt gives only the stub |
| `attempts.abandon` | Clears any turn in progress. A lost phone is handled by moving the attempt first |
| `attempts.start` | Starting a `preview` or `demo` ends the previous one of the same kind. Nobody should be blocked by a tab they closed |
| `attempts.move` | A new device needs its own consent for the camera and start photo. If the same browser is only reopening a closed tab, it is recorded as `reopened`, and **not** as a signal. If another device moved the visit while this request was on its way, the answer is `DEVICE_MOVED`. Asking again moves it |
| `attempts.turn` | `PHOTO_NEEDED` if the assignment asks for a start photo and none has arrived |
| `debrief.get` | While `preparing`, ask every 2 seconds for 30 seconds, then every 10 |
| `notifications.list` | Ask once a minute, only while the page is visible |
| `people.invite` | A repeat with the same IDs returns the people, without their codes |
| `attempts.signals` | Accepted for independent attempts only. Otherwise ignored without an error |
| `review.completeGroup` | Skips any attempt with a safety flag, an uncertain result, a disagreement or one the trainer has not opened. Also one that has to be scored first, one whose first scores differ from the results, and one that something was added to since it was opened |
| `review.queue` | Until the scores are in, a scores-first sample has only the flags that come from something unsafe, so that no flag, order or filter says what the AI thinks |
| `review.scores` | Once for each attempt, with every goal. After it, nobody else's scores count |
| `review.override`, `review.complete` | `rev` is that of the Evidence that was read. If a result, a disagreement or the AI's part was added since, nothing is saved |
| `review.override`, `review.comment` | The trainee reads them once the review is complete. A text that names a hidden fact they never heard answers `VALIDATION_FAILED` with the problem `tells_secret` |
| `me.delete` | During the 30 days, signing in offers only "cancel" and "export" |
| `drafting.*` | Writes only into a new draft version. Never into one a person has edited since |
| `people.invite` | All or nothing. If one entry is wrong, nobody is invited |
| `people.rename` | Changes what this centre calls somebody. If they belong to no other centre, and have accepted or their login was made by this centre's invitation, it is also their own name. Another centre never notices |

---

## 5. Streams

Three routes answer with server-sent events: `attempts.turn`, `copilot.start` and `copilot.step`. They are `POST` calls, so the page reads them with `fetch`, not `EventSource`.

- An error **before** the first event is an ordinary HTTP error. After that, it arrives as an `error` event and the stream ends.
- A comment line (`: keep`) is sent every 15 seconds.
- Every stream ends with `reply`, `done` or `error`. If it stops without one, the page must ask for the saved result, not send again with a new ID.

### 5.1 A practice turn

| Order | Event | Data |
|---|---|---|
| 1 | `accepted` | `turnId` |
| 2 | `cue` | `cue`, `description` in words, `mood`: 1 to 5 |
| 3 | `reply` | TurnView with the new `n`; `ended`: empty, or the ending's kind; `closed`: yes, if the visit is over with this turn; `safetyStop` with its `kind`, emergency or abuse, and its `message`, if one happened |
| 4 | `audio` | `url`, if voice is on. It may be missing; the text is never delayed for it |

`audio` is the one event that may follow `reply`. The page waits for it at most 3 seconds, then uses the device's voice.

A turn with only a body event gives `accepted`, `cue` and `reply` with no words. No AI is called.

### 5.2 A Copilot step

| Event | Data | Meaning |
|---|---|---|
| `say` | `text` piece | Words appearing in the panel |
| `plan` | List of steps | Only for tasks with more than two changes |
| `step` | `n`, `action`: click, type, choose, open, point or wait; `controlId`, `value` | The page carries it out, then calls `copilot.step` |
| `audio` | `url` | The words of `say`, spoken, if voice is on |
| `ask` | `n`, `question`, `options` | Needs an answer from the person, who gives it with `copilot.step` and this `n` |
| `handover` | `n`, `controlId`, `why` | A critical button. It is highlighted, and a person must press it. Then the page calls `copilot.step` with this `n` |
| `done` | `summary`, built from what the server confirmed | End |
| `error` | Error shape | End |

At most one `step`, `ask`, `handover` or `done` in each stream.

---

## 6. Who sees what in an attempt

The server removes these fields before sending. Hiding them on the screen is not enough.

| Field | Trainee, during | Trainee, after | Trainer | Assessor | Care supervisor |
|---|---|---|---|---|---|
| Own words and replies | Yes | Yes | Yes | Yes | No |
| Mood, 1 to 5 | Yes | Yes | Yes | Yes | No |
| Exact trust and other numbers | No | Yes | Yes | No | No |
| Detected events and reasons | No | Yes | Yes | Yes | No |
| Hidden facts never unlocked | No | Only that something was missed | Yes | No | No |
| AI feedback | No | Yes, marked unreviewed | Yes, unless scores-first | Reviewed only | No |
| Original AI result after an override | No | Yes | Yes | Yes | No |
| Signals | Told what is being recorded | Yes | Yes | Yes | No |
| Start photo | No | Yes | Yes | No | No |
| Approved strengths | No | Yes | Yes | Yes | With consent |
| AI model names and versions | No | No | Yes | Yes | No |

A trainer sees free practice only if the trainee has shared it.

---

## 7. Errors

Every error has the same shape: `code`, `message` in the person's language, `retry`, `requestId`, and sometimes `details`.

| `retry` | What the page does |
|---|---|
| `no` | Do not send again. Show the message, or do what the table says |
| `once` | Send again once, automatically |
| `later` | Wait for `Retry-After`, or 2, 4 and 8 seconds, with the **same ID** |

### 7.1 Common to all routes

`UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `VALIDATION_FAILED`, `PAYLOAD_TOO_LARGE`, `CSRF_FAILED`, `EDGE_REQUIRED`, `RATE_LIMITED`, `DB_UNAVAILABLE`, `INTERNAL`. Every route that accepts an `id` may also give `ID_IN_USE`. Critical routes add `CONFIRMATION_REQUIRED`, `CONFIRMATION_INVALID` and `COPILOT_FORBIDDEN`.

### 7.2 Full list

| Code | HTTP | Retry | Meaning |
|---|---|---|---|
| `VALIDATION_FAILED` | 400 | no | Something in the request is missing or wrong. `details` lists each field |
| `UNSUPPORTED_MEDIA` | 415 | no | File type not accepted |
| `PAYLOAD_TOO_LARGE` | 413 | no | Too big |
| `UNAUTHENTICATED` | 401 | no | Not signed in, or the session has ended |
| `BAD_CREDENTIALS` | 401 | no | ID, email, PIN or password is wrong. Never says which |
| `CODE_INVALID` | 401 | no | One-time code is wrong, used or old |
| `SIGN_IN_LOCKED` | 429 | later | Locked on this device for 15 minutes, or closed to unknown devices until a reset. `details.until` only in the first case |
| `CSRF_FAILED` | 403 | once | Anti-forgery value missing or old. Fetch `/me`, then retry |
| `EDGE_REQUIRED` | 403 | no | Did not come through the web app |
| `FORBIDDEN` | 403 | no | Your role in this centre cannot do this |
| `NOT_FOUND` | 404 | no | Does not exist, or belongs to another centre. We never say which |
| `SEPARATION_OF_DUTY` | 403 | no | You wrote it, trained them, or otherwise may not judge it |
| `COPILOT_FORBIDDEN` | 403 | no | A critical action came from the Copilot |
| `COPILOT_OFF` | 409 | no | The Copilot is off during an independent attempt |
| `CONFIRMATION_REQUIRED` | 428 | no | A person must confirm first |
| `CONFIRMATION_INVALID` | 403 | no | Code used, older than 2 minutes, or for different contents |
| `CONSENT_REQUIRED` | 403 | no | `details.purpose` says which consent is needed |
| `INVALID_STATE` | 409 | no | Not possible now. `details.status` gives the current state |
| `EDIT_CONFLICT` | 409 | no | Someone else saved first. `details` gives who, when and the current `rev` |
| `ID_IN_USE` | 409 | no | That ID already exists with different contents |
| `EMAIL_IN_USE` | 409 | no | That person already belongs to this centre |
| `PHOTO_NEEDED` | 409 | no | This assignment needs the start photo first, or a supervised session |
| `LAST_MANAGER` | 409 | no | A centre must keep one manager |
| `HAS_OPEN_WORK` | 409 | no | Open assignments, attempts or reviews remain. `details` lists them |
| `CHECKER_FAILED` | 409 | no | The scenario has errors. `details` holds the findings |
| `LANGUAGE_NOT_READY` | 409 | no | That language is not approved for this scenario, or not switched on |
| `ATTEMPT_OPEN` | 409 | no | You already have one open. `details.attemptId` |
| `ATTEMPT_LIMIT` | 409 | no | No attempts left |
| `PRACTICE_CLOSED` | 409 | no | Closed for free practice while an independent assignment is open |
| `ASSIGNMENT_CLOSED` | 409 | no | Closed by the trainer |
| `SCENARIO_SUSPENDED` | 409 | no | Suspended for new attempts |
| `CLASS_CODE_INVALID` | 409 | no | Wrong or old class code |
| `TURN_IN_PROGRESS` | 409 | later | This attempt is still working on a turn |
| `TURN_OUT_OF_ORDER` | 409 | no | `details.n` gives the last saved turn. Fetch the attempt |
| `TURN_LOST` | 409 | no | The turn could not be saved. Fetch the attempt, then decide |
| `DEVICE_MOVED` | 409 | no | The attempt continues on another device. Clear the screen. `details.at` says when it moved, if it did |
| `SCORES_FIRST` | 409 | no | Give your own scores before seeing or changing AI results |
| `RATE_LIMITED` | 429 | later | Too many requests. `Retry-After` says how long |
| `DEMO_LIMIT` | 429 | no | Demo limit reached. Offer the version that needs no AI |
| `AI_BUSY` | 503 | later | Every AI service is at its limit or failing. Nothing was saved. `details.usedUp` is true only if no call is left today. From the Copilot, `details.until` may say when it can help again: only when, never why |
| `SPEECH_UNAVAILABLE` | 503 | later | Use text |
| `DB_UNAVAILABLE` | 503 | later | Cannot save right now |
| `INTERNAL` | 500 | once | Our fault. `requestId` helps find it |

---

## 8. Rate limits

Counted for each person, or for each address before signing in.

| Group | Limit | Covers |
|---|---|---|
| `read` | 300 a minute | GET routes, unless another group is named |
| `write` | 60 a minute | Other routes, unless another group is named |
| `signin` | 10 a minute for each ID, from all unknown devices together; a known device has its own count. And 60 **wrong** tries in 10 minutes for each address, plus the locks in design section 17.1 | Signing in and entering a secret |
| `start` | 20 an hour | Starting attempts |
| `turn` | 20 a minute | Turns |
| `heartbeat` | 10 a minute | Heartbeat |
| `speech` | 30 a minute | Speech to text |
| `ai` | 10 an hour | Drafting |
| `copilot` | 40 a minute | Copilot steps |
| `heavy` | 10 a minute | Checker runs |
| `export` | 5 a day | Files |
| `demo` | 30 visits a day for each address, and a daily total | Guest visits |
| `none` | – | Health |

---

## 9. Worked examples

### 9.1 One spoken turn

The trainee says: *"Dadaji, kya main aapke paas baith sakti hoon?"*

Request, `POST /api/v1/attempts/0193…a1/turns`:

```json
{
  "turnId": "0193f2a0-1111-7abc-8def-0123456789ab",
  "n": 4,
  "input": "voice",
  "heard": "Dadaji, kya main aapke paas bait sakti hoon?",
  "text": "Dadaji, kya main aapke paas baith sakti hoon?",
  "body": [{ "event": "came_to_level", "source": "camera" }],
  "voice": { "ms": 3900, "pauses": [600], "wordsPerMinute": 131, "overlaps": 0 }
}
```

Answer, as a stream:

```text
event: accepted
data: {"turnId":"0193f2a0-1111-7abc-8def-0123456789ab"}

event: cue
data: {"cue":"looks_up","description":"He looks up. His hands loosen on the towel.","mood":3}

event: reply
data: {"turn":{"n":5,"reply":{"text":"Hmm. Baitho.","language":"hi-Latn"}},"ended":null,"closed":false}

event: audio
data: {"url":"/api/v1/speech/audio/9f2c…"}
```

### 9.2 The connection drops after `cue`

| Step | Page | Server |
|---|---|---|
| 1 | Stream ends without `reply` | The turn may or may not be saved |
| 2 | `GET /attempts/:id/turns/:turnId` | Saved: returns it. The page shows the reply as if nothing happened |
| 3 | If `TURN_IN_PROGRESS`, wait 2, 4, then 8 seconds | Still working |
| 4 | If `NOT_FOUND`, send the same turn again with the same `turnId` | Processed once |

### 9.3 The Copilot is asked to publish

| Step | What happens |
|---|---|
| 1 | "Publish the bath scenario." The Copilot opens the page and moves to the button |
| 2 | The server answers `handover`, because `versions.publish` is critical |
| 3 | The button is highlighted: "Please press this yourself" |
| 4 | The person presses it. The page gets a code and publishes |
| 5 | If the Copilot's own code tried to call the route, the marker header gives `COPILOT_FORBIDDEN`; without a code, `CONFIRMATION_REQUIRED` |

### 9.4 An error

```json
{
  "code": "ATTEMPT_OPEN",
  "message": "You already have this open. Continue there, or finish it first.",
  "retry": "no",
  "requestId": "01J…",
  "details": { "attemptId": "0193f2a0-2222-7abc-8def-0123456789ab" }
}
```

---

## 10. How this contract was checked

**On paper**, by a script, against the design document.

| Check | Result |
|---|---|
| Every action in the permission table has a route, with exactly the same roles | Pass |
| Every change of state a person can cause has a route | Pass |
| The critical routes match the critical actions list | Pass |
| No `GET` route changes anything critical | Pass |
| Every error code used is defined, and every defined code is used | Pass |
| Every shape named in a route is defined | Pass |
| No two routes share a method and path | Pass |

**As data moving between screens.** Twelve complete journeys were traced, step by step. Every value a page must send has to come from something it already received or the person typed. This found most of the 20 corrections.

**As a running server.** A test server was built directly from `03-api-routes.json` and called over HTTP. Numbers are in `verification/results-api.txt`.

| Check | Result |
|---|---|
| Every route, called as each of the seven roles, a guest and a stranger | Allowed exactly where the tables say |
| Every route with another centre's item | Always `NOT_FOUND`, never "forbidden" |
| Every changing route without its anti-forgery value, or from another website | Refused |
| Every critical route without a code, with changed contents, with a used code, with another person's code, and from the Copilot | Refused |
| Every device route with a missing or old device key | `DEVICE_MOVED` |
| Calls that skip the web app | Refused, except health |

**Not checked yet:** the real modules behind the routes. Their tests are generated from the same list in stage S1.
