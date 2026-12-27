# CareSim

**Practise the hard conversation before the real one.**

Mr. Joshi is 78, has dementia, and does not want a bath. What do you say?

CareSim is a web app where home-care trainees in India practise moments like this with a simulated patient, by voice or text, in English, Hindi, Hinglish or Marathi. He reacts to how he is treated. Afterwards the trainee sees the exact line that helped or hurt, and a better one to try. Trainers write the scenarios, set them, and have the final say.

![Mr. Joshi at home, before the first word](docs/05-screens/pictures/Main.jpg)

## Status

**Being built, not online yet.** The rules engine, the scenario checker, sign-in, the centre's pages, setting visits, the saving of every turn and Mr. Joshi's moving room work and are tested. Still missing: the AI that listens and answers, the page where a visit is played, and the feedback after it. Progress is in [`docs/status.md`](docs/status.md).

## How it works

AI listens and AI speaks, but AI never decides.

1. A model turns the trainee's words into named events, each with a quote as proof.
2. A rules engine with no AI in it decides what those events change.
3. A second model speaks as the patient, knowing only what the rules have unlocked.

So every result can be explained, replayed and tested.

| Part | Why it is interesting |
|---|---|
| Scenario checker | Walks every situation a scenario can reach and finds dead ends, loopholes and secrets that can never come out |
| Turn saving | No lost, doubled or forked turns, through crashes, retries and two devices |
| Copilot | Works the real screen like a person, and cannot press a critical button |
| The clay home | A small Indian home, sculpted by script, whose light and mood follow the patient's trust |
| Path not taken | Calculates how the visit would have gone with a better line |

Built with TypeScript, Next.js, React, Express, MongoDB and Three.js.

## The design

| Document | What it covers |
|---|---|
| [Product spec](docs/01-product-spec.md) | What it is, for whom, and the plan |
| [System design](docs/02-system-design.md) | How everything behaves, and 23 rules that must never be broken |
| [API contract](docs/03-api-contract.md) | 129 routes |
| [Design system](docs/04-design-system.md) | The painted-wall look, components and motion |
| [Screens](docs/05-screens/README.md) | 90 screens: words, controls and states |
| [Verification](docs/verification/README.md) | Prototypes that tested the design before building |

## What this is not

Every person, centre and visit here is made up. The scenarios are not clinically reviewed, and the app says so. CareSim makes no claim that practice here improves care.

A personal project by [Tanuj Bhide](https://github.com/tanujb03).
