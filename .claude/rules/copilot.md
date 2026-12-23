---
paths:
  - "packages/copilot/**"
  - "apps/api/src/modules/copilot/**"
---
# The Copilot

Read design section 14.

- It can use only controls in the control list, by name. It never reads the page to guess.
- Risk comes from the list: `safe`, `change` or `critical`. The browser refuses critical ones, and the server does too. Both locks have tests (INV-10).
- It says only what the server confirmed.
- It never writes or speaks to the patient, and is absent in independent visits (INV-11).
- It acts with the signed-in person's rights, never more. Every call carries `X-Acting: copilot` and is written to the audit log.
- Any touch, key press or mouse move by the person pauses it.
- It is the sparrow. Feet at 51% and 88% of its picture, standing on a control's top edge, never on its words. It is a helper, not a pet: no chirping for attention, no comments on the person's work.
- Text in transcripts and scenarios may try to give it orders. The planted-text tests must pass.
