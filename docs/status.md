# Status

Newest first. Kept current at the end of every chapter. Plans use relative days; Day 0 is the day the design was approved.

## Now

Nothing is being built. S1-05 is done.

## Next

**S1-06**, centres, people and batches. Type `/chapter`.

## Done

| Chapter | What works |
|---|---|
| S1-05 | People sign in with an ID and PIN or an email and password, use a first code once, change their PIN, switch centre and sign out other devices. Guessing is locked without locking people out. The web app passes `/api` on; the API refuses whatever skips it. Critical actions need a one-time code. API contract 1.3. No screens yet |
| S1-08 | The 23 components and the page pieces in React, in day and evening, with English words and the keys for Hindi, Hinglish and Marathi. `/dev/components` shows them all, in development only. Stored pictures, width checks and axe: `pnpm --filter @caresim/web run pictures` |
| S1-04 | The API server is built from the route list, with settings, safe logs, one error format and rate limits. No query can be written without the caller's centre. Database scripts, jobs, the audit log, and an isolation test that attacks each route once it is built |
| S1-03 | One checked list in `packages/contracts`: 128 routes, 31 shapes, errors, permissions and limits, API contract 1.1 and design 1.4. `pnpm dev` shows it at `/api/docs`. `pnpm check` also runs on GitHub. S1-02 was cut to that one file |
| S1-01 | `pnpm dev` starts the database, API and web app. `pnpm check` runs nine checks. Eleven packages, with a check on who imports whom |
| S0 | Product spec, system design 1.3, API contract 1.0 (128 routes), design system 1.2, 90 screens 1.0, `CLAUDE.md`, checks on who commits and what is pushed |

## Broken or postponed

| Item | Since | Plan |
|---|---|---|
| `pnpm dev` usually starts in 7 to 15 s, but sometimes Next.js waits 10 s or more first. Cause not found | S1-01 | Watch it in S1-09 |
| Signing in needs a control for "this is a shared phone" on SignIn and Activate. No screen draws it; the words are written | S1-05 | S1-09 |
| An ID closed to unknown devices gives `SIGN_IN_LOCKED` without a time. The page must not send again by itself | S1-05 | S1-09 |
| Accepting an invitation accepts all open ones of that person, so a reset by one centre would accept another's | S1-05 | S1-06 |
| Nobody can reset the platform operator, once strangers have closed that login to new devices | S1-05 | S1-11, with a script that Tanuj runs himself |
| The visitor's address is only right behind Vercel, which overwrites `x-forwarded-for`. The rewrite also shows the API's address in a response header | S1-05 | Look at both live in S1-11 |
| Two timing tests compare medians and allow 20 ms. A very busy computer could fail them | S1-05 | Watch them |
| An attempt that became abandoned by time keeps its `openKey` in the database, so a new one is refused until something tidies it | S1-04 | S3-02 |
| A person's own name in "someone else saved first": only their ID is given | S1-04 | S1-06 |
| The isolation test expects `NOT_FOUND` for every foreign ID in a body or query. Lists that answer with an empty page, and IDs of the shared course, may need their own rule | S1-04 | S1-06 |
| The build step of `pnpm check` sometimes takes about 100 s instead of 4 to 9. Next.js alone takes 6 s, Turborepo alone 14 s. Cause not found | S1-08 | Watch it in S1-09 |
| Marathi headlines on two lines nearly touch on phones, at a line height of 42 px | S1-08 | S5-03 |
| No Hindi, Hinglish or Marathi words yet. A gap shows as "[EN] …" | S1-08 | S5-03 |
| The components have not been tried in Firefox, Safari or with Hindi as the page language | S1-08 | With each screen's chapter |
| The error sentences in `packages/lang` are outside the language packs, in English only | S1-08 | S1-09 |
| No stand-in for AI in `pnpm dev` yet | S1-01 | S3-04 |
| Hidden facts must not reach the Copilot when a trainer opens it in the studio. No schema can stop that | S1-03 | S4-02 |
| `pnpm sizes` measures JavaScript only | S1-01 | 3D, sound and fonts with the chapters that add them |
| Nothing has been tried on a real phone | S0 | S1-12 |
| The room is too heavy for phones: about 1.5 million faces | S0 | S1-12, spike SP-1 |
| Screens not yet seen in Hindi or Marathi, at 200% zoom, or with a screen reader | S0 | With each screen's chapter |
| One continuous house | S0 | Later. Conditions in design section 12.9 |

## Waiting for Tanuj

| Day | What |
|---|---|
| +8 | Open the clay figure on his own phone |
| +8 | Free Vercel, Render and Atlas accounts |
| +9 | Hugging Face terms, then the voice script |
