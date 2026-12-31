import type { Debrief, ScenarioContent } from '@caresim/contracts';
import type { FeedbackWords } from '@caresim/lang';
import type { AttemptDoc, DebriefDoc, RulesPart } from '../../data/collections.ts';
import { MOST_POINTS } from './check-judged.ts';
import { createSentences } from './words.ts';

type Shown = {
  readonly attempt: Pick<AttemptDoc, 'language' | 'state' | 'spokenTurns'>;
  readonly content: ScenarioContent;
  /** The scenario is paused now (SDD 5.1). */
  readonly isPaused: boolean;
  /** Missing while nothing has been saved yet. */
  readonly doc: Pick<DebriefDoc, 'version' | 'byRules' | 'byAi' | 'selfRating' | 'disagreements'> | undefined;
  readonly words: FeedbackWords;
  /** The wording of each goal, by its ID. */
  readonly goalWords: ReadonlyMap<string, string>;
};

/**
 * The feedback as the trainee and their trainer read it (SDD 11.3), in the language of the visit. Both get the same one,
 * without any fact that was never told: which one it was stands in the evidence, for the trainer alone (API 6).
 */
export function debriefOf({ attempt, content, isPaused, doc, words, goalWords }: Shown): Debrief {
  const { byRules, byAi } = doc ?? {};
  const nothingSaid = attempt.spokenTurns === 0;
  const say = createSentences({ content, told: attempt.state.facts, language: attempt.language, words });
  const goals = [
    ...(byRules?.goalsToTell ?? byRules?.goals ?? []).map((one) => ({ ...one, source: 'rule' as const })),
    ...(byAi?.goals ?? []).map((one) => ({ ...one, source: 'ai' as const })),
  ];
  return {
    status: nothingSaid || byAi ? 'ready' : byRules ? 'partial' : 'preparing',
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
    criteria: content.criteria.flatMap(({ id, kind }) => {
      const text = goalWords.get(id) ?? '';
      if (say.tells(text)) return [];
      return goals
        .filter(({ criterionId }) => criterionId === id)
        .map(({ criterionId, result, certainty, evidence, source }) => ({
          ...{ criterionId, text, result, source, certainty },
          evidence: evidence.map(({ turn, quote }) => ({ turn, ...(quote === undefined ? {} : { quote }) })),
          official: kind === 'official',
        }));
    }),
    missedSomething: byRules?.missedSomething ?? false,
    ...pathOf(byRules?.path, say.moment),
    tips: [],
    disagreements: [...(doc?.disagreements ?? [])],
    trainerNotes: [],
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
