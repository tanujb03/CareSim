import { z } from 'zod';
import { LIMITS } from '../limits.ts';
import {
  At,
  byLanguage,
  count,
  EndingKind,
  Id,
  key,
  Language,
  languages,
  line,
  paging,
  Ref,
  rev,
  search,
  text,
  versionNumber,
  words,
} from './common.ts';

// ---- The scenario format, SDD 6 and 7. All wording sits in "text"; everything else has no language.

const level = z.int().min(0).max(LIMITS.varMax);
const step = z.int().min(-LIMITS.varMax).max(LIMITS.varMax);
export const Flag = z.enum(['criticalUnsafe', 'repairOffered']);

/** One condition. All conditions of a rule must be true together. */
export const Condition = z.union([
  z.strictObject({ stage: key }),
  z.strictObject({ var: key, atLeast: level }),
  z.strictObject({ var: key, atMost: level }),
  z.strictObject({ has: key }),
  z.strictObject({ lacks: key }),
  z.strictObject({ flag: Flag, is: z.boolean() }),
  /** The hidden fact that the trainee has just named. True only for the event "named_hidden_fact" about that fact. */
  z.strictObject({ names: key }),
]);
export type Condition = z.infer<typeof Condition>;

export const Effect = z.union([
  z.strictObject({ add: key, by: step, ceiling: level.optional(), floor: level.optional() }),
  z.strictObject({ set: key, to: level }),
  z.strictObject({ unlock: key }),
  z.strictObject({ goTo: key }),
  z.strictObject({ flag: Flag }),
  z.strictObject({ end: key }),
]);
export type Effect = z.infer<typeof Effect>;

export const Rule = z.strictObject({
  id: key,
  /** An event, or "auto" for a rule that needs none. */
  on: key,
  when: z.array(Condition).max(LIMITS.ruleParts).optional(),
  do: z.array(Effect).min(1).max(LIMITS.ruleParts),
  priority: z.int().optional(),
  once: z.boolean().optional(),
  /** Who answers when it has run, if two people are in the room. Without it, the first person in the list speaks. */
  answeredBy: key.optional(),
});
export type Rule = z.infer<typeof Rule>;

/**
 * When a written answer fits (SDD 6). For a language in which an author writes what is said, because no model speaks it
 * well enough. Everything left out here fits always.
 */
export const Answer = z.strictObject({
  id: key,
  stages: z.array(key).min(1).max(LIMITS.stages).optional(),
  /** The events that it answers, and those after which it would be wrong. */
  to: z.array(key).min(1).max(LIMITS.events).optional(),
  not: z.array(key).min(1).max(LIMITS.events).optional(),
  /** A hidden fact that is told already, or that is not told yet. */
  needs: key.optional(),
  lacks: key.optional(),
  /** Only as the last words of this ending. */
  ending: key.optional(),
  /** For when nothing else fits: after a question, or after anything else. */
  general: z.enum(['question', 'statement']).optional(),
  /** Its words stand in nearly every sentence, so they say little. */
  broad: z.literal(true).optional(),
});
export type Answer = z.infer<typeof Answer>;

export const EventGroup = z.enum(['good', 'poor', 'unsafe', 'body', 'system']);
const short = words(LIMITS.line).optional();
const long = words(LIMITS.longText).optional();
const keyed = <T extends z.ZodType>(value: T) => z.record(key, value).optional();

/** All wording in one language, by the ID of the thing it belongs to. A missing line is a line still to write. */
export const ScenarioWords = z.strictObject({
  title: words(LIMITS.name).optional(),
  briefing: long,
  contentNote: short,
  characters: keyed(z.strictObject({ name: words(LIMITS.name).optional(), persona: long })),
  /**
   * "tell" is what he may show without giving the fact away. "said" is what is said when the fact comes out and no reply
   * of an AI can be used. Until then it is as secret as the fact.
   */
  facts: keyed(z.strictObject({ fact: short, tell: short, said: short })),
  stages: keyed(
    z.strictObject({
      name: words(LIMITS.name).optional(),
      direction: short,
      cue: short,
      nudge: short,
      fallback: z.array(words(LIMITS.line)).max(LIMITS.fallbackLines).optional(),
    }),
  ),
  events: keyed(z.strictObject({ name: words(LIMITS.name).optional(), meaning: short })),
  because: keyed(words(LIMITS.line)),
  endings: keyed(z.strictObject({ name: words(LIMITS.name).optional(), line: short })),
  /** By the ID of the criterion. That is a UUID and not a short name like the others. */
  rubric: z.record(Id, words(LIMITS.line)).optional(),
  perception: keyed(words(LIMITS.line)),
  hints: keyed(words(LIMITS.line)),
  /**
   * "say" is what may be said, as it is: a model only picks one. "words" of the trainee call the answer up; "बायको*" also
   * matches with an ending on it. Only in English: "about", when it fits, and "meaning", the same lines for whoever picks.
   */
  answers: keyed(
    z.strictObject({
      say: z.array(words(LIMITS.line)).min(1).max(LIMITS.answerLines).optional(),
      words: z.array(words(LIMITS.name)).max(LIMITS.answerWords).optional(),
      about: short,
      meaning: z.array(words(LIMITS.line)).max(LIMITS.answerLines).optional(),
    }),
  ),
});

/**
 * A scenario as it is saved. A draft may be unfinished, so only the upper limits hold here;
 * what must be there before review is in CompleteContent and in the checker (SDD 8).
 */
export const ScenarioContent = z.strictObject({
  meta: z.strictObject({
    setting: key.optional(),
    careRole: key.optional(),
    topics: z.array(key).max(LIMITS.topics),
    safetyCritical: z.boolean(),
    difficulty: key.optional(),
  }),
  criteria: z.array(z.strictObject({ id: Id, kind: z.enum(['official', 'centre']) })).max(LIMITS.scenarioCriteria),
  characters: z
    .array(
      z.strictObject({
        id: key,
        age: z.int().min(0),
        languages,
        voice: key.optional(),
        figure: key.optional(),
        speechStyle: key.optional(),
      }),
    )
    .max(LIMITS.characters),
  facts: z
    .array(
      z.strictObject({
        id: key,
        /** Who knows it. Two people in a room have separate knowledge. */
        character: key.optional(),
        visibility: z.enum(['known', 'hidden']),
        /** What nobody in the scene may say before the fact is told. Broad: one word can give it away. */
        guardTerms: byLanguage(z.array(words(LIMITS.name)).max(LIMITS.guardTerms)),
        /** What counts as naming it, when a trainee says it. Narrow. Without a language here, its `guardTerms` count. */
        namedBy: byLanguage(z.array(words(LIMITS.name)).max(LIMITS.guardTerms)).optional(),
      }),
    )
    .refine((facts) => facts.filter((f) => f.visibility === 'hidden').length <= LIMITS.hiddenFacts, {
      error: `At most ${LIMITS.hiddenFacts} hidden facts`,
    }),
  vars: z.array(z.strictObject({ id: key, start: level })).max(LIMITS.vars),
  /** The first one is where the visit starts. */
  stages: z
    .array(
      z.strictObject({
        id: key,
        cue: key.optional(),
        nudge: z.strictObject({ afterMs: z.int().min(1), cue: key }).optional(),
      }),
    )
    .max(LIMITS.stages),
  events: z
    .array(
      z.strictObject({
        id: key,
        group: EventGroup,
        own: z.boolean(),
        better: z.array(key).optional(),
      }),
    )
    .max(LIMITS.events),
  rules: z.array(Rule).max(LIMITS.rules),
  endings: z.array(z.strictObject({ id: key, kind: EndingKind, main: z.boolean() })).max(LIMITS.endingsMax),
  rubric: z
    .array(z.strictObject({ criterionId: Id, judgedBy: z.enum(['rule', 'judgement']), shownBy: z.array(key) }))
    .max(LIMITS.scenarioCriteria),
  /** How an event feels to the patient (SDD 12.3). */
  perception: z.array(z.strictObject({ event: key, feels: key })).max(LIMITS.events),
  hints: z.array(z.strictObject({ id: key, stage: key.optional() })).max(LIMITS.hints),
  answers: z.array(Answer).max(LIMITS.answers).optional(),
  text: byLanguage(ScenarioWords),
});
export type ScenarioContent = z.infer<typeof ScenarioContent>;

/** The lower limits of SDD 6, for a scenario sent for review. */
export const CompleteContent = ScenarioContent.superRefine((c, ctx) => {
  const need = (ok: boolean, part: keyof ScenarioContent, message: string) => {
    if (!ok) ctx.addIssue({ code: 'custom', path: [part], message });
  };
  need(c.criteria.length >= 1, 'criteria', 'At least 1');
  need(c.characters.length >= 1, 'characters', 'At least 1');
  need(c.rubric.length >= 1, 'rubric', 'At least 1');
  need(c.endings.length >= LIMITS.endingsMin, 'endings', `At least ${LIMITS.endingsMin}`);
  need(c.endings.filter((e) => e.main).length === 1, 'endings', 'Exactly one main ending');
  need(
    c.vars.some((v) => v.id === 'trust'),
    'vars',
    'Trust is always present',
  );
  need(c.text.en !== undefined, 'text', 'English is always present');
  const isThere = (id: string) => c.characters.some((one) => one.id === id);
  need(
    c.rules.every(({ answeredBy }) => answeredBy === undefined || isThere(answeredBy)),
    'rules',
    'Whoever a rule lets answer is a person of the scenario',
  );
});

// ---- Scenarios and versions

export const VersionStatus = z.enum(['draft', 'in_review', 'approved', 'published', 'suspended', 'retired']);

export const Scenario = z.strictObject({
  id: Id,
  title: text(LIMITS.name),
  author: Ref,
  safetyCritical: z.boolean(),
  versions: z.array(
    z.strictObject({
      ...{ n: versionNumber, status: VersionStatus, updated: At },
      /** The caller is a trainer and counts as its author: they made it, or it is a draft and its author has left. */
      mine: z.boolean(),
    }),
  ),
  live: versionNumber.optional(),
});
export type Scenario = z.infer<typeof Scenario>;

export const Finding = z.strictObject({
  code: z.string().regex(/^(CHK-(0[1-9]|1\d|2[0-4])|TOO_COMPLEX)$/),
  level: z.enum(['error', 'warning']),
  place: line,
  message: line,
  path: z.array(key).optional(),
});
export const CheckReport = z.strictObject({
  ok: z.boolean(),
  findings: z.array(Finding),
  size: count,
  ignored: z.array(key),
  ms: z.number().min(0),
  engine: line,
});
export type CheckReport = z.infer<typeof CheckReport>;

const Decision = z.enum(['approve', 'return']);
export const Version = z.strictObject({
  id: Id,
  scenarioId: Id,
  n: versionNumber,
  rev,
  status: VersionStatus,
  /** Who made this version. Whoever began the scenario may be somebody else. */
  author: Ref.optional(),
  /** The caller wrote a part of it, so they may not approve it. */
  wrote: z.literal(true).optional(),
  content: ScenarioContent,
  fingerprint: z.string().optional(),
  findings: z.array(Finding),
  /** Quick ones were found without walking: nothing found says nothing about the rest. Missing: never looked at. */
  findingsAre: z.enum(['quick', 'full']).optional(),
  /** What the author told the reviewer. */
  note: line.optional(),
  pausedBecause: line.optional(),
  decisions: z.array(
    z.strictObject({ by: Ref, at: At, decision: Decision, reason: line, languages: z.array(Language) }),
  ),
  languages: z.array(z.strictObject({ language: Language, approved: z.boolean() })),
});
export type Version = z.infer<typeof Version>;

export const ListScenarios = z.strictObject({
  ...paging,
  status: VersionStatus.optional(),
  criterionId: Id.optional(),
  q: search,
});
export const CreateScenario = z.strictObject({
  id: Id,
  title: text(LIMITS.name),
  /** The ID of a version to start from. */
  copyFrom: Id.optional(),
});
export const CreateVersion = z.strictObject({ from: versionNumber });
export const CompareVersions = z.strictObject({ since: z.coerce.number().int().min(1) });
export const SaveVersion = z.strictObject({ rev, content: ScenarioContent });
const note = words(LIMITS.note);
export const SubmitVersion = z.strictObject({ note: note.optional() });
export const DecideVersion = z.strictObject({
  /** What was read. If the version has changed since, nothing is decided. */
  rev,
  decision: Decision,
  reason: note,
  languages: z.array(Language).max(LIMITS.languages),
});
export const GiveReason = z.strictObject({ reason: note });

const part = words(LIMITS.longText);
export const Outline = z.strictObject({ who: part, wants: part, hides: part, goodEnding: part });
export const DraftRun = z.strictObject({
  id: Id,
  status: z.enum(['outlining', 'waiting', 'writing', 'repairing', 'done', 'stopped', 'failed']),
  outline: Outline.optional(),
  round: z.int().min(1).max(LIMITS.draftRounds).optional(),
  findings: z.array(Finding),
  version: versionNumber.optional(),
});
export type DraftRun = z.infer<typeof DraftRun>;
export const StartDrafting = z.strictObject({
  id: Id,
  goal: words(LIMITS.goal),
  criterionIds: z.array(Id).max(LIMITS.scenarioCriteria),
  languages,
  setting: words(LIMITS.goal),
});
export const AnswerDrafting = z.strictObject({ outline: Outline });
