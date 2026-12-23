import { z } from 'zod';
import { LIMITS } from '../limits.ts';
import { At, count, Day, Id, line, listOf, paging, Ref, turn, versionNumber, words } from './common.ts';
import { Debrief, Result } from './debrief.ts';
import { TurnView } from './practice.ts';

const ReviewFlag = z.enum(['safety', 'disagreement', 'uncertain']);
export const QueueItem = z.strictObject({
  attemptId: Id,
  trainee: Ref,
  scenario: line,
  flags: z.array(ReviewFlag),
  scoresFirst: z.boolean(),
  waitingSince: At,
});
export type QueueItem = z.infer<typeof QueueItem>;
export const ListQueue = z.strictObject({
  ...paging,
  show: z.enum(['waiting', 'reviewed', 'all']).default('waiting'),
  batchId: Id.optional(),
  assignmentId: Id.optional(),
  traineeId: Id.optional(),
  only: ReviewFlag.optional(),
});

/** In a scores-first sample the AI's parts are left out until the trainer has scored. */
export const Evidence = Debrief.partial({
  wentWell: true,
  points: true,
  safety: true,
  criteria: true,
  tips: true,
  // Left out for an assessor (API 6):
  missedSomething: true,
}).extend({
  turns: z.array(TurnView),
  /** In words. For the trainer only: never sent to a trainee, left out for an assessor (API 6). */
  factsNeverFound: z.array(line).optional(),
  overrides: z.array(
    z.strictObject({
      id: Id,
      criterionId: Id,
      ai: Result,
      trainer: Result,
      reason: line,
      evidence: z.array(turn),
      by: Ref,
      at: At,
    }),
  ),
  comments: z.array(z.strictObject({ id: Id, text: line, turn: turn.optional(), by: Ref, at: At })),
  signalCount: count,
  versions: z.strictObject({
    scenario: versionNumber,
    engine: line,
    prompts: z.record(z.string(), line).optional(),
    models: z.record(z.string(), line).optional(),
  }),
});
export type Evidence = z.infer<typeof Evidence>;

export const GiveScores = z.strictObject({
  results: z
    .array(z.strictObject({ criterionId: Id, result: Result }))
    .min(1)
    .max(LIMITS.scenarioCriteria),
});
const note = words(LIMITS.note);
export const OverrideResult = z.strictObject({
  id: Id,
  criterionId: Id,
  result: Result,
  reason: note,
  evidence: z.array(turn),
});
export const AddComment = z.strictObject({ id: Id, text: note, turn: turn.optional() });
/** Strengths are criteria the trainer picks, never free text, because outsiders can be shown them. */
export const CompleteReview = z.strictObject({ strengths: z.array(Id).max(LIMITS.strengths) });
export const CompleteGroup = z.strictObject({ attemptIds: z.array(Id).min(1).max(LIMITS.groupReview) });
export const GroupCompleted = z.strictObject({
  marked: z.array(Id),
  skipped: z.array(z.strictObject({ attemptId: Id, why: line })),
});
export const AskPatterns = z.strictObject({
  trainerId: Id.optional(),
  from: Day.optional(),
  to: Day.optional(),
});
export const Patterns = listOf(
  z.strictObject({ trainer: Ref, criterionId: Id, text: line, reviewed: count, changed: count }),
);
export const SharedEvidence = listOf(z.strictObject({ attemptId: Id, title: line, until: At }));
