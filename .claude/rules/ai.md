---
paths:
  - "packages/ai/**"
  - "evals/**"
  - "apps/api/src/modules/speech/**"
  - "apps/api/src/modules/debrief/**"
---
# AI

Read design section 10, and 15 for speech.

- Six jobs only: Listener, Patient, Picker, Debrief, Copilot, Drafter. Each has its own input, output schema, time limit, chain of providers and tests.
- The Patient model never receives a locked fact. Build the request from the allowed list; do not remove facts from a full one (INV-01).
- Check every answer: schema, quote found in the trainee's words, no locked fact, language, length. If a check fails, follow section 10.3. Never show it unchecked.
- User text goes in as clearly marked data (INV-17).
- Tests and `pnpm dev` use the stand-in. Real models only through `pnpm eval`, or when a chapter says so. Free limits are small; count the calls first and print the count.
- Look up the provider's current limits, model names and data terms before using one. Free Gemini may use what we send, so fictional data only.
- Results in the AI quality report are measured, with the date, the model and the number of cases. Failures are listed.
- Keys are read from settings by name. Never print one.
