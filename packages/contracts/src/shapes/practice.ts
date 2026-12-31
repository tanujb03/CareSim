import { z } from 'zod';
import { LIMITS } from '../limits.ts';
import { Secret } from './account.ts';
import { Ahead, ClassCode } from './assignments.ts';
import { At, count, EndingKind, Id, key, Language, line, Mode, mood, paging, turn, words } from './common.ts';
import { SignalKind } from './integrity.ts';
import { Flag } from './scenario.ts';

export const LibraryItem = z.strictObject({
  scenarioId: Id,
  title: line,
  briefing: line,
  contentNote: line.optional(),
  languages: z.array(Language),
  open: z.boolean(),
  whyClosed: line.optional(),
  myBest: EndingKind.optional(),
  ...Ahead.shape,
});
export type LibraryItem = z.infer<typeof LibraryItem>;
export const ListLibrary = z.strictObject({
  ...paging,
  language: Language.optional(),
  criterionId: Id.optional(),
});

const milliseconds = z.int().min(0);
const Nudge = z.strictObject({ afterMs: milliseconds, cue: key, description: line });
const BodyEvent = z.strictObject({
  event: z.enum(['came_to_level', 'moved_closer', 'gave_space', 'moved_away']),
  source: z.enum(['button', 'key', 'camera']),
});
const spoken = words(LIMITS.turnText);

export const TurnInput = z
  .strictObject({
    turnId: Id,
    /** The last turn number seen; 0 before the first. */
    n: count,
    text: spoken.optional(),
    /** Speech before the trainee corrected it. */
    heard: spoken.optional(),
    input: z.enum(['text', 'voice']).optional(),
    body: z.array(BodyEvent).min(1).max(LIMITS.bodyEvents).optional(),
    voice: z
      .strictObject({
        ms: milliseconds.max(LIMITS.voiceMs),
        pauses: z.array(milliseconds.max(LIMITS.voiceMs)).max(LIMITS.pauses),
        wordsPerMinute: z.number().min(0).max(LIMITS.wordsPerMinute),
        overlaps: count.max(LIMITS.overlaps),
      })
      .optional(),
  })
  .refine((t) => t.text !== undefined || t.body !== undefined, { error: 'Words, a movement, or both' })
  .refine((t) => (t.text === undefined) === (t.input === undefined), {
    error: 'Words come with how they were given',
    path: ['input'],
  });
export type TurnInput = z.infer<typeof TurnInput>;

export const TurnView = z.strictObject({
  turnId: Id,
  n: turn,
  at: At,
  text: line.optional(),
  /** Something was said, and it sounded like a real emergency. So it is missing here, and nobody can read it. */
  wordsNotKept: z.literal(true).optional(),
  body: z.array(BodyEvent).optional(),
  cue: key,
  /** `by`: which person of the scenario says it. Only there when the scenario has more than one. */
  reply: z.strictObject({ text: line, language: Language, audioUrl: line.optional(), by: key.optional() }).optional(),
  hint: line.optional(),
  nudge: Nudge.optional(),
  // Only after the attempt:
  events: z
    .array(z.strictObject({ event: key, quote: line.optional(), certainty: z.enum(['clear', 'uncertain']) }))
    .optional(),
  moodChange: z.int().min(-4).max(4).optional(),
  because: z.array(line).optional(),
});
export type TurnView = z.infer<typeof TurnView>;
/** What may be sent while the visit goes on: nothing about events, scores or reasons (API 6, SDD 9.2). */
export const LiveTurn = TurnView.omit({ events: true, moodChange: true, because: true });

export const AttemptKind = z.enum(['assigned', 'free', 'branch', 'preview', 'demo']);
export const AttemptStatus = z.enum(['active', 'paused', 'completed', 'debriefed', 'reviewed', 'abandoned', 'stopped']);

export const Bloom = z.enum(['bloom', 'half', 'droop', 'knot']);

export const FullAttempt = z.strictObject({
  id: Id,
  kind: AttemptKind,
  mode: Mode,
  status: AttemptStatus,
  n: count,
  language: Language,
  mood,
  cue: key,
  /** What his body does now, in words. */
  description: line,
  nudge: Nudge.optional(),
  /** Only for the trainee, while the visit goes on, and never on an independent one. */
  hint: line.optional(),
  spokenTurns: count,
  briefing: line,
  /** His first line, with which the door opens. No turn holds it. */
  opening: z.strictObject({ text: line, cue: key, audioUrl: line.optional() }),
  scene: z.strictObject({
    room: key,
    figures: z.array(key).min(1).max(LIMITS.characters),
    /** Who is there, by the ID that `reply.by` names. */
    people: z
      .array(z.strictObject({ id: key, name: line }))
      .min(1)
      .max(LIMITS.characters),
  }),
  turns: z.array(TurnView),
  endedAs: EndingKind.optional(),
  /** How it ended, in the scenario's own words. Only after the visit. */
  ending: line.optional(),
  /** One flower for each turn. Only after the visit, because it would give hints (SDD 12.7). */
  garland: z.array(Bloom).optional(),
  /** For the trainee alone, on a visit that was set: who trains the batch. */
  trainers: z.array(line).optional(),
});
/** All that any other device may see while the attempt is open (INV-07). */
export const AttemptElsewhere = z.strictObject({
  ...{ id: Id, title: line, startedAt: At, elsewhere: z.literal(true) },
  /** This same sign-in held the visit last, in a tab that is closed. Only for the person whose visit it is. */
  sameBrowser: z.literal(true).optional(),
});
const isOpen = (status: string) => status === 'active' || status === 'paused';
export const AttemptView = z.union([
  FullAttempt.refine((a) => !isOpen(a.status) || a.turns.every((t) => LiveTurn.safeParse(t).success), {
    error: 'Events and reasons only after the attempt',
    path: ['turns'],
  })
    .refine((a) => !isOpen(a.status) || a.ending === undefined, {
      error: 'How it ended only after the attempt',
      path: ['ending'],
    })
    .refine((a) => !isOpen(a.status) || a.garland === undefined, {
      error: 'The garland only after the attempt',
      path: ['garland'],
    }),
  AttemptElsewhere,
]);
export type AttemptView = z.infer<typeof AttemptView>;

export const AttemptStart = FullAttempt.extend({
  turns: z.array(LiveTurn),
  deviceKey: z.string(),
  deviceNo: z.int().min(1),
});
export type AttemptStart = z.infer<typeof AttemptStart>;

export const AttemptSummary = z.strictObject({
  id: Id,
  kind: AttemptKind,
  title: line,
  status: AttemptStatus,
  started: At,
  garland: z.array(Bloom),
  reviewed: z.boolean(),
  shared: z.boolean(),
});
export type AttemptSummary = z.infer<typeof AttemptSummary>;

/** "branch" is made only by attempts.branch. */
export const StartAttempt = z
  .strictObject({
    id: Id,
    kind: AttemptKind.exclude(['branch']),
    language: Language,
    assignmentId: Id.optional(),
    scenarioId: Id.optional(),
    versionId: Id.optional(),
    classCode: ClassCode.optional(),
  })
  .refine((a) => [a.assignmentId, a.scenarioId, a.versionId].filter((id) => id !== undefined).length === 1, {
    error: 'Exactly one of assignmentId, scenarioId or versionId',
  });
export const ListAttempts = z.strictObject({
  ...paging,
  kind: AttemptKind.optional(),
  scenarioId: Id.optional(),
  status: AttemptStatus.optional(),
});
export const Heartbeat = z.strictObject({ visible: z.boolean() });
export const HeartbeatAnswer = z.strictObject({ status: AttemptStatus, n: count });
/** `emergency`: a real person needs help, so the visit stops for good and uses no try (SDD 5.3). */
export const PauseAttempt = z.strictObject({ break: z.boolean(), emergency: z.literal(true).optional() });
export const MoveAttempt = z.strictObject({
  secret: Secret,
  reason: z.enum(['closed_tab', 'battery', 'network', 'other']),
});
export type MoveAttempt = z.infer<typeof MoveAttempt>;
export const SendSignals = z.strictObject({
  signals: z
    .array(
      z.strictObject({
        kind: SignalKind,
        count: count.max(LIMITS.signalCount),
        ms: milliseconds.max(LIMITS.signalMs).optional(),
        turn: count.optional(),
      }),
    )
    .min(1)
    .max(LIMITS.signals),
});
export const BranchAttempt = z.strictObject({ id: Id, turn });

/** The state of SDD 7.1, as saved after a turn. */
export const EngineState = z.strictObject({
  stage: key,
  vars: z.record(key, z.int().min(0).max(LIMITS.varMax)),
  facts: z.array(key),
  fired: z.array(key),
  flags: z.array(Flag),
  ending: key.optional(),
  turn: count,
});
export const Replay = z.strictObject({
  items: z.array(z.strictObject({ n: turn, state: EngineState, feels: z.array(key) })),
});
