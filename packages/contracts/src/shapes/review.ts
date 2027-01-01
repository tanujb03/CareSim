import { z } from 'zod';
import { LIMITS } from '../limits.ts';
import { At, count, Day, Id, Language, line, listOf, Mode, paging, Ref, turn, versionNumber, words } from './common.ts';
import { Debrief, Result, trust } from './debrief.ts';
import { AttemptKind, AttemptStatus, Bloom, TurnView } from './practice.ts';

const ReviewFlag = z.enum(['safety', 'disagreement', 'uncertain']);
export const QueueItem = z.strictObject({
  attemptId: Id,
  trainee: Ref,
  scenario: line,
  flags: z.array(ReviewFlag),
  scoresFirst: z.boolean(),
  waitingSince: At,
  /** When the caller opened it. Missing also when something was added since (INV-13). */
  opened: At.optional(),
  /** What a trainer scored first is not what the results say, so it needs a look of its own. */
  scoresDiffer: z.literal(true).optional(),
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

const scored = z.array(z.strictObject({ criterionId: Id, result: Result }));
const Override = z
  .strictObject({
    id: Id,
    criterionId: Id,
    /** What the app said: its rules or an AI. */
    ai: Result.optional(),
    /** In its place: nobody had judged this goal, because no AI came. */
    notJudged: z.literal(true).optional(),
    trainer: Result,
    reason: line,
    evidence: z.array(turn),
    by: Ref,
    at: At,
  })
  .refine(({ ai, notJudged }) => (ai === undefined) === (notJudged === true), {
    error: 'The first result, or that there was none',
    path: ['ai'],
  });

/** In a scores-first sample the AI's parts are left out until the trainer has scored. */
export const Evidence = Debrief.partial({
  // Left out where there is never any feedback, because the visit stopped or was given up:
  status: true,
  version: true,
  wentWell: true,
  points: true,
  safety: true,
  criteria: true,
  tips: true,
  // Left out for an assessor (API 6):
  missedSomething: true,
}).extend({
  /** Goes up with each part that is added to the results. Whoever changes something says which one they have read. */
  rev: count,
  visit: z.strictObject({
    trainee: Ref,
    title: line,
    kind: AttemptKind,
    mode: Mode,
    language: Language,
    status: AttemptStatus,
    started: At,
    /** "The second of 3 tries". For the trainer, like the next two. */
    nth: count.optional(),
    tries: count.optional(),
    /** Earlier free tries of the same scenario. How many, and never their words. */
    freeTries: count.optional(),
  }),
  /** Every goal of the scenario, also one that nobody has judged. */
  goals: z.array(z.strictObject({ criterionId: Id, text: line, official: z.boolean() })),
  /** The trainer has to score first. Until then nothing here says what the AI thinks. */
  scoresNeeded: z.literal(true).optional(),
  scores: z.strictObject({ results: scored, by: Ref, at: At }).optional(),
  /** Something unsafe that was heard only uncertainly. For the trainer only, and never lost (INV-13). */
  perhapsUnsafe: z.array(z.strictObject({ turn, text: line, quote: line.optional() })).optional(),
  /** The exact numbers. For the trainer only. */
  trust: z.array(z.strictObject({ turn, before: trust, after: trust })).optional(),
  /** Missing for a visit that stopped. */
  garland: z.array(Bloom).optional(),
  /** The goals that the trainer picked at the end. */
  strengths: z.array(Id).optional(),
  turns: z.array(TurnView),
  /** In words. For the trainer only: never sent to a trainee, left out for an assessor (API 6). */
  factsNeverFound: z.array(line).optional(),
  overrides: z.array(Override),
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
  results: scored.min(1).max(LIMITS.scenarioCriteria),
});
const note = words(LIMITS.note);
export const OverrideResult = z.strictObject({
  id: Id,
  rev: count,
  criterionId: Id,
  result: Result,
  reason: note,
  evidence: z.array(turn),
});
export const AddComment = z.strictObject({ id: Id, text: note, turn: turn.optional() });
/** Strengths are criteria the trainer picks, never free text, because outsiders can be shown them. */
export const CompleteReview = z.strictObject({ rev: count, strengths: z.array(Id).max(LIMITS.strengths) });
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
