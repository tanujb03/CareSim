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
  /** The finished visits that were set for it, also those of people who left. "review.queue" lists the same ones. */
  visits: z.strictObject({ waiting: count, reviewed: count }),
  /** Whoever is in it today. Only finished visits that were set for the batch: free practice is their own, also how often and when. */
  trainees: z.array(z.strictObject({ trainee: Ref, finished: count, lastFinished: Day.optional() })),
  missed: z.array(
    z.strictObject({
      ...{ criterionId: Id, text: line, ...separate },
      /** Left out for groups under 5. */
      share: z.number().min(0).max(1).optional(),
      /** Where the two numbers come from: one visit for each person. Only for a trainer of the batch. */
      visits: z.array(z.strictObject({ attemptId: Id, trainee: Ref, reviewed: z.boolean() })).optional(),
    }),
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
