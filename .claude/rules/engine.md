---
paths:
  - "packages/engine/**"
  - "content/**"
---
# Rules engine, checker, path finder, swarm, scenarios

Read design sections 6, 7 and 8 first. `docs/verification/` holds working prototypes and expected results; use them as test cases, not as code to copy.

- Pure functions. No clock, network, database, random numbers or Node modules. Pass in what you need. A hook refuses `Date.now()`, `new Date()` and `Math.random()` here.
- The same scenario, state and events always give the same result. Test this with random scenarios (fast-check).
- Follow the order of section 7.3 exactly, step by step. Name each step in the code the way the document does.
- Numbers stay between 0 and 10. Ceilings and floors on additions apply (D-18).
- A saved visit must replay to the same state with the version of the engine that made it (section 7.4). Never change the behaviour of a released version; add a new one.
- Checker codes come from the table in section 8. One deliberately broken scenario per code in the tests.
- The checker and swarm must stay inside the times in section 20.
- Scenario files are data. Unreviewed ones always show "Demonstration content, not clinically reviewed" (INV-20).
- Never write new care advice yourself. Lines come from the documents or from Tanuj. Mark anything else as a draft for a person to approve.
