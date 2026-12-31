import type { Debrief, ScenarioContent } from '@caresim/contracts';
import type { FeedbackWords } from '@caresim/lang';
import type { AttemptDoc, DebriefDoc, RulesPart } from '../../data/collections.ts';
import type { Reviewed } from '../review/steps.ts';
import { MOST_POINTS } from './check-judged.ts';
import { createSentences } from './words.ts';

type Shown = {
  readonly attempt: Pick<AttemptDoc, 'language' | 'state' | 'spokenTurns' | 'status'>;
  readonly content: ScenarioContent;
  /** The scenario is paused now (SDD 5.1). */
  readonly isPaused: boolean;
  /** Missing while nothing has been saved yet. */
  readonly doc: Pick<DebriefDoc, 'version' | 'byRules' | 'byAi' | 'selfRating' | 'disagreements'> | undefined;
  readonly words: FeedbackWords;
  /** The wording of each goal, by its ID. */
  readonly goalWords: ReadonlyMap<string, string>;
  /** What a trainer has done about it, as far as this reader may know. For a trainee: nothing before it is complete. */
  readonly review?: Reviewed | undefined;
  /** For the trainer's evidence: the true results, and sentences that may name what was never told. Never for a trainee. */
  readonly isForTrainer?: boolean;
};

/**
 * The feedback as the trainee and their trainer read it (SDD 11.3), in the language of the visit. Both get the same one,
 * without any fact that was never told: which one it was stands in the evidence, for the trainer alone (API 6).
 */
export function debriefOf(shown: Shown): Debrief {
  const { attempt, content, isPaused, doc, words, goalWords, review, isForTrainer = false } = shown;
  const { byRules, byAi } = doc ?? {};
  const nothingSaid = attempt.spokenTurns === 0;
  const told = isForTrainer ? content.facts.map(({ id }) => id) : attempt.state.facts;
  const say = createSentences({ content, told, language: attempt.language, words });
  const goals = [
    ...((isForTrainer ? undefined : byRules?.goalsToTell) ?? byRules?.goals ?? []).map((one) => ({
      ...one,
      source: 'rule' as const,
    })),
    ...(byAi?.goals ?? []).map((one) => ({ ...one, source: 'ai' as const })),
  ];
  return {
    // After a review nothing is added, so nothing more is on the way.
    status: nothingSaid || byAi || attempt.status === 'reviewed' ? 'ready' : byRules ? 'partial' : 'preparing',
    version: doc?.version ?? 1,
    ...(doc?.selfRating ? { selfRating: doc.selfRating } : {}),
    ...(isPaused ? { contentSuspended: true as const } : {}),
    ...(nothingSaid ? { nothingSaid } : {}),
    wentWell: (byRules?.wentWell ?? []).flatMap((one) => {
      const text = say.wentWell(one);
      return text === undefined
        ? []
        : [{ turn: one.turn, text, ...(one.quote === undefined ? {} : { quote: one.quote }) }];
    }),
    points: [
      ...(byRules?.points ?? []).map((one) => {
        const instead = say.insteadOf(one.event, one.better?.[0]);
        const { id, turn, quote } = one;
        const said = { id, turn, title: say.title(one.event), quote, why: say.why(one) };
        return { ...said, ...(instead === undefined ? {} : { instead }), ...lineFor(byAi, id) };
      }),
      ...(byAi?.points ?? []).map(({ id, turn, quote, why, better }) => {
        const instead = say.instead(better);
        const said = { id, turn, title: say.missed(better), quote, why };
        return { ...said, ...(instead === undefined ? {} : { instead }), ...lineFor(byAi, id) };
      }),
    ].slice(0, MOST_POINTS),
    safety: (byRules?.safety ?? []).map((one) => ({
      ...{ turn: one.turn, text: say.safety(one) },
      ...(one.quote === undefined ? {} : { quote: one.quote }),
    })),
    // In the order of the scenario. One that only an AI can judge is missing until one has, and one whose wording names
    // what was never told is left out, as before the visit (INV-01).
    criteria: content.criteria.flatMap(({ id, kind }): Debrief['criteria'] => {
      const text = goalWords.get(id) ?? '';
      if (say.tells(text)) return [];
      const official = kind === 'official';
      const first = goals.find(({ criterionId }) => criterionId === id);
      const changed = review?.changed.get(id);
      if (changed) {
        const { result, reason, evidence } = changed;
        const other = { result, reason, source: 'trainer' as const, certainty: 'clear' as const };
        // The true one names what was never told. Then it is as if there had been none (INV-01).
        const isHidden =
          !isForTrainer && byRules?.goals.find((one) => one.criterionId === id)?.result !== first?.result;
        const before = first && !(first.source === 'rule' && isHidden) ? { aiResult: first.result } : {};
        return [{ criterionId: id, text, ...other, evidence: evidence.map((turn) => ({ turn })), official, ...before }];
      }
      return goals
        .filter(({ criterionId }) => criterionId === id)
        .map(({ criterionId, result, certainty, evidence, source }) => ({
          ...{ criterionId, text, result, source, certainty },
          evidence: evidence.map(({ turn, quote }) => ({ turn, ...(quote === undefined ? {} : { quote }) })),
          official,
        }));
    }),
    missedSomething: byRules?.missedSomething ?? false,
    ...pathOf(byRules?.path, say.moment),
    tips: [],
    disagreements: [...(doc?.disagreements ?? [])],
    ...(review?.reviewed ? { reviewed: review.reviewed } : {}),
    trainerNotes: [...(review?.notes ?? [])],
  };
}

const lineFor = (byAi: DebriefDoc['byAi'], id: string) => {
  const better = byAi?.lines[id];
  return better === undefined ? {} : { better };
};

function pathOf(path: RulesPart['path'], tell: ReturnType<typeof createSentences>['moment']) {
  if (!path) return {};
  return { pathNotTaken: 'nothingBetter' in path ? path : { moments: path.moments.map(tell) } };
}
