import { z } from 'zod';
import { LIMITS } from '../limits.ts';
import { count, Id, line, words } from './common.ts';

export const SignalKind = z.enum([
  'device_move',
  'pasted',
  'away',
  'long_reply',
  'speech_changed',
  'similar_answers',
  'nobody_visible',
  'several_people',
]);
/** A fact, never a score. */
export const Signal = z.strictObject({
  id: Id,
  kind: SignalKind,
  count,
  ms: count.optional(),
  turn: count.optional(),
  note: line.optional(),
});
export type Signal = z.infer<typeof Signal>;
export const ExplainSignal = z.strictObject({ note: words(LIMITS.note) });
