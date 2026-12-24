# Status

Newest first. Kept current at the end of every chapter. Plans use relative days; Day 0 is the day the design was approved.

## Now

S1-04 is built and waiting for the lead.

## Next

**S1-05**, signing in, once the lead has approved S1-04.

## Done

| Chapter | What works |
|---|---|
| S1-04 (waiting for the lead) | The API server is built from the route list, with settings, safe logs, one error format and rate limits. No query can be written without the caller's centre. Database scripts, jobs, the audit log, and an isolation test that attacks each route once it is built |
| S1-03 | One checked list in `packages/contracts`: 128 routes, 31 shapes, errors, permissions and limits, API contract 1.1 and design 1.4. `pnpm dev` shows it at `/api/docs`. `pnpm check` also runs on GitHub. S1-02 was cut to that one file |
| S1-01 | `pnpm dev` starts the database, API and web app. `pnpm check` runs nine checks. Eleven packages, with a check on who imports whom |
| S0 | Product spec, system design 1.3, API contract 1.0 (128 routes), design system 1.2, 90 screens 1.0, `CLAUDE.md`, checks on who commits and what is pushed |

## Broken or postponed

| Item | Since | Plan |
|---|---|---|
| `pnpm dev` usually starts in 7 to 15 s, but sometimes Next.js waits 10 s or more first. Cause not found | S1-01 | Watch it in S1-09 |
| An attempt that became abandoned by time keeps its `openKey` in the database, so a new one is refused until something tidies it | S1-04 | S3-02 |
| A person's own name in "someone else saved first": only their ID is given | S1-04 | S1-06 |
| The isolation test expects `NOT_FOUND` for every foreign ID in a body or query. Lists that answer with an empty page, and IDs of the shared course, may need their own rule | S1-04 | S1-06 |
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
| +0 | Run `pnpm dev`, press Ctrl+C, and see that it says "Everything is stopped." |
| +8 | Open the clay figure on his own phone |
| +8 | Free Vercel, Render and Atlas accounts |
| +9 | Hugging Face terms, then the voice script |
