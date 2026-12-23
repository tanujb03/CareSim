# Verification prototypes

Small programs used to test `02-system-design.md` before building. **Not production code.** The real engine is written fresh in `packages/engine`, with its own tests. These show that the design works, and give the first test cases.

| File | What it does |
|---|---|
| `engine.ts` | Rules engine and checker as now designed |
| `scenario-1.ts` | Mr. Joshi refuses his bath, as rules |
| `checker-and-swarm.ts` | Checker sizes, shortest paths, tricks, 2,000 simulated trainees |
| `path-and-quotes.ts` | Path not taken, random-move test, quote matching in several scripts |
| `turns-and-devices.mts` | Saving turns and moving devices, on a real MongoDB replica set |
| `one-open-attempt.mts` | The `openKey` rule |
| `first-draft-*.ts` | The first design and the faults found in it |
| `api-journeys.py` | Traces 12 user journeys through the API contract |
| `api-routes-under-attack.mts` | A server built from the route list, attacked with 2,052 calls |
| `results-api.txt` | Printed results of those two |
| `results.txt` | Printed results from 23 December 2026 |

To run: `npm install tsx mongodb mongodb-memory-server express`, then `npx tsx <file>`.
