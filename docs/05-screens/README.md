# CareSim: Screens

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

## All 90 screens

### Website: 7

| Screen | Name | Address | Who |
|---|---|---|---|
| Landing: the first moment | [`Main`](#main) | `/` | Everyone |
| Landing on a phone | [`LandingPhone`](#landingphone) | `/` | Everyone |
| Landing: talking to him | [`LandingTalk`](#landingtalk) | `/` | Everyone |
| Landing: after the last line | [`LandingEnd`](#landingend) | `/` | Everyone |
| Look around as | [`Guest`](#guest) | `/look-around` | Everyone |
| Landing: one day in the house (scrolling) | [`Story`](#story) | `/ (scrolling)` | Everyone |
| AI quality report | [`Quality`](#quality) | `/quality` | Everyone |

### Trainee: 40

| Screen | Name | Address | Who |
|---|---|---|---|
| Sign in | [`SignIn`](#signin) | `/sign-in` | Everyone with an account |
| Sign in: wrong PIN | [`SignInHelp`](#signinhelp) | `/sign-in` | Everyone with an account |
| First time: choose a PIN | [`Activate`](#activate) | `/activate` | Invited people |
| First time: language | [`Language`](#language) | `/welcome` | New trainee |
| First time: what is kept | [`Privacy`](#privacy) | `/welcome/privacy` | New trainee |
| Visits | [`Home`](#home) | `/visits` | Trainee |
| Visits, evening | [`HomeEvening`](#homeevening) | `/visits` | Trainee |
| Visits: nothing set | [`HomeEmpty`](#homeempty) | `/visits` | Trainee |
| Messages | [`Notifications`](#notifications) | `/messages` | Everyone signed in |
| Before you go in | [`Briefing`](#briefing) | `/visits/:id` | Trainee |
| Before an independent visit: camera | [`CameraConsent`](#cameraconsent) | `/visits/:id/camera` | Trainee |
| Start photo | [`CameraCheck`](#cameracheck) | `/visits/:id/photo` | Trainee |
| Practice: he is wary | [`Practice`](#practice) | `/visit/:attemptId` | Trainee, active device |
| Practice: you are speaking | [`PracticeListening`](#practicelistening) | `/visit/:attemptId` | Trainee, active device |
| Practice: is this what you said? | [`PracticeCheck`](#practicecheck) | `/visit/:attemptId` | Trainee, active device |
| Practice: his body answers first | [`PracticeThinking`](#practicethinking) | `/visit/:attemptId` | Trainee, active device |
| Practice: he trusts you | [`PracticeTrust`](#practicetrust) | `/visit/:attemptId` | Trainee, active device |
| Practice: at his level | [`PracticeLevel`](#practicelevel) | `/visit/:attemptId` | Trainee, active device |
| Practice: typing | [`PracticeType`](#practicetype) | `/visit/:attemptId` | Trainee, active device |
| Practice: independent visit | [`PracticeIndependent`](#practiceindependent) | `/visit/:attemptId` | Trainee, active device |
| A break | [`PracticeBreak`](#practicebreak) | `/visit/:attemptId` | Trainee, active device |
| A real emergency | [`Emergency`](#emergency) | `/visit/:attemptId/stop` | Trainee |
| Leave the visit? | [`Leave`](#leave) | `/visit/:attemptId` | Trainee, active device |
| Open on another device | [`Elsewhere`](#elsewhere) | `/visit/:attemptId` | Trainee, second device |
| The visit ends: how do you think it went? | [`VisitEnd`](#visitend) | `/visit/:attemptId/after` | Trainee |
| How it went | [`Debrief`](#debrief) | `/visit/:attemptId/after` | Trainee |
| I disagree | [`Disagree`](#disagree) | `/visit/:attemptId/after` | Trainee |
| The path not taken | [`PathNotTaken`](#pathnottaken) | `/visit/:attemptId/after/path` | Trainee |
| Back at that moment | [`TryAgain`](#tryagain) | `/visit/:attemptId` | Trainee |
| Through his eyes: an order | [`HisEyes`](#hiseyes) | `/visit/:attemptId/after/his-eyes` | Trainee |
| Through his eyes: coming to his level | [`HisEyesCalm`](#hiseyescalm) | `/visit/:attemptId/after/his-eyes` | Trainee |
| Practise on your own | [`Practise`](#practise) | `/practise` | Trainee |
| Garlands: your progress | [`Garlands`](#garlands) | `/garlands` | Trainee |
| Me | [`Me`](#me) | `/me` | Trainee |
| PIN and devices | [`MeSecurity`](#mesecurity) | `/me/security` | Everyone signed in |
| My records and choices | [`MyData`](#mydata) | `/me/records` | Everyone signed in |
| Share my strengths | [`ShareStrengths`](#sharestrengths) | `/me/records/share` | Trainee |
| What was noted | [`Signals`](#signals) | `/visit/:attemptId/after/noted` | Trainee |
| Practice on a laptop | [`PracticeLaptop`](#practicelaptop) | `/visit/:attemptId` | Trainee, active device |
| How it went, on a laptop | [`DebriefLaptop`](#debrieflaptop) | `/visit/:attemptId/after` | Trainee |

### Trainer: 15

| Screen | Name | Address | Who |
|---|---|---|---|
| To review | [`Queue`](#queue) | `/review` | Trainer |
| Reviewing one visit | [`Review`](#review) | `/review/:attemptId` | Trainer |
| You score first | [`ReviewFirst`](#reviewfirst) | `/review/:attemptId` | Trainer |
| Change a result | [`Override`](#override) | `/review/:attemptId` | Trainer |
| Mark as reviewed | [`ReviewDone`](#reviewdone) | `/review/:attemptId` | Trainer |
| Mark several as reviewed | [`GroupReview`](#groupreview) | `/review/group` | Trainer |
| Assignments | [`Assignments`](#assignments) | `/assignments` | Trainer |
| Set a visit, by hand | [`AssignmentNew`](#assignmentnew) | `/assignments/new` | Trainer |
| The Copilot sets a visit | [`CopilotAssign`](#copilotassign) | `/assignments/new` | Trainer |
| The Copilot stops for a person | [`CopilotStops`](#copilotstops) | `/scenarios/:id/versions/:n` | Trainer |
| The Copilot, small and voice | [`CopilotBar`](#copilotbar) | `Any staff page` | Everyone signed in |
| One assignment | [`AssignmentProgress`](#assignmentprogress) | `/assignments/:id` | Trainer |
| A batch | [`BatchPage`](#batchpage) | `/batches/:id` | Trainer, centre manager |
| A new sign-in code | [`NewCode`](#newcode) | `/batches/:id` | Trainer, centre manager |
| Try a visit yourself | [`TrainerPractice`](#trainerpractice) | `/try` | Trainer, content reviewer |

### Studio: 8

| Screen | Name | Address | Who |
|---|---|---|---|
| Scenarios | [`Scenarios`](#scenarios) | `/scenarios` | Trainer, content reviewer, centre manager |
| Studio: the map | [`Studio`](#studio) | `/scenarios/:id/versions/:n/map` | Trainer |
| Studio: people and secrets | [`StudioPeople`](#studiopeople) | `/scenarios/:id/versions/:n/people` | Trainer |
| Studio: words in each language | [`StudioWords`](#studiowords) | `/scenarios/:id/versions/:n/words` | Trainer |
| Studio: goals | [`StudioGoals`](#studiogoals) | `/scenarios/:id/versions/:n/goals` | Trainer |
| Studio: the checker | [`StudioCheck`](#studiocheck) | `/scenarios/:id/versions/:n/check` | Trainer, content reviewer |
| Studio: the swarm | [`StudioSwarm`](#studioswarm) | `/scenarios/:id/versions/:n/swarm` | Trainer |
| Drafting a scenario with the Copilot | [`Drafting`](#drafting) | `/scenarios/:id/drafting` | Trainer |

### Reviewer and centre: 10

| Screen | Name | Address | Who |
|---|---|---|---|
| Deciding on a scenario | [`ContentReview`](#contentreview) | `/reviews/:scenarioId/:n` | Content reviewer |
| Centre overview | [`Centre`](#centre) | `/centre` | Centre manager |
| People | [`People`](#people) | `/centre/people` | Centre manager |
| Invite people | [`Invite`](#invite) | `/centre/people/invite` | Centre manager |
| Sign-in cards | [`InviteCodes`](#invitecodes) | `/centre/people/invite/cards` | Centre manager |
| What the course asks, and what we have | [`Coverage`](#coverage) | `/centre/coverage` | Trainer, content reviewer, centre manager |
| Evidence access | [`Access`](#access) | `/centre/access` | Centre manager |
| Activity | [`Activity`](#activity) | `/centre/activity` | Centre manager |
| Centre settings | [`CentreSettings`](#centresettings) | `/centre/settings` | Centre manager |
| A batch, for the manager | [`BatchEdit`](#batchedit) | `/centre/batches` | Centre manager |

### Outside and platform: 4

| Screen | Name | Address | Who |
|---|---|---|---|
| Evidence for an assessor | [`Assessor`](#assessor) | `/evidence/:attemptId` | External assessor |
| Strengths shared with a care supervisor | [`Supervisor`](#supervisor) | `/shared` | Care supervisor |
| Centres on the platform | [`Operator`](#operator) | `/platform` | Platform operator |
| Free limits used today | [`Usage`](#usage) | `/platform/usage` | Platform operator |

### Copilot and states: 6

| Screen | Name | Address | Who |
|---|---|---|---|
| Copilot on a phone | [`CopilotPhone`](#copilotphone) | `Any page except a visit` | Everyone signed in |
| When something goes wrong | [`Errors`](#errors) | `Any page` | Everyone |
| The server is waking up | [`Waking`](#waking) | `Any page` | Everyone |
| To review, evening | [`QueueEvening`](#queueevening) | `/review` | Trainer |
| To review, on a phone | [`QueuePhone`](#queuephone) | `/review` | Trainer |
| Pausing a scenario | [`PauseScenario`](#pausescenario) | `/scenarios` | Trainer (own), content reviewer, centre manager |

---

# Website

## Main

**Landing: the first moment.** `/`. Everyone. [Picture](pictures/Main.jpg), [page](html/Main.html), 1280 px wide.

**Data:** `auth.guest`, `attempts.start`, `attempts.turn`, `speech.toText`

| Control | Risk | Route |
|---|---|---|
| Hold to talk | safe | `attempts.turn` |
| Type instead | safe | – |
| How it works | safe | – |
| Look around first | safe | – |
| Sign in | safe | – |

**States**

- Opening: a small lit circle widens over 1.2 s; he looks up; then the line appears
- Server asleep or AI limit reached: the same scene runs in the browser with three suggested replies. Nothing says “error”
- Microphone refused: the type box opens by itself
- Reduced motion or no 3D: this still picture

**Notes**

- The guest session and demo attempt are created only on the first press, so visitors who only look cost nothing.
- Sound stays off until the first press.
- Up to 6 turns, then DemoEnd.

## LandingPhone

**Landing on a phone.** `/`. Everyone. [Picture](pictures/LandingPhone.jpg), [page](html/LandingPhone.html), 390 px wide.

**Data:** `auth.guest`, `attempts.start`, `attempts.turn`

| Control | Risk | Route |
|---|---|---|
| Hold to talk | safe | `attempts.turn` |
| Type instead | safe | – |
| Sign in | safe | – |

**States**

- Same as the wide landing

**Notes**

- First download under 3 MB including code. The still shows first; 3D replaces it when ready.

## LandingTalk

**Landing: talking to him.** `/`. Everyone. [Picture](pictures/LandingTalk.jpg), [page](html/LandingTalk.html), 1280 px wide.

**Data:** `attempts.turn`, `attempts.savedTurn`, `speech.audio`

| Control | Risk | Route |
|---|---|---|
| Say it | safe | `attempts.turn` |
| A suggested reply | safe | `attempts.turn` |
| Hold to talk | safe | `attempts.turn` |

**States**

- His body reacts first, then the words
- Offline version uses prepared lines and marks nothing as live AI

**Notes**

- Suggested replies include a poor choice on purpose. Seeing him close up teaches more than being right.

## LandingEnd

**Landing: after the last line.** `/`. Everyone. [Picture](pictures/LandingEnd.jpg), [page](html/LandingEnd.html), 1280 px wide.

**Data:** `debrief.get`

| Control | Risk | Route |
|---|---|---|
| Look around CareSim | safe | – |
| Start again | safe | `attempts.start` |

**States**

- Ended badly: “He has had enough for today”, with the same two buttons
- Nothing better: the garland only

**Notes**

- The heading and sentences come from the ending reached and from saved turns, not from AI.

## Guest

**Look around as.** `/look-around`. Everyone. [Picture](pictures/Guest.jpg), [page](html/Guest.html), 1280 px wide.

**Data:** `auth.guest`, `me.switch`

| Control | Risk | Route |
|---|---|---|
| A trainee | safe | `me.switch` |
| A trainer | safe | `me.switch` |
| A centre manager | safe | `me.switch` |
| A content reviewer | safe | `me.switch` |

**States**

- Too many visitors today: “The demo is full until tomorrow”, with the film and the code link

**Notes**

- A banner on every guest page offers a change of role.

## Story

**Landing: one day in the house (scrolling).** `/ (scrolling)`. Everyone. [Picture](pictures/Story.jpg), [page](html/Story.html), 1280 px wide.

**Data:** `health.live`

| Control | Risk | Route |
|---|---|---|
| Talk to Mr. Joshi | safe | – |
| Look around first | safe | – |
| How well the AI does | safe | – |

**States**

- The page light follows the sun as you scroll; with reduced motion each section simply has its own light

**Notes**

- Each section uses a real component, not a picture of one.
- health.live is called once on arrival to wake the server.

## Quality

**AI quality report.** `/quality`. Everyone. [Picture](pictures/Quality.jpg), [page](html/Quality.html), 1280 px wide.

| Control | Risk | Route |
|---|---|---|
| CareSim | safe | – |

**States**

- Before S6: “Not measured yet”, as drawn. Never an invented number
- After S6: each result opens its test cases

**Notes**

- Built as a static page from the test results file, so it needs no server.

# Trainee

## SignIn

**Sign in.** `/sign-in`. Everyone with an account. [Picture](pictures/SignIn.jpg), [page](html/SignIn.html), 390 px wide.

**Data:** `auth.signIn`, `auth.signOut`

| Control | Risk | Route |
|---|---|---|
| Your ID | safe | – |
| PIN | safe | – |
| Open the door | safe | `auth.signIn` |
| First time here | safe | – |
| I forgot my PIN | safe | – |

**States**

- Right: the door opens (0.7 s) and the light fills the page
- Wrong: “That ID and PIN don’t match. 3 tries left”, under the PIN
- Locked: “Too many tries. Try again in 15 minutes, or ask your trainer”
- Staff who type an email see a password field instead of a PIN

**Notes**

- Marked “never” for the Copilot. It cannot see or fill this page.

## SignInHelp

**Sign in: wrong PIN.** `/sign-in`. Everyone with an account. [Picture](pictures/SignInHelp.jpg), [page](html/SignInHelp.html), 390 px wide.

**Data:** `auth.signIn`

| Control | Risk | Route |
|---|---|---|
| Open the door | safe | `auth.signIn` |

**States**

- BAD_CREDENTIALS
- SIGN_IN_LOCKED

**Notes**

- The message never says which of the two was wrong.

## Activate

**First time: choose a PIN.** `/activate`. Invited people. [Picture](pictures/Activate.jpg), [page](html/Activate.html), 390 px wide.

**Data:** `auth.activate`

| Control | Risk | Route |
|---|---|---|
| Code from your trainer | safe | – |
| New PIN | safe | – |
| I am 18 or older | safe | – |
| Save my PIN | safe | `auth.activate` |

**States**

- Code wrong, used or old: “That code no longer works. Ask your trainer for a new one”
- Easy PIN: “Too easy to guess. Try another”

**Notes**

- Staff set a password of 10 or more characters on the same page.

## Language

**First time: language.** `/welcome`. New trainee. [Picture](pictures/Language.jpg), [page](html/Language.html), 390 px wide.

**Data:** `me.update`

| Control | Risk | Route |
|---|---|---|
| Language | change | `me.update` |
| Continue | safe | – |

**States**

- A language that is not ready is not shown

**Notes**

- Choosing a language changes this page at once, so people can see that it worked.

## Privacy

**First time: what is kept.** `/welcome/privacy`. New trainee. [Picture](pictures/Privacy.jpg), [page](html/Privacy.html), 390 px wide.

**Data:** `me.consents`

| Control | Risk | Route |
|---|---|---|
| I understand | safe | – |

**States**

- Wording changed later: shown once more, with the change at the top

**Notes**

- This is information, not a consent. Consents are asked for one at a time, when first needed.
- Under “Who helps”: “What you say is sent, as text and without your name, to AI services run by other companies. They help work out his answer. Never use a real person’s name on a visit.”

## Home

**Visits.** `/visits`. Trainee. [Picture](pictures/Home.jpg), [page](html/Home.html), 390 px wide.

**Data:** `assignments.list`, `me.get`, `insight.me`, `notifications.list`

| Control | Risk | Route |
|---|---|---|
| Go in | safe | – |
| Messages | safe | `notifications.list` |
| Open Copilot | safe | `copilot.start` |

**States**

- The heading counts the visits not finished yet: “One person is expecting you”, “Two people are expecting you”, in words up to ten, then “12 people are expecting you”
- When it is due: “Due today.”, “Due tomorrow.”, “Due Friday.” within 6 days, else “Due 14 January.”
- Independent: “Independent. 2 tries left. Due Friday.”
- Unfinished visit: “Mr. Joshi is waiting where you left off”, the visit’s title below it, and Continue
- Nothing set: HomeEmpty
- Late: “Guided. Was due Friday. You can still go.”
- More than three visits: the others stand below the doors in rows
- No try left: a shut door, with “You have used all your visits for this. Ask your trainer if you need another.”
- Finished, and can be done again: below the doors, under “You can visit again”, one row for each
- Trainer asks for another try: the door returns with their note
- Its scenario is paused: a shut door, with “This scenario is paused. No new visits for now.” One that is begun still says Continue

**Notes**

- Finished garlands hang above the first door as a toran.
- Visits have no order yet, so nothing says “Opens after you finish Mr. Joshi’s visit”. No route brings a door back with a trainer’s note yet.

## HomeEvening

**Visits, evening.** `/visits`. Trainee. [Picture](pictures/HomeEvening.jpg), [page](html/HomeEvening.html), 390 px wide.

**Data:** `assignments.list`

**States**

- Evening theme follows the phone’s setting, or is chosen in Me

**Notes**

- Same page. Drawn to prove the theme.

## HomeEmpty

**Visits: nothing set.** `/visits`. Trainee. [Picture](pictures/HomeEmpty.jpg), [page](html/HomeEmpty.html), 390 px wide.

**Data:** `assignments.list`

| Control | Risk | Route |
|---|---|---|
| Practise | safe | – |

## Notifications

**Messages.** `/messages`. Everyone signed in. [Picture](pictures/Notifications.jpg), [page](html/Notifications.html), 390 px wide.

**Data:** `notifications.list`, `notifications.read`

| Control | Risk | Route |
|---|---|---|
| Mark all read | change | `notifications.read` |
| Open a message | safe | `notifications.read` |

**States**

- Empty: “Nothing new”
- Asked once a minute, only while the page is visible

**Notes**

- Staff see the same list in a panel from the side navigation.

## Briefing

**Before you go in.** `/visits/:id`. Trainee. [Picture](pictures/Briefing.jpg), [page](html/Briefing.html), 390 px wide.

**Data:** `assignments.get`, `library.list`, `attempts.start`

| Control | Risk | Route |
|---|---|---|
| Language | safe | – |
| Knock and go in | safe | `attempts.start` |

**States**

- Independent: “3 tries, 2 left. No hints”
- Guided: “Hints are on. Try as often as you like”, or “No hints. Try as often as you like”
- On every visit: “What is recorded:” followed by the list, before anything starts
- The language: “Mr. Joshi speaks Hindi”, and Change, which asks “Which language will you speak?”
- Who can read it: “Kavita can read this visit”, with the names of all trainers of the batch
- Supervised: a box “Class code”, with “Six digits. Your trainer shows them in class.”
- A visit on one’s own, at `/practise/:scenarioId`: “Only you can read this visit, unless you share it yourself”. Of what is recorded only the first sentence, without the trainer
- Attempt open elsewhere: leads to Elsewhere
- Closed: “Your trainer has closed this. Ask them if you need it open again.”
- Suspended: “This scenario is paused. No new visits for now.”
- Its scenario is paused: the same sentence as on Home, and no “Knock and go in”

**Notes**

- What will be recorded is always shown here, before starting.

## CameraConsent

**Before an independent visit: camera.** `/visits/:id/camera`. Trainee. [Picture](pictures/CameraConsent.jpg), [page](html/CameraConsent.html), 390 px wide.

**Data:** `me.consents`, `me.giveConsent`

| Control | Risk | Route |
|---|---|---|
| Allow the camera | **critical** | `me.giveConsent` |
| No, I’ll do it in class | safe | – |

**States**

- Already allowed: this page is skipped, and the camera light says so
- The phone itself blocks the camera: how to turn it on, in pictures

**Notes**

- Critical: the Copilot stops here and points.
- Presence and photo are two separate consents. If only presence is asked for, the photo line is not shown.

## CameraCheck

**Start photo.** `/visits/:id/photo`. Trainee. [Picture](pictures/CameraCheck.jpg), [page](html/CameraCheck.html), 390 px wide.

**Data:** `attempts.photo`

| Control | Risk | Route |
|---|---|---|
| Take the photo | safe | `attempts.photo` |

**States**

- After taking: “Use this” or “Again”
- Too dark is advice, never a block

**Notes**

- At most 60 KB. The first turn waits for it.

## Practice

**Practice: he is wary.** `/visit/:attemptId`. Trainee, active device. [Picture](pictures/Practice.jpg), [page](html/Practice.html), 390 px wide.

**Data:** `attempts.get`, `attempts.turn`, `attempts.heartbeat`, `speech.toText`, `speech.audio`

| Control | Risk | Route |
|---|---|---|
| Hold to talk | safe | `attempts.turn` |
| Type | safe | – |
| Break | safe | `attempts.pause` |
| Come down to his level | safe | `attempts.turn` |
| Sound | safe | `me.update` |
| Leave the visit | safe | – |

**States**

- Mood 1 to 5 changes light, body, colour and sound over 1.5 s
- He says it again: press his paper strip
- He looks at you when you say nothing for a while (nudge)
- Low level: still pictures, cross-faded
- Sound off: the button says “Sound is off”, with the crossed-out loudspeaker
- For Mr. Joshi the buttons and lines say “him”, for Meera, her mother and Mrs. Fernandes “her”, for two people in the room “them”. It follows the figure

**Notes**

- No garland, score or number is shown during a visit.
- The Copilot’s sparrow is not on this screen.
- The phone’s bottom edge belongs to talking: nothing else sits near the talk button.

## PracticeListening

**Practice: you are speaking.** `/visit/:attemptId`. Trainee, active device. [Picture](pictures/PracticeListening.jpg), [page](html/PracticeListening.html), 390 px wide.

**Data:** `speech.toText`

| Control | Risk | Route |
|---|---|---|
| Let go to finish | safe | `speech.toText` |

**States**

- Tapped instead of held: listening stays on until tapped again
- First time ever: asks the voice consent (me.giveConsent)
- 60 seconds: finishes by itself
- Too noisy: “I couldn’t hear you well. Move closer, or type”

**Notes**

- The marigold colour here means “your turn is on”. The wave follows real loudness.

## PracticeCheck

**Practice: is this what you said?.** `/visit/:attemptId`. Trainee, active device. [Picture](pictures/PracticeCheck.jpg), [page](html/PracticeCheck.html), 390 px wide.

**Data:** `attempts.turn`

| Control | Risk | Route |
|---|---|---|
| Say it to him | safe | `attempts.turn` |
| Fix it | safe | – |
| Speak again | safe | – |

**States**

- Send by itself (a setting): goes after 1.5 s unless touched
- What was heard before correction is saved with the turn

**Notes**

- A misheard word must never cost the trainee anything.

## PracticeThinking

**Practice: his body answers first.** `/visit/:attemptId`. Trainee, active device. [Picture](pictures/PracticeThinking.jpg), [page](html/PracticeThinking.html), 390 px wide.

**Data:** `attempts.turn`, `attempts.savedTurn`

| Control | Risk | Route |
|---|---|---|
| Break | safe | `attempts.pause` |

**States**

- Over 8 s: he looks down and stays silent. No sound and no line
- Connection lost: asks for the saved turn; if it was never saved, sends it again with the same ID
- AI busy: a prepared line is used and the turn still counts
- Every AI service fails: “Taking a moment. Your message is safe.” stays, and after a minute there is “Try again”
- No AI call is left today: “Practice is busy today.”, at once

**Notes**

- The cue arrives before any words, so waiting looks like a person thinking.

## PracticeTrust

**Practice: he trusts you.** `/visit/:attemptId`. Trainee, active device. [Picture](pictures/PracticeTrust.jpg), [page](html/PracticeTrust.html), 390 px wide.

**Data:** `attempts.turn`

| Control | Risk | Route |
|---|---|---|
| Hold to talk | safe | `attempts.turn` |

**States**

- An ending reached: the light holds for 2 seconds, then VisitEnd

**Notes**

- He has just told you why. The room says so before any feedback does.

## PracticeLevel

**Practice: at his level.** `/visit/:attemptId`. Trainee, active device. [Picture](pictures/PracticeLevel.jpg), [page](html/PracticeLevel.html), 390 px wide.

**Data:** `attempts.turn`, `me.giveConsent`

| Control | Risk | Route |
|---|---|---|
| Stand up | safe | – |
| Hold to talk | safe | `attempts.turn` |

**States**

- By button, by the arrow-down key, or by really lowering yourself with the camera on
- Reduced motion: the picture changes with a fade

**Notes**

- Creates the event came_to_level. The camera light shows whenever the camera is on.

## PracticeType

**Practice: typing.** `/visit/:attemptId`. Trainee, active device. [Picture](pictures/PracticeType.jpg), [page](html/PracticeType.html), 390 px wide.

**Data:** `attempts.turn`

| Control | Risk | Route |
|---|---|---|
| What do you say? | safe | – |
| Say it to him | safe | `attempts.turn` |
| Speak instead | safe | – |

**States**

- Pasted text is recorded in independent visits only, and the trainee was told
- The help follows the language of the visit. Hindi: “Hindi, English letters, or both”. Marathi: “Marathi, English letters, or both”. English: none
- The words hold what looks like a phone number, an ID number or an email. Nothing is sent, and under the field stands: “This looks like a real phone number, ID number or email. Please take it out. If you leave it in, it is hidden before anything is saved.” The next press sends

**Notes**

- The picture moves up so that the phone keyboard never covers his words.

## PracticeIndependent

**Practice: independent visit.** `/visit/:attemptId`. Trainee, active device. [Picture](pictures/PracticeIndependent.jpg), [page](html/PracticeIndependent.html), 390 px wide.

**Data:** `attempts.turn`, `attempts.signals`, `attempts.heartbeat`

| Control | Risk | Route |
|---|---|---|
| Hold to talk | safe | `attempts.turn` |

**States**

- No hints, no Copilot
- Camera covered for 5 s: “I can’t see you. Carry on if you like; the time is noted”

**Notes**

- Also drawn in the evening theme, to prove it.

## PracticeBreak

**A break.** `/visit/:attemptId`. Trainee, active device. [Picture](pictures/PracticeBreak.jpg), [page](html/PracticeBreak.html), 390 px wide.

**Data:** `attempts.pause`, `attempts.resume`

| Control | Risk | Route |
|---|---|---|
| Go back to him | safe | `attempts.resume` |
| Stop for today | safe | – |
| A real person needs help now | safe | – |

**States**

- After 30 quiet minutes the visit pauses by itself and shows this page
- A visit on one’s own: “Did something here upset you? Your trainer is a good first person to talk to.”
- “Him”, “her” or “them” by figure

**Notes**

- Never counts down, never asks why.
- “A real person needs help now” leads to the page Emergency at once.

## Emergency

**A real emergency.** `/visit/:attemptId/stop`. Trainee. [Picture](pictures/Emergency.jpg), [page](html/Emergency.html), 390 px wide.

**Data:** `attempts.pause`

| Control | Risk | Route |
|---|---|---|
| Call 112 | safe | – |
| I’m safe. Go to my visits | safe | – |

**States**

- Shown when the trainee presses the link, or when their words describe a real emergency
- “Your visit has stopped. It does not use up a try.” stands there only once the server has stopped it. Everything else is there at once, without a network too

**Notes**

- The attempt becomes stopped, and never counts.
- On a laptop the number is large text, because a call may not be possible.
- The words are not kept. In the transcript stands “These words were not kept.” Only the trainee reads that. Everybody else sees “This visit was stopped. It doesn’t use up a try.”

**When abuse stops a visit.** The same page without the number and without the link to call. It reads: “This visit stops here because of abusive language. Everyone in your care deserves your respect. It doesn’t use up a try.” For a visit that a trainer set, one sentence more: “Your trainer is told that it stopped.” One control, the usual way home.

## Leave

**Leave the visit?.** `/visit/:attemptId`. Trainee, active device. [Picture](pictures/Leave.jpg), [page](html/Leave.html), 390 px wide.

**Data:** `attempts.pause`, `attempts.finish`, `attempts.abandon`

| Control | Risk | Route |
|---|---|---|
| Keep my place | safe | `attempts.pause` |
| Go back to him | safe | – |
| Finish now and see how it went | **critical** | `attempts.finish` |
| Give up this visit | **critical** | `attempts.abandon` |

**States**

- Before the first turn: only “Leave” and “Go back to him”. Nothing is used up
- “Giving up uses one try, because you have already spoken to him.” only when the server would count one: an independent visit with words that are saved
- Words that are not saved: “Your last words are not saved yet. If you finish or give up now, they are lost.”
- “Him”, “her” or “them” by figure

**Notes**

- Finish and give up are critical: a person’s click, with a confirmation code.

## Elsewhere

**Open on another device.** `/visit/:attemptId`. Trainee, second device. [Picture](pictures/Elsewhere.jpg), [page](html/Elsewhere.html), 390 px wide.

**Data:** `attempts.get`, `attempts.move`

| Control | Risk | Route |
|---|---|---|
| Reason | safe | – |
| Your PIN | safe | – |
| Bring it here | safe | `attempts.move` |

**States**

- No reason is chosen at first, so that nobody sends one they did not give. Without one, “Bring it here” marks the field
- Same browser, tab closed by accident: one button, “Carry on”, and no signal is recorded. The title is “Your visit is still open”, then “It started at 4:10 this afternoon.” and the PIN
- A second tab of the same browser: “This visit is open in another tab”, and “Go on there. If you close that tab, it goes on here.” No button
- The first device shows: “This visit moved to another device at 4:32”, and nothing of the conversation. Below it stands the same form, with the reason, because bringing it back is a move too
- Somebody whose login is an email: “Your password” in place of “Your PIN”
- A trainer whose try-out is open on another device cannot move it. They see the title, when it started, and the button to the first page
- When it started: “this morning” before 12, “this afternoon” from 12 to 5, “this evening” from 5. On other days: “It started yesterday afternoon at 4:10” and “It started on 24 December at 4:10 in the afternoon”

**Notes**

- No words from the visit are shown here. A readable second screen would help a helper.

## VisitEnd

**The visit ends: how do you think it went?.** `/visit/:attemptId/after`. Trainee. [Picture](pictures/VisitEnd.jpg), [page](html/VisitEnd.html), 390 px wide.

**Data:** `debrief.get`, `debrief.selfRate`

| Control | Risk | Route |
|---|---|---|
| How it went, 1 to 5 | change | `debrief.selfRate` |
| What makes you say so? | change | `debrief.selfRate` |
| Show me | safe | `debrief.selfRate` |

**States**

- Feedback still preparing: the diya, “Reading your visit. About 20 seconds”, and Read the conversation
- Ended badly: “He has had enough for today” under the heading. “She” or “They” by figure
- The heading is the ending’s own wording
- Without an ending of its own: “You ended the visit here.” when the trainee finished it, and “The visit ends here.” when every turn was used
- The way home: “Go to my visits”
- No answer is chosen at first. “Show me” without one marks the five
- The conversation can be read once the question is answered, or where there is none
- Answered: “Thank you. Your answer is saved.” Until Debrief is built also “The page with your feedback is still being built. You can read the conversation now.”
- Nobody said a word: no question. “Nothing was said on this visit, so there is nothing to look at yet.”
- Where tries are counted and none was used: “It did not use up a try.”
- Given up: no question and no feedback

**Notes**

- Must be answered before any feedback is sent by the server.

## Debrief

**How it went.** `/visit/:attemptId/after`. Trainee. [Picture](pictures/Debrief.jpg), [page](html/Debrief.html), 390 px wide.

**Data:** `debrief.get`, `attempts.transcript`

| Control | Risk | Route |
|---|---|---|
| A flower | safe | `attempts.transcript` |
| Try from here | safe | `attempts.branch` |
| I disagree | safe | – |
| Compare the two paths | safe | – |
| See it through his eyes | safe | `attempts.replay` |
| What was noted on this visit | safe | `signals.get` |

**States**

- Safety concern: its own red notice comes first, after “What went well”
- Reviewed: “Reviewed by Kavita”, with the note at the top
- Partly ready (AI unavailable): rule results and the path show, and “This is what the scenario’s own rules found. The rest is still being read, and may come later.”
- A flower that was pressed opens its turn below the garland: what was said and done, and the answer
- A turn of which nothing can be told: “There was something on this visit that you did not find out, so we can’t tell you everything about this turn.”
- Something hidden was never found: “There was something on this visit that you did not find out.”, once, without a turn
- The scenario is paused: “This scenario is paused now. Your feedback stays.”
- Several trainers: “not yet reviewed by Kavita or Meena”. Free practice: “AI feedback. No person has reviewed it”
- While somebody reads the conversation and the feedback arrives: “Your feedback is ready.” and “Show me”
- The trainer changed a result: “What your trainer changed”, with the goal’s name, “Now: Shown.”, the trainer’s reason, and “The first result: Partly shown.” Without a first result, or when it would tell of something hidden, that line is missing. It stands below “This was not safe”
- Saved for reading without internet: with the chapter that installs the app

**Notes**

- Order is fixed by design section 11.3.
- At most 3 points, one at a time.
- The red notice is called “This was not safe”.
- No goals: they are for the trainer’s review. The one exception is a result that the trainer changed.

## Disagree

**I disagree.** `/visit/:attemptId/after`. Trainee. [Picture](pictures/Disagree.jpg), [page](html/Disagree.html), 390 px wide.

**Data:** `debrief.disagree`

| Control | Risk | Route |
|---|---|---|
| What was missed? | safe | – |
| Send to Kavita | safe | `debrief.disagree` |

**States**

- Sent: the point shows “You disagreed. Kavita will answer”
- Several trainers: “Kavita or Meena”
- Free practice: “A trainer reads this only if you share the visit”, “Send”, then “You disagreed. Your words are saved”
- A visit that only tries a version has no “I disagree”

**Notes**

- The Copilot can never send this; the words must be the trainee’s own.

## PathNotTaken

**The path not taken.** `/visit/:attemptId/after/path`. Trainee. [Picture](pictures/PathNotTaken.jpg), [page](html/PathNotTaken.html), 390 px wide.

**Data:** `debrief.get`, `attempts.branch`

| Control | Risk | Route |
|---|---|---|
| Go back to that moment | safe | `attempts.branch` |

**States**

- Nothing better: “We looked at every turn. There was no better path.”
- Two moments at most, never the same advice twice
- Trust that stayed the same: “Trust stayed at 4.”, “Trust would have stayed at 4.”, “Trust would have fallen only to 3.”
- A moment without a name: “The path not taken”
- The main ending only the other way: “Good care would then have been 4 good steps away. After what happened, it could no longer be reached on this visit.”
- No number for one path, or no difference: the sentence about steps is left out

**Notes**

- The two threads draw together, then part at the turn that mattered (0.7 s).
- The numbers count good steps, not turns: one turn can hold several.
- The picture is older than these words. It still says “3 turns away, not 6”.

## TryAgain

**Back at that moment.** `/visit/:attemptId`. Trainee. [Picture](pictures/TryAgain.jpg), [page](html/TryAgain.html), 390 px wide.

**Data:** `attempts.branch`, `attempts.turn`

| Control | Risk | Route |
|---|---|---|
| Hold to talk | safe | `attempts.turn` |

**States**

- Closed while an independent visit to the same person is open

**Notes**

- A branch never changes the original visit or its feedback.

## HisEyes

**Through his eyes: an order.** `/visit/:attemptId/after/his-eyes`. Trainee. [Picture](pictures/HisEyes.jpg), [page](html/HisEyes.html), 390 px wide.

**Data:** `attempts.replay`

| Control | Risk | Route |
|---|---|---|
| Next moment | safe | – |
| A flower | safe | – |
| Leave | safe | – |

**States**

- Opens with the “artistic impression” line for 3 seconds
- Rushed: his words run together and slide past before they can be read. An order: one large word, the rest lost
- Reduced motion: still pictures and words

**Notes**

- **Never frightening.** The room stays bright and she stays an ordinary, decent person having a busy morning. What he feels is confusion, and only the words and her height show it. No darkness, no blur on people, no reaching hands.
- No AI: it follows the scenario’s perception table.

## HisEyesCalm

**Through his eyes: coming to his level.** `/visit/:attemptId/after/his-eyes`. Trainee. [Picture](pictures/HisEyesCalm.jpg), [page](html/HisEyesCalm.html), 390 px wide.

**Data:** `attempts.replay`

| Control | Risk | Route |
|---|---|---|
| Next moment | safe | – |
| Leave | safe | – |

**States**

- The words arrive one at a time, at the speed she says them. Her hands stay on her lap

**Notes**

- Turn 6 of the same visit. The contrast with turn 5 is the lesson.

## Practise

**Practise on your own.** `/practise`. Trainee. [Picture](pictures/Practise.jpg), [page](html/Practise.html), 390 px wide.

**Data:** `library.list`, `attempts.start`, `attempts.list`

| Control | Risk | Route |
|---|---|---|
| Go in | safe | `attempts.start` |
| Language filter | safe | `library.list` |

**States**

- The filter is called “Language” and begins with “Every language”
- Not in your language yet: “Not in Marathi yet. In Hindi and English.”
- Nothing: “There is nobody to visit yet”
- Practice is busy today (AI limits): the visit itself says it, because nothing tells this page beforehand

**Notes**

- Closed doors say why, in the same place as the subtitle.

## Garlands

**Garlands: your progress.** `/garlands`. Trainee. [Picture](pictures/Garlands.jpg), [page](html/Garlands.html), 390 px wide.

**Data:** `insight.me`, `attempts.list`, `strengths.get`

| Control | Risk | Route |
|---|---|---|
| A garland | safe | `debrief.get` |
| Share a free visit | **critical** | `attempts.share` |
| Stop sharing | change | `attempts.unshare` |
| Delete a free visit | **critical** | `attempts.delete` |

**States**

- Empty: the shut book, “Your first garland will hang here”
- Strengths approved by the trainer are listed first, under their own heading
- AI-only and reviewed results are never mixed in one number

**Notes**

- Free visits have a menu: share with Kavita, or delete.

## Me

**Me.** `/me`. Trainee. [Picture](pictures/Me.jpg), [page](html/Me.html), 390 px wide.

**Data:** `me.get`, `me.update`, `me.switch`, `auth.signOut`

| Control | Risk | Route |
|---|---|---|
| Language | change | `me.update` |
| Day or evening | change | `me.update` |
| Sounds | change | `me.update` |
| Less movement | change | `me.update` |
| Send without asking | change | `me.update` |
| Sign out | safe | `auth.signOut` |

**States**

- Several centres: a list to switch between them
- Shared phone: “Someone else’s turn” signs out and shows the sign-in door

**Notes**

- Room quality (automatic, high, medium, still pictures) sits under Less movement.

## MeSecurity

**PIN and devices.** `/me/security`. Everyone signed in. [Picture](pictures/MeSecurity.jpg), [page](html/MeSecurity.html), 390 px wide.

**Data:** `me.changeSecret`, `me.sessions`, `me.endSession`

| Control | Risk | Route |
|---|---|---|
| Change PIN | safe | `me.changeSecret` |
| Sign out a device | safe | `me.endSession` |

**States**

- Changed: all other devices are signed out, and the page says so

**Notes**

- Closed to the Copilot.

## MyData

**My records and choices.** `/me/records`. Everyone signed in. [Picture](pictures/MyData.jpg), [page](html/MyData.html), 390 px wide.

**Data:** `me.consents`, `me.giveConsent`, `me.withdrawConsent`, `me.shares`, `me.export`, `me.delete`, `me.cancelDelete`

| Control | Risk | Route |
|---|---|---|
| Allow | **critical** | `me.giveConsent` |
| Stop | **critical** | `me.withdrawConsent` |
| Download everything about me | **critical** | `me.export` |
| Delete my account | **critical** | `me.delete` |
| Keep my account | safe | `me.cancelDelete` |

**States**

- Withdrawing says first what will stop working
- Leaving: a page with only “Keep my account” and “Download”

**Notes**

- Deleting asks for the PIN again.

## ShareStrengths

**Share my strengths.** `/me/records/share`. Trainee. [Picture](pictures/ShareStrengths.jpg), [page](html/ShareStrengths.html), 390 px wide.

**Data:** `me.shares`, `me.share`, `me.endShare`, `strengths.get`

| Control | Risk | Route |
|---|---|---|
| Who | safe | – |
| Until | safe | – |
| Share until 30 June | **critical** | `me.share` |
| Stop sharing | change | `me.endShare` |

**States**

- No supervisors at this centre: the page says so and offers nothing

**Notes**

- Shows exactly what the other person will see, taken from the same source.

## Signals

**What was noted.** `/visit/:attemptId/after/noted`. Trainee. [Picture](pictures/Signals.jpg), [page](html/Signals.html), 390 px wide.

**Data:** `signals.get`, `signals.explain`, `photos.get`

| Control | Risk | Route |
|---|---|---|
| Explain | safe | – |
| Add this | safe | `signals.explain` |

**States**

- Nothing noted: the link to this page is not shown
- Start photo, if taken, is shown here with the date it will be deleted

**Notes**

- No score, no colour, no count at the top.

## PracticeLaptop

**Practice on a laptop.** `/visit/:attemptId`. Trainee, active device. [Picture](pictures/PracticeLaptop.jpg), [page](html/PracticeLaptop.html), 1280 px wide.

**Data:** `attempts.turn`

| Control | Risk | Route |
|---|---|---|
| What do you say? | safe | – |
| Say it to him | safe | `attempts.turn` |
| Hold to talk (space) | safe | `attempts.turn` |
| Break (B) | safe | `attempts.pause` |
| Come down (arrow down) | safe | `attempts.turn` |

**States**

- Same states as the phone

**Notes**

- His strip sits beside him, never over his face or hands.

## DebriefLaptop

**How it went, on a laptop.** `/visit/:attemptId/after`. Trainee. [Picture](pictures/DebriefLaptop.jpg), [page](html/DebriefLaptop.html), 1280 px wide.

**Data:** `debrief.get`

| Control | Risk | Route |
|---|---|---|
| A flower | safe | `attempts.transcript` |
| Try again from here | safe | `attempts.branch` |
| I disagree | safe | – |
| See it through his eyes | safe | `attempts.replay` |

**States**

- Same states as the phone

**Notes**

- Left and right arrow keys move along the garland.
- Same order as on the phone. The path not taken stands beside it.

# Trainer

## Queue

**To review.** `/review`. Trainer. [Picture](pictures/Queue.jpg), [page](html/Queue.html), 1280 px wide.

**Data:** `review.queue`, `batches.list`

| Control | Risk | Route |
|---|---|---|
| Waiting, Reviewed, Everything | safe | `review.queue` |
| Batch | safe | `review.queue` |
| Open a visit | safe | `review.get` |
| Mark several as reviewed | safe | – |

**States**

- Empty: the stool, “Nobody is waiting for you”
- Order: safety, disagreement, unsure, oldest. It cannot be changed, and the page says why on hover

**Notes**

- J and K move the line, Enter opens it.

## Review

**Reviewing one visit.** `/review/:attemptId`. Trainer. [Picture](pictures/Review.jpg), [page](html/Review.html), 1280 px wide.

**Data:** `review.get`, `signals.get`, `photos.get`, `review.comment`

| Control | Risk | Route |
|---|---|---|
| Go to turn 3 | safe | – |
| Change a result | safe | – |
| Add a comment here | change | `review.comment` |
| Look at the start photo | safe | `photos.get` |
| Mark as reviewed | **critical** | `review.complete` |
| Next visit | safe | `review.queue` |

**States**

- Disagreement: the trainee’s words sit above the result they are about
- Which AI models and versions were used: a line at the bottom of the page
- Photo opening is written to the activity log

**Notes**

- Numbers are shown to trainers. Trainees see them only after the visit.
- The two columns stack on a small screen: conversation first.

## ReviewFirst

**You score first.** `/review/:attemptId`. Trainer. [Picture](pictures/ReviewFirst.jpg), [page](html/ReviewFirst.html), 1280 px wide.

**Data:** `review.get`, `review.scores`

| Control | Risk | Route |
|---|---|---|
| A result for each goal | safe | – |
| Save and show the AI’s view | safe | `review.scores` |

**States**

- After saving: both views side by side, with differences marked in words

**Notes**

- Closed to the Copilot: the trainer’s own judgement is the point.
- The flowers come from rules, not AI, so they stay visible.

## Override

**Change a result.** `/review/:attemptId`. Trainer. [Picture](pictures/Override.jpg), [page](html/Override.html), 1280 px wide.

**Data:** `review.override`

| Control | Risk | Route |
|---|---|---|
| Your result | safe | – |
| Why | safe | – |
| Turns | safe | – |
| Change to Shown | **critical** | `review.override` |

**States**

- The button names the new result
- Saved: both results stay visible for good

**Notes**

- A reason is required.

## ReviewDone

**Mark as reviewed.** `/review/:attemptId`. Trainer. [Picture](pictures/ReviewDone.jpg), [page](html/ReviewDone.html), 1280 px wide.

**Data:** `review.complete`

| Control | Risk | Route |
|---|---|---|
| Strengths | safe | – |
| Note | safe | `review.comment` |
| Mark as reviewed | **critical** | `review.complete` |

**States**

- Done: “Reviewed. Asha has been told”, and the next visit opens

## GroupReview

**Mark several as reviewed.** `/review/group`. Trainer. [Picture](pictures/GroupReview.jpg), [page](html/GroupReview.html), 1280 px wide.

**Data:** `review.queue`, `review.completeGroup`

| Control | Risk | Route |
|---|---|---|
| Mark 3 as reviewed | **critical** | `review.completeGroup` |

**States**

- After: what was marked, and what was skipped and why

**Notes**

- At most 30 at once.

## Assignments

**Assignments.** `/assignments`. Trainer. [Picture](pictures/Assignments.jpg), [page](html/Assignments.html), 1280 px wide.

**Data:** `assignments.list`

| Control | Risk | Route |
|---|---|---|
| Set a visit | safe | – |
| Open, Drafts, Closed | safe | `assignments.list` |
| Open this one | safe | – |

**States**

- Empty: the shut book, “Set your first visit”
- Its scenario is paused: “Paused” beside the name

## AssignmentNew

**Set a visit, by hand.** `/assignments/new`. Trainer. [Picture](pictures/AssignmentNew.jpg), [page](html/AssignmentNew.html), 1280 px wide.

**Data:** `scenarios.list`, `batches.list`, `assignments.create`, `assignments.open`, `assignments.update`

| Control | Risk | Route |
|---|---|---|
| Which visit | change | – |
| For | change | – |
| Due | change | – |
| Kind | change | – |
| Languages | change | – |
| They answer by | change | – |
| Tries | change | – |
| Camera | change | – |
| In class, with a code | change | – |
| Open to Batch 3 | change | `assignments.open` |
| Save as draft | change | `assignments.create` |

**States**

- A day in the past: “That day has passed. Choose today or later”, under the date
- Language not approved for this scenario: listed, with why it can’t be chosen
- Some people only: a list with search

**Notes**

- Opening an assignment is not a critical action, so the Copilot may finish it if asked to.

## CopilotAssign

**The Copilot sets a visit.** `/assignments/new`. Trainer. [Picture](pictures/CopilotAssign.jpg), [page](html/CopilotAssign.html), 1280 px wide.

**Data:** `copilot.start`, `copilot.step`, `copilot.stop`

| Control | Risk | Route |
|---|---|---|
| Pause | safe | `copilot.stop` |
| Message | safe | `copilot.step` |

**States**

- Show me: the sparrow flies 0.6 s, lands, and types letter by letter
- Guide me: the sparrow lands, looks down and waits, and the control wears a marigold ring
- Just do it: no sparrow, the list ticks

**Notes**

- The field being filled shows the same focus ring a person would see.
- Any key, click or mouse movement by the person pauses it at once.

## CopilotStops

**The Copilot stops for a person.** `/scenarios/:id/versions/:n`. Trainer. [Picture](pictures/CopilotStops.jpg), [page](html/CopilotStops.html), 1280 px wide.

**Data:** `copilot.step`, `me.confirm`, `versions.publish`, `versions.compare`

| Control | Risk | Route |
|---|---|---|
| Publish version 3 | **critical** | `versions.publish` |
| Not today | safe | – |

**States**

- Pressed by the person: “Version 3 is published. You can set it now.” with “Set a visit”, and the Copilot reports what the server confirmed
- Approved on another day: “Approved by … on 3 December.” Without a reviewer: “No reviewer was needed.”
- Any other version: “Version 2 is paused.”, what changed, and no button to publish

**Notes**

- Two locks: the browser refuses critical controls, and the server asks for a confirmation code that only a real press can get.
- Above the button, with or without the Copilot: “Once it is published, this version can never be changed. To change something, you make a new version.”
- The list of scenarios opens an approved version here.

## CopilotBar

**The Copilot, small and voice.** `Any staff page`. Everyone signed in. [Picture](pictures/CopilotBar.jpg), [page](html/CopilotBar.html), 1280 px wide.

**Data:** `copilot.start`, `speech.toText`, `speech.audio`

| Control | Risk | Route |
|---|---|---|
| Stop | safe | `copilot.stop` |
| Open | safe | – |

**States**

- Bar while working; panel when it needs an answer
- Speaking over it stops it
- Names, dates and numbers are read back before they are used

**Notes**

- Drawn together to save space. Only one of the two is ever on screen.

## AssignmentProgress

**One assignment.** `/assignments/:id`. Trainer. [Picture](pictures/AssignmentProgress.jpg), [page](html/AssignmentProgress.html), 1280 px wide.

**Data:** `assignments.get`, `assignments.progress`, `assignments.classCode`, `assignments.update`, `assignments.close`, `assignments.reopen`

| Control | Risk | Route |
|---|---|---|
| More time | change | `assignments.update` |
| Close it | change | `assignments.close` |
| Open again | change | `assignments.reopen` |
| Give one person more time | change | `assignments.update` |
| New code | change | `assignments.classCode` |
| Review | safe | `review.get` |

**States**

- No words from unfinished visits are ever shown here
- Closed: “Open again” replaces “Close it”
- Its scenario is paused: “Its scenario is paused. Nobody can start it now. People who are inside can finish.”

**Notes**

- The class code shows only for visits done in class.

## BatchPage

**A batch.** `/batches/:id`. Trainer, centre manager. [Picture](pictures/BatchPage.jpg), [page](html/BatchPage.html), 1280 px wide.

**Data:** `batches.list`, `batches.get`, `insight.batch`, `people.list`, `people.get`, `strengths.get`, `export.records`, `people.resetSecret`

| Control | Risk | Route |
|---|---|---|
| Download records | **critical** | `export.records` |
| New sign-in code | safe | `people.resetSecret` |
| A person | safe | `people.get` |

**States**

- Under 5 people: counts only, no shares
- A person opens on the right: finished visits, approved strengths

**Notes**

- Reviewed and AI-only results are never added together in words.
- A manager also sees Change and Archive (batches.update, batches.archive).

## NewCode

**A new sign-in code.** `/batches/:id`. Trainer, centre manager. [Picture](pictures/NewCode.jpg), [page](html/NewCode.html), 1280 px wide.

**Data:** `people.resetSecret`

| Control | Risk | Route |
|---|---|---|
| Copy | safe | – |
| I’ve given it to her | safe | – |

**Notes**

- The Copilot never sees this page: codes are secrets.

## TrainerPractice

**Try a visit yourself.** `/try`. Trainer, content reviewer. [Picture](pictures/TrainerPractice.jpg), [page](html/TrainerPractice.html), 1280 px wide.

**Data:** `library.list`, `attempts.start`

| Control | Risk | Route |
|---|---|---|
| Go in | safe | `attempts.start` |

**States**

- Saving a draft ends its open tries, and says so

# Studio

## Scenarios

**Scenarios.** `/scenarios`. Trainer, content reviewer, centre manager. [Picture](pictures/Scenarios.jpg), [page](html/Scenarios.html), 1280 px wide.

**Data:** `scenarios.list`, `scenarios.create`, `scenarios.get`, `versions.create`, `versions.suspend`, `versions.restore`, `versions.retire`, `versions.discard`

| Control | Risk | Route |
|---|---|---|
| New scenario | change | `scenarios.create` |
| Draft one with the Copilot | safe | – |
| Search | safe | `scenarios.list` |
| New version | change | `versions.create` |
| Pause a scenario | **critical** | `versions.suspend` |
| Start it again | **critical** | `versions.restore` |
| Retire it | **critical** | `versions.retire` |
| Throw away a draft | **critical** | `versions.discard` |

**States**

- The menu at the end of a line holds pause, retire and throw away. Pause and starting again ask why; the other two say what happens
- No scenarios yet: a trainer reads “Press “New scenario” to write the first one.”, others “Scenarios stand here once a trainer has written one.”

**Notes**

- “Paused” is the word on screen for suspended.

## Studio

**Studio: the map.** `/scenarios/:id/versions/:n/map`. Trainer. [Picture](pictures/Studio.jpg), [page](html/Studio.html), 1280 px wide.

**Data:** `versions.get`, `versions.save`

| Control | Risk | Route |
|---|---|---|
| A moment | safe | – |
| Name | change | `versions.save` |
| What his body does | change | `versions.save` |
| Add a rule | change | `versions.save` |
| Try it | safe | `attempts.start` |
| Send for review | change | `versions.submit` |

**States**

- Someone else saved: “Ravi changed this 2 minutes ago”, and both versions side by side
- Published versions open read-only, with “Make version 4”
- Zoom by wheel, pinch or plus and minus

**Notes**

- The map can also be read and edited as a plain list, for keyboards and small screens.
- Editing a rule reads as a sentence: when, if, then.

## StudioPeople

**Studio: people and secrets.** `/scenarios/:id/versions/:n/people`. Trainer. [Picture](pictures/StudioPeople.jpg), [page](html/StudioPeople.html), 1280 px wide.

**Data:** `versions.save`

| Control | Risk | Route |
|---|---|---|
| Age, speech, figure, languages | change | `versions.save` |
| Add a fact | change | `versions.save` |
| What he lets slip | change | `versions.save` |
| Words that give it away | change | `versions.save` |
| Opens when | change | `versions.save` |

**States**

- At most 10 secrets and 2 people
- Under “What Mr. Joshi is like”: “What you write here goes to an AI service. Never name a real centre, trainer or patient.”

**Notes**

- This page teaches the central idea: a secret is never sent to the AI, only its “slip”.

## StudioWords

**Studio: words in each language.** `/scenarios/:id/versions/:n/words`. Trainer. [Picture](pictures/StudioWords.jpg), [page](html/StudioWords.html), 1280 px wide.

**Data:** `versions.save`

| Control | Risk | Route |
|---|---|---|
| A line | change | `versions.save` |
| Suggest one | change | – |

**States**

- A language stays off until every line exists and a reviewer has approved it

**Notes**

- Suggested lines are marked “written by AI” until someone edits or accepts them.

## StudioGoals

**Studio: goals.** `/scenarios/:id/versions/:n/goals`. Trainer. [Picture](pictures/StudioGoals.jpg), [page](html/StudioGoals.html), 1280 px wide.

**Data:** `frameworks.get`, `frameworks.list`, `goals.list`, `goals.create`, `goals.update`, `versions.save`

| Control | Risk | Route |
|---|---|---|
| Add a goal | change | `versions.save` |
| Write a centre goal | change | `goals.create` |
| What shows it | change | `versions.save` |

**States**

- Course goals show their source link and the day it was last checked

**Notes**

- Course wording can never be edited here.

## StudioCheck

**Studio: the checker.** `/scenarios/:id/versions/:n/check`. Trainer, content reviewer. [Picture](pictures/StudioCheck.jpg), [page](html/StudioCheck.html), 1280 px wide.

**Data:** `versions.check`, `versions.submit`

| Control | Risk | Route |
|---|---|---|
| Fix it | safe | – |
| Play the steps | safe | – |
| Send for review | change | `versions.submit` |

**States**

- Nothing wrong: “Nothing is broken. 736 situations walked”, and Send for review becomes the clay button
- Too large: “Too many situations to walk. Use a ceiling instead of once”
- “Send for review” opens a box: “Send version 3 for review?”, “Nobody can change it until the reviewer has decided.”, “What should the reviewer look at?”, which may stay empty, “Send it” and “Not now”
- At the top of a draft that came back: “Neha Joglekar sent this back: “…””. Of a paused version: “Paused: “…””
- At the top, “Decide on it” for a reviewer while it is in review, and “Go to publishing” for a trainer once it is approved

**Notes**

- Runs in the browser while you type; the server repeats it before review.
- Sentences come from finding codes CHK-01 to CHK-24. The page has a sentence for every code. They stand in the word pack.

## StudioSwarm

**Studio: the swarm.** `/scenarios/:id/versions/:n/swarm`. Trainer. [Picture](pictures/StudioSwarm.jpg), [page](html/StudioSwarm.html), 1280 px wide.

**Data:** `versions.get`

| Control | Risk | Route |
|---|---|---|
| Send them again | safe | – |
| Go to Listening | safe | – |

**States**

- Points stream along the lines for about 6 seconds, gather, then settle at the endings
- Reduced motion: the end result only

**Notes**

- The studio goes dark for this one view, so that the points can be seen.
- Runs in a background worker in the browser.

## Drafting

**Drafting a scenario with the Copilot.** `/scenarios/:id/drafting`. Trainer. [Picture](pictures/Drafting.jpg), [page](html/Drafting.html), 1280 px wide.

**Data:** `drafting.start`, `drafting.get`, `drafting.answer`, `drafting.stop`

| Control | Risk | Route |
|---|---|---|
| The outline | change | – |
| Write the scenario | change | `drafting.answer` |
| Stop | safe | `drafting.stop` |

**States**

- Writing: each finished step ticks, with the diya beside the current one
- Still broken after 4 repairs: handed over as a draft with the findings listed

**Notes**

- AI writes, the checker proves it wrong, AI repairs it, and a person decides.

# Reviewer and centre

## ContentReview

**Deciding on a scenario.** `/reviews/:scenarioId/:n`. Content reviewer. [Picture](pictures/ContentReview.jpg), [page](html/ContentReview.html), 1280 px wide.

**Data:** `scenarios.list`, `versions.get`, `versions.compare`, `versions.decide`, `versions.check`

| Control | Risk | Route |
|---|---|---|
| Try it | safe | `attempts.start` |
| Decision | safe | – |
| Why | safe | – |
| Languages I have read | safe | – |
| Before you approve, four boxes | safe | – |
| Approve version 3 | **critical** | `versions.decide` |

**States**

- Own scenario: “You wrote this, so someone else must decide.”, and no decision
- Demo account: a line says no real professional reviewed this
- The first version: “This is the first version. Read all of it.” instead of what changed
- A decision made before, such as why it was sent back, stands under “Decided before”
- “Send back to …” asks only why. Approving also needs a language and all four boxes: “Tick each language that you have read.”, “Tick all four, or send it back and say why.”
- A language with a line missing cannot be ticked: “Something in it is not written yet.”
- Changed since it was opened: “Version 3 has changed since you opened it. Read it again.”, and everything is empty again
- After the press: “Version 3 is approved. A trainer can publish it now.” or “Version 3 is a draft again. … can read why.”

**Notes**

- A language is switched on only if the reviewer has read it.
- The four boxes, under “Before you approve”: “Nobody here is a stereotype of their age, region, gender or religion.”, “We meet the person first, and the illness second.”, “Nobody is made the butt of a joke.”, “Every fact about care has a source that I have looked at.” They are not saved, and are empty on each visit to the page.
- “Try it” is a visit of kind `preview` with exactly this version, in a language that is chosen beside it. The end of the visit, leaving it and its stop lead “Back to the review”.
- Each change is one sentence. “Read all of it” leads to the version in the studio, and stands in place of “See the map” until the map is built. The picture is older.
- `/reviews` is the list behind “Waiting for you”: name and version, who made it, since when, and “Decide”. Empty: “Nothing is waiting for you.” The number in the menu counts the same list. Whoever only reviews begins here.

## Centre

**Centre overview.** `/centre`. Centre manager. [Picture](pictures/Centre.jpg), [page](html/Centre.html), 1280 px wide.

**Data:** `centre.get`, `insight.centre`, `review.patterns`

| Control | Risk | Route |
|---|---|---|
| Look | safe | – |
| From and to dates | safe | `insight.centre` |

**States**

- A new centre: three steps in order. Invite trainers, make a batch, invite trainees

**Notes**

- No trainee is named here. A manager sees patterns, not conversations.
- How often trainers change AI results sits under Trainers (review.patterns).

## People

**People.** `/centre/people`. Centre manager. [Picture](pictures/People.jpg), [page](html/People.html), 1280 px wide.

**Data:** `people.list`, `people.get`, `people.rename`, `people.setRoles`, `people.remove`, `people.resetSecret`, `batches.list`, `batches.get`, `batches.update`

| Control | Risk | Route |
|---|---|---|
| Invite people | safe | – |
| Search | safe | `people.list` |
| Correct the name | change | `people.rename` |
| Change what she does | **critical** | `people.setRoles` |
| Move to another batch | change | `batches.update` |
| New sign-in code | safe | `people.resetSecret` |
| Remove, and hand over her work | **critical** | `people.remove` |

**States**

- Last manager: “Name another manager first”
- Trainer with open work: choose who takes it over
- Only trainees can be moved to another batch

**Notes**

- The picture is older. Its menu does not show “Correct the name” and “Move to another batch”.

## Invite

**Invite people.** `/centre/people/invite`. Centre manager. [Picture](pictures/Invite.jpg), [page](html/Invite.html), 1280 px wide.

**Data:** `people.invite`, `batches.list`

| Control | Risk | Route |
|---|---|---|
| They will be | safe | – |
| Batch | safe | – |
| Names | safe | – |
| Invite 3 trainees | **critical** | `people.invite` |

**States**

- One line is wrong: nobody is invited, and that line says why
- Staff: email addresses instead of names

**Notes**

- All or nothing.

## InviteCodes

**Sign-in cards.** `/centre/people/invite/cards`. Centre manager. [Picture](pictures/InviteCodes.jpg), [page](html/InviteCodes.html), 1280 px wide.

**Data:** `people.invite`

| Control | Risk | Route |
|---|---|---|
| Print | safe | – |
| Done | safe | – |

**States**

- Leaving without printing asks once

**Notes**

- Prints four cards to an A4 page, black on white.

## Coverage

**What the course asks, and what we have.** `/centre/coverage`. Trainer, content reviewer, centre manager. [Picture](pictures/Coverage.jpg), [page](html/Coverage.html), 1280 px wide.

**Data:** `coverage.get`, `frameworks.list`, `frameworks.get`, `goals.list`, `goals.create`, `goals.update`

| Control | Risk | Route |
|---|---|---|
| Source | safe | – |
| Add a goal | change | `goals.create` |
| Change a goal | change | `goals.update` |

**States**

- Two course versions: a switch between them

**Notes**

- Official wording is copied, never shortened, edited or generated.

## Access

**Evidence access.** `/centre/access`. Centre manager. [Picture](pictures/Access.jpg), [page](html/Access.html), 1280 px wide.

**Data:** `grants.list`, `grants.create`, `grants.end`

| Control | Risk | Route |
|---|---|---|
| Assessor | safe | – |
| Choose visits | safe | – |
| Until | safe | – |
| Give access until 15 January | **critical** | `grants.create` |
| End now | change | `grants.end` |

**States**

- Assessor also trains one of them: “Ritu is Farhan’s trainer, so she can’t assess him”

**Notes**

- Consent-based sharing with care supervisors belongs to the trainee, not to the manager.

## Activity

**Activity.** `/centre/activity`. Centre manager. [Picture](pictures/Activity.jpg), [page](html/Activity.html), 1280 px wide.

**Data:** `audit.list`

| Control | Risk | Route |
|---|---|---|
| Who | safe | `audit.list` |
| From, To | safe | `audit.list` |

**States**

- A line opens to show before and after

**Notes**

- Everything the Copilot did carries its name beside the person’s.

## CentreSettings

**Centre settings.** `/centre/settings`. Centre manager. [Picture](pictures/CentreSettings.jpg), [page](html/CentreSettings.html), 1280 px wide.

**Data:** `centre.get`, `centre.update`

| Control | Risk | Route |
|---|---|---|
| Name | change | `centre.update` |
| Languages | change | `centre.update` |
| Keep visits for | change | `centre.update` |
| Tries | change | `centre.update` |
| Publish without a reviewer | change | `centre.update` |
| Save | change | `centre.update` |

**States**

- Keeping for less time: says how many visits will be removed, and when

## BatchEdit

**A batch, for the manager.** `/centre/batches`. Centre manager. [Picture](pictures/BatchEdit.jpg), [page](html/BatchEdit.html), 1280 px wide.

**Data:** `batches.list`, `batches.create`, `batches.update`, `batches.archive`

| Control | Risk | Route |
|---|---|---|
| New batch | change | `batches.create` |
| Name, course, trainers | change | `batches.update` |
| Archive | **critical** | `batches.archive` |

**States**

- Open assignments: “Close 2 assignments first”, with links

**Notes**

- The picture is older. It was drawn before Archive became critical.

# Outside and platform

## Assessor

**Evidence for an assessor.** `/evidence/:attemptId`. External assessor. [Picture](pictures/Assessor.jpg), [page](html/Assessor.html), 1280 px wide.

**Data:** `grants.mine`, `review.get`, `signals.get`, `strengths.get`

| Control | Risk | Route |
|---|---|---|
| A visit | safe | `review.get` |

**States**

- Access ended: “Your access ended on 15 January. Ask the centre if you need more time”
- List of visits: one table, with name, visit and end date

**Notes**

- Never shows drafts, exact numbers, hidden facts or photos.

## Supervisor

**Strengths shared with a care supervisor.** `/shared`. Care supervisor. [Picture](pictures/Supervisor.jpg), [page](html/Supervisor.html), 1280 px wide.

**Data:** `shared.list`, `strengths.get`, `refreshers.request`

| Control | Risk | Route |
|---|---|---|
| Topic | change | – |
| Why | change | – |
| Ask Asha | change | `refreshers.request` |

**States**

- Nobody has shared: the stool, and how people share

**Notes**

- Nothing here may be used as a hiring score, and there is no number to use.

## Operator

**Centres on the platform.** `/platform`. Platform operator. [Picture](pictures/Operator.jpg), [page](html/Operator.html), 1280 px wide.

**Data:** `centres.list`, `centres.create`, `centres.managerLink`, `frameworks.list`, `frameworks.create`

| Control | Risk | Route |
|---|---|---|
| Add a centre | **critical** | `centres.create` |
| New manager link | **critical** | `centres.managerLink` |
| Add a course version | change | `frameworks.create` |

**States**

- Code already used: says so under the field

## Usage

**Free limits used today.** `/platform/usage`. Platform operator. [Picture](pictures/Usage.jpg), [page](html/Usage.html), 1280 px wide.

**Data:** `platform.usage`, `health.ready`

| Control | Risk | Route |
|---|---|---|
| Day | safe | `platform.usage` |

**States**

- Everything used: a notice at the top, and what trainees see now

# Copilot and states

## CopilotPhone

**Copilot on a phone.** `Any page except a visit`. Everyone signed in. [Picture](pictures/CopilotPhone.jpg), [page](html/CopilotPhone.html), 390 px wide.

**Data:** `copilot.start`, `copilot.step`, `copilot.stop`, `copilot.runs`

| Control | Risk | Route |
|---|---|---|
| Message | safe | `copilot.start` |
| Hold to talk | safe | `speech.toText` |
| Shrink | safe | – |
| Close | safe | `copilot.stop` |

**States**

- Listening, thinking, speaking, asking, working, waiting for you, done, could not do it
- Off: “I’m away while your independent visit is open”

**Notes**

- Opens from the sparrow in 0.4 s and returns to it.

## Errors

**When something goes wrong.** `Any page`. Everyone. [Picture](pictures/Errors.jpg), [page](html/Errors.html), 390 px wide.

**Data:** `health.ready`

| Control | Risk | Route |
|---|---|---|
| Try again | safe | – |
| Read them | safe | – |

**States**

- No internet, as drawn
- Something broke on our side: “Something broke here, not on your side”, with a code to tell us
- Not found: “There is no room here”, and the way home
- Not allowed: “This page belongs to trainers”

**Notes**

- The radio crackles once, only if sound is on.

## Waking

**The server is waking up.** `Any page`. Everyone. [Picture](pictures/Waking.jpg), [page](html/Waking.html), 390 px wide.

**Data:** `health.live`

**States**

- Under 1 second: nothing is shown
- 1 to 5 seconds: the diya alone
- Longer: as drawn, with the honest reason

**Notes**

- The free server sleeps. We say so.

## QueueEvening

**To review, evening.** `/review`. Trainer. [Picture](pictures/QueueEvening.jpg), [page](html/QueueEvening.html), 1280 px wide.

**Data:** `review.queue`

**States**

- Same page. Drawn to prove the evening theme on working screens

## QueuePhone

**To review, on a phone.** `/review`. Trainer. [Picture](pictures/QueuePhone.jpg), [page](html/QueuePhone.html), 390 px wide.

**Data:** `review.queue`

**States**

- Side navigation becomes a row on top; the table scrolls sideways in its own box

**Notes**

- Trainers can review on a phone. The studio is for laptops, and says so on a small screen: “The studio is made for a laptop. You can read and write here too, but a wide screen makes it easier.”

## PauseScenario

**Pausing a scenario.** `/scenarios`. Trainer (own), content reviewer, centre manager. [Picture](pictures/PauseScenario.jpg), [page](html/PauseScenario.html), 1280 px wide.

**Data:** `versions.suspend`, `me.confirm`

| Control | Risk | Route |
|---|---|---|
| Why | safe | – |
| Pause it | **critical** | `versions.suspend` |
| Keep it running | safe | – |

**States**

- The pattern for every critical dialog: what happens, to whom, why, and a button that names the act

**Notes**

- Red clay is used only for acts that stop or remove something.
- It does not say how many people are inside: “People who are inside can finish.”

---

# Checks done on Day 0

| Check | Result |
|---|---|
| Every route in the API contract appears on at least one screen | 129 of 129 |
| Every control on a critical route is marked critical, and no other is | Pass, 29 controls |
| Every link between screens leads to a screen | Pass |
| Every field has a name for screen readers; no id is used twice on a page | Pass |
| No text under 14 px; nothing wider than its screen; nothing hidden under the bottom bar | Pass, measured in a browser |
| Claude looked at every screen | Faults found and fixed: stretched radio buttons, a map wider than its box, a safety example that broke the scenario's own rules |

**Not checked yet:** real phones, real screen readers, 200% zoom, Hindi and Marathi versions of the interface itself, and any person but Claude and Tanuj.

**Pictures still to be made:** Mrs. Rao, Mrs. Fernandes and Meera with their rooms; a door for each home; the thirteen other poses of Mr. Joshi.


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
