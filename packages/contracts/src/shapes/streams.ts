import { z } from 'zod';
import { ErrorAnswer } from '../errors.ts';
import { EndingKind, Id, key, line, mood } from './common.ts';
import { LiveTurn } from './practice.ts';

const audio = z.strictObject({ url: line });
const count = z.int().min(0);

/** API 5.1. The data of each event of a practice turn. */
export const TurnEvents = {
  accepted: z.strictObject({ turnId: Id }),
  cue: z.strictObject({ cue: key, description: line, mood }),
  reply: z.strictObject({
    turn: LiveTurn,
    ended: EndingKind.nullable(),
    /** The visit is over with this turn: by an ending, or because it was the 30th. */
    closed: z.boolean(),
    safetyStop: z.strictObject({ kind: z.enum(['emergency', 'abuse']), message: line }).optional(),
  }),
  audio,
  error: ErrorAnswer,
};

/** API 5.2. The data of each event of a Copilot step. */
export const CopilotEvents = {
  say: z.strictObject({ text: line }),
  plan: z.strictObject({ steps: z.array(line) }),
  step: z.strictObject({
    n: count,
    action: z.enum(['click', 'type', 'choose', 'open', 'point', 'wait']),
    controlId: line.optional(),
    value: line.optional(),
  }),
  audio,
  /** "n" goes on counting in the two events that wait for a person, so that each answer belongs to one question. */
  ask: z.strictObject({ n: count, question: line, options: z.array(line) }),
  handover: z.strictObject({ n: count, controlId: line, why: line }),
  done: z.strictObject({ summary: line }),
  error: ErrorAnswer,
};
