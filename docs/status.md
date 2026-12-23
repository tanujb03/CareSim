# Status

Newest first. Kept current at the end of every chapter. Plans use relative days; Day 0 is the day the design was approved.

## Now

**S1-03**, contracts: one list of 128 routes. Branch `s1-03-contracts-one-list`. Built, waiting for the lead.

## Next

**S1-04**, data that cannot leak between centres. After S1-03 is approved and merged.

## Done

| Chapter | What works |
|---|---|
| S1-01 | `pnpm dev` starts the database, API and web app. `pnpm check` runs nine checks. Eleven packages, with a check on who imports whom |
| S0 | Product spec, system design 1.3, API contract 1.0 (128 routes), design system 1.2, 90 screens 1.0, `CLAUDE.md`, checks on who commits and what is pushed |

## Broken or postponed

| Item | Since | Plan |
|---|---|---|
| `pnpm dev` usually starts in 7 to 15 s, but sometimes Next.js waits 10 s or more first. Cause not found | S1-01 | Watch it in S1-09 |
| No stand-in for AI in `pnpm dev` yet | S1-01 | S3-04 |
| The screen "Me" saves "Day or evening", but Settings in the contract has no such field | S1-03 | A decision before S1-09 |
| A trainee should see that something was missed, and a trainer which hidden facts were never found (contract section 6). Debrief and Evidence have no field for either | S1-03 | A decision before S3-08 |
| Text limits count what a person sees, and one visible character can hide thousands of joined marks. A second cap on raw length is needed | S1-03 | The lead chooses the number, before S1-04 |
| After an override a trainee may see the original AI result (contract section 6), but Debrief has no field for it | S1-03 | A decision before S3-08 |
| Hidden facts must not reach the Copilot when a trainer opens it in the studio. No schema can stop that | S1-03 | S4-02 |
| The design's table lets only four roles delete their account. `me.delete` is open to everyone signed in | S1-03 | A decision before S6-03 |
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
