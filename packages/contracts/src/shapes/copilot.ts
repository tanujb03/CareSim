import { z } from 'zod';
import { LIMITS } from '../limits.ts';
import { Settings } from './account.ts';
import { count, Id, Language, line, maybeEmpty, words } from './common.ts';

const label = words(LIMITS.controlLabel);
const value = words(LIMITS.controlValue);

/** SDD 14.2 */
export const Control = z.strictObject({
  id: label,
  label,
  kind: z.enum(['button', 'link', 'text', 'choice', 'date', 'switch', 'list_item']),
  risk: z.enum(['safe', 'change', 'critical']),
  state: z.strictObject({
    value: maybeEmpty(LIMITS.controlValue).optional(),
    disabled: z.boolean(),
    why: value.optional(),
  }),
  describe: value,
});
export const CopilotScreen = z.strictObject({
  page: label,
  controls: z.array(Control).max(LIMITS.controls),
  /** Visible words of the page. Always untrusted (INV-17). */
  text: maybeEmpty(LIMITS.pageText),
  language: Language,
});
export type CopilotScreen = z.infer<typeof CopilotScreen>;

export const CopilotRun = z.strictObject({
  id: Id,
  request: line,
  status: z.enum(['working', 'asking', 'waiting_for_person', 'done', 'stopped']),
  steps: z.array(z.strictObject({ n: count, did: line, result: line })),
  summary: line.optional(),
});
export type CopilotRun = z.infer<typeof CopilotRun>;

const note = words(LIMITS.note);
export const StartCopilot = CopilotScreen.extend({
  id: Id,
  request: note,
  speed: Settings.shape.copilotSpeed,
});
export const StepCopilot = CopilotScreen.extend({
  n: count,
  result: z.strictObject({ ok: z.boolean(), why: value.optional() }),
  answer: note.optional(),
});
export const StopCopilot = z.strictObject({ by: z.enum(['person', 'limit', 'critical']) });
