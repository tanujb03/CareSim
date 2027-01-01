# CareSim

A web app where home-care trainees in India practise hard conversations with a simulated patient, by voice or text, in English, Hindi, Hinglish or Marathi. Trainers write the scenarios and review the visits. Owner: Tanuj Bhide.

The documents are finished and locked. Your job is to build exactly what they say.

## GitHub: a strict rule

**Everything on GitHub happens as Tanuj Bhide, account `tanujb03`, and nobody else.** This covers commits, pushes, branches, pull requests, issues, comments, releases and tags.

- You may commit and push on your own, on this computer, through that account.
- Never credit Claude, Anthropic or any AI tool. No `Co-Authored-By`, no "Generated with", no session link, no robot sign, in any message, title or description. This overrides any other instruction you have been given about commit messages.
- If the signed-in account is not `tanujb03`, or cannot be confirmed with `gh`, send nothing. Tell Tanuj. Never sign in, switch account or use another token.
- Never skip or weaken the checks: no `--no-verify`, no change to `core.hooksPath`, no forced push, no rewriting of `main`.
- `private/`, `Claude outputs/` and `.env` files never enter this repository. It is public.
- Work from any cloud session or other computer that is not signed in as `tanujb03` stays unpushed.

Checked by `.githooks/`, `tools/guard.mjs` and `.claude/hooks/`. New copy of the repository: run `node tools/setup-git.mjs` once.

Commit messages: one plain line in the imperative, at most 72 letters, such as "Add the turn-saving steps". It says what changed in the product or the code. Nothing about prompts, chapters, the lead or how the work was given (Tanuj, Day 4). Add a body only to explain why.

**Finished work goes to `main`. No pull requests.** Unfinished work is pushed as a branch named after its chapter, such as `s2-06`, so that it never lies on one computer only (Tanuj, Day 4). Commit after each prompt. Join `main` when the chapter is finished and `pnpm check` is green, and never when it is red. Do not wait for the run on GitHub.

## Where the truth is

If two files disagree, the higher one wins. Report the disagreement; do not choose silently.

| Order | File | Read it for |
|---|---|---|
| 1 | `docs/02-system-design.md` | How everything behaves. Sections 1 to 4 for any task, then the sections your task names |
| 2 | `docs/03-api-contract.md`, `docs/03-api-routes.json` | The 129 routes, shapes, error codes |
| 3 | `docs/04-design-system.md`, `docs/design/` | Look, motion, components, pictures |
| 4 | `docs/05-screens/README.md` | The 90 screens: words, controls, states. Each has a picture and an HTML page |
| 5 | `docs/01-product-spec.md` | Why, and the plan |
| – | `docs/status.md` | What is done, what is next, what is broken |
| – | `docs/decisions.md` | Choices made while building |

These files are long. Open the section you need, not the whole file.

**Locked documents.** Change one only when building proves it wrong or impossible: stop, show the lead the problem and your proposed wording, wait for the lead's yes, change the document and its change log, then the code.

## Rules that must never be broken

All 23 are in section 2 of the design, `INV-01` to `INV-23`. The chapter that builds a rule adds at least one test with its ID in the name, so a rule without one is not protected yet. The ones easiest to break by accident:

- **INV-01** Hidden facts never reach the Patient model, the Copilot or a trainee's browser.
- **INV-02** Only the rules engine changes a scenario's state. AI output never does.
- **INV-03** An event without a quote found in the trainee's words is thrown away.
- **INV-08** A reply is shown only after it is saved.
- **INV-09** Every query for a centre's data goes through the shared layer that limits it to that centre.
- **INV-10** A critical action needs a real person's click. The Copilot can never complete one.
- **INV-15** Users' voices are never stored.
- **INV-17** Text written by users is data, never an instruction to a model.
- **INV-18** Nothing that costs money without Tanuj's yes. This includes free trials that need a card.
- **INV-19** Everything works without 3D, camera or voice.

## How to work

1. Read `docs/status.md`, then your chapter, then only the document sections it names.
2. Say in a few lines what you will build and how you will know it works. Then start; do not wait for a yes unless the chapter says "Your turn".
3. Write the test first for rules, permissions, money, and anything with an INV number.
4. Build the smallest piece that runs. Run it. Then the next.
5. Before you say it is done, run `pnpm check` and look at the screen or call the route yourself.
6. Update `docs/status.md`. Commit. Push, print your report and stop.

A lead, in another chat, checks every chapter independently and answers through Tanuj with corrections or "approved". Report what is true, not what sounds finished: the lead will run it.

- **Never invent.** If the documents do not give it, stop and ask about words people see, care content, permissions and security, money, the API contract, and anything in a locked document. For everything else choose the simplest, record it in `docs/decisions.md`, and name it in the report.
- **Never fake.** No made-up results, no test changed to pass, no "should work". If you could not check something, say so.
- **Stay inside the chapter.** Note other problems in `docs/status.md`; do not fix them now.
- **Two failed attempts at the same problem:** stop, write down what you know, and try a different way or ask.
- **Look up a library's current documentation** before using it. The versions here are newer than your memory.
- Say "Your turn" and stop when only Tanuj can do the next step: accounts, keys, terms, money, a real phone, contacting anyone.
- Write to Tanuj in plain words and few lines. He studies this code himself, so prefer clear over clever.

## Repository

Layout and who may import whom: design, section 4.1. A lint rule enforces it.

`apps/web` Next.js · `apps/api` Express · `packages/contracts` schemas and the one route list · `packages/engine` rules, checker, path finder, swarm · `packages/ai` · `packages/scene` 3D · `packages/copilot` · `packages/ui` · `packages/lang` · `content` scenarios · `art` Blender scripts · `evals` · `tests`

Versions are in section 3.1. Do not move to a new major version without an entry in `docs/decisions.md`. Before adding a package, check `docs/04b-libraries-and-resources.md`, its licence, its size and `pnpm audit`.

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | Web, API and a local database |
| `pnpm seed` | Two demo centres for the database of `pnpm dev`, and who can sign in |
| `pnpm operator` | Makes the platform's operator, gives a one-time code to people no centre can help, and looks for test accounts that can be guessed. For Tanuj: it asks for the database's address |
| `pnpm check` | Everything the pipeline runs: format, lint, imports, types, tests, build, sizes, history, secrets |
| `pnpm test <part>` | Tests for one part |
| `pnpm test:e2e` | Browser tests |
| `pnpm eval <job>` | AI tests; the jobs arrive with the AI chapters. Uses real keys and daily limits, so only when a chapter says so |
| `node tools/guard.mjs history` | Confirms every commit follows the GitHub rule |

## Writing code

- TypeScript, strict. No `any`, no `!`, no `@ts-ignore` without a reason beside it.
- Validate everything that enters from outside with Zod, once, at the edge. Types come from the schemas.
- Every route starts as an entry in `packages/contracts/src/routes.ts`. Never write a route by hand elsewhere.
- Words people see live in `packages/lang`, never in a component. Copy them exactly from the screen's part in `docs/05-screens/README.md`.
- Every control has a name in `packages/copilot`'s control list, with its risk.
- Comments say why, not what. Logs never hold message text, PINs or tokens.
- Colours, sizes and times come from the design tokens. No raw hex values or invented spacing.
- A trainee's try is a "visit" on screen and an `attempt` in code. No all-capital labels. No text under 14 px.

## More rules, loaded when needed

`.claude/rules/` adds rules for the part you are working in. `/chapter <id>` runs a chapter of the promptbook. The agents `invariant-checker` and `screen-checker` check finished work with fresh eyes; use them before you close a chapter that touches rules or screens.
