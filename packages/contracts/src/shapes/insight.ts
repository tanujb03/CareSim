import { z } from 'zod';
import { LIMITS } from '../limits.ts';
import { At, count, Day, Id, line, listOf, Ref, words } from './common.ts';
import { Result } from './debrief.ts';
import { Bloom } from './practice.ts';

/** What AI said and what a trainer confirmed are always separate (API 4.12). */
const separate = { aiOnly: count, reviewed: count };

export const MyInsight = z.strictObject({
  finished: z.strictObject(separate),
  criteria: z.array(
    z.strictObject({ criterionId: Id, text: line, aiOnly: Result.optional(), reviewed: Result.optional() }),
  ),
  garlands: z.array(z.strictObject({ attemptId: Id, garland: z.array(Bloom) })),
  refreshers: z.array(z.strictObject({ scenarioId: Id, title: line, why: line })),
});
export const BatchInsight = z.strictObject({
  batch: Ref,
  people: count,
  completion: z.strictObject({ notStarted: count, open: count, done: count, late: count, reviewed: count }),
  /** "share" is left out for groups under 5. */
  missed: z.array(
    z.strictObject({ criterionId: Id, text: line, ...separate, share: z.number().min(0).max(1).optional() }),
  ),
});
export const CentreInsight = z.strictObject({
  batches: z.array(BatchInsight),
  trainers: z.array(z.strictObject({ trainer: Ref, waiting: count, reviewed: count })),
});
export const Between = z.strictObject({ from: Day.optional(), to: Day.optional() });
export const Strengths = z.strictObject({ person: Ref, strengths: z.array(line), finished: count });
export const SharedWithMe = listOf(Ref.extend({ until: At }));
export const RequestRefresher = z.strictObject({
  id: Id,
  topic: words(LIMITS.goal),
  note: words(LIMITS.note).optional(),
});
export const ExportRecords = Between.extend({ batchId: Id });
