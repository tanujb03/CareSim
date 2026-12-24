---
paths:
  - "apps/api/**"
  - "packages/contracts/**"
---
# API and contracts

Read contract sections 1 to 4, then the module's part. Behaviour is in the design sections each route names.

- A route exists only as an entry in `packages/contracts/src/routes.ts`. It must match `docs/03-api-routes.json`; a test compares them.
- A module has `routes`, `service`, `repo` and `tests`. It calls another module's service, never its repo.
- Every repo function for a centre's data takes the caller's centre first. There is no way to query without it (INV-09).
- Someone else's data and missing data give the same answer, `NOT_FOUND`.
- The browser chooses IDs, so the same request twice gives the first result. Test the repeat.
- Editing sends back `rev`. An old one gives `EDIT_CONFLICT`.
- Critical routes need `X-Confirm`, and refuse `X-Acting: copilot` (section 14.5).
- Saving a turn: claim, work, save. No AI call inside a database transaction (section 9.1).
- Time-based changes are worked out when a record is read. Never rely on a timer (INV-21).
- Every route has tests for success, each error it lists, each role that may not call it, and another centre's IDs.
- Only error codes from the contract. A new one means changing the contract, so ask.
- Database changes are numbered scripts that are safe to run twice.
