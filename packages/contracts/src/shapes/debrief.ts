import { z } from 'zod';
import { LIMITS } from '../limits.ts';
import { At, count, Id, key, line, Ref, turn, words } from './common.ts';

export const Result = z.enum([
  'shown',
  'partly_shown',
  'not_shown',
  'not_observed',
  'not_enough_evidence',
  'not_applicable',
]);

/** SDD 11.2 */
export const CriterionResult = z
  .strictObject({
    criterionId: Id,
    text: line,
    result: Result,
    source: z.enum(['rule', 'ai', 'trainer']),
    evidence: z.array(z.strictObject({ turn, quote: line })),
    certainty: z.enum(['clear', 'uncertain']),
    official: z.boolean(),
    /** The original AI result, kept beside the trainer's (INV-12). */
    aiResult: Result.optional(),
  })
  .refine((c) => c.aiResult === undefined || c.source === 'trainer', {
    error: 'Only beside a result from a trainer',
    path: ['aiResult'],
  });

const Point = z.strictObject({ id: Id, turn, quote: line, why: line, better: line });
const trust = z.int().min(0).max(LIMITS.varMax);
/** SDD 12.4: "Trust fell from 4 to 2. If you had asked permission, it would have risen to 5." */
const Moment = z.strictObject({
  turn,
  did: key,
  better: key,
  trustBefore: trust,
  trustAfter: trust,
  trustCould: trust,
});
const about = z.union([z.strictObject({ criterionId: Id }), z.strictObject({ pointId: Id })]);
const note = words(LIMITS.note);
export const SelfRating = z.strictObject({ answer: z.int().min(1).max(5), note: note.optional() });

/** AI-only and trainer-reviewed results are never mixed: "source" and "reviewed" say which is which. */
export const Debrief = z.strictObject({
  status: z.enum(['preparing', 'ready', 'partial']),
  version: count,
  selfRating: SelfRating.optional(),
  wentWell: z.array(line),
  points: z.array(Point).max(3),
  safety: z.array(z.strictObject({ turn, quote: line.optional(), text: line })),
  criteria: z.array(CriterionResult),
  /** That a hidden fact was never found. Never which one: that is in Evidence, for the trainer. */
  missedSomething: z.boolean(),
  pathNotTaken: z
    .union([
      z.strictObject({ moments: z.array(Moment).min(1).max(2) }),
      z.strictObject({ nothingBetter: z.literal(true) }),
    ])
    .optional(),
  tips: z.array(line),
  disagreements: z.array(z.strictObject({ id: Id, about, note: line })),
  reviewed: z.strictObject({ by: Ref, at: At }).optional(),
  trainerNotes: z.array(z.strictObject({ id: Id, text: line, turn: turn.optional() })),
});
export type Debrief = z.infer<typeof Debrief>;
/** Until the trainee has rated themselves, this is all they get. */
export const DebriefAnswer = z.union([Debrief, z.strictObject({ selfRatingNeeded: z.literal(true) })]);
export const Disagree = z.strictObject({ id: Id, about, note });
