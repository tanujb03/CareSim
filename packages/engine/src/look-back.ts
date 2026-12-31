import { groupOf } from './library.ts';
import { betterIfItEnds } from './path.ts';
import { inOrder, type SavedTurn } from './replay.ts';
import type { Scenario } from './scenario.ts';
import { numberOf, startState } from './state.ts';
import { factOf, type PlayedEvent, playEvent, type RuleRun } from './turn.ts';

// What the rules alone can say about a finished visit (design, section 11.1): what each event did, and the goals that are
// judged by rules. No AI. It gives IDs and numbers, never a sentence.

/** One event of a visit, with what it did. */
export type Seen = {
  readonly turn: number;
  readonly event: string;
  readonly from: PlayedEvent['from'];
  /** Found in the trainee's own words. Missing for what they did without words. */
  readonly quote?: string;
  /** Uncertain ones are never applied, and nobody is told that they happened. */
  readonly certainty: 'clear' | 'uncertain';
  /** Just before the event and after it. */
  readonly trust: { readonly before: number; readonly after: number };
  /** It led to another scene, or to an ending of this kind. */
  readonly movedOn: boolean;
  /** Somebody told something that was hidden until then. */
  readonly opened: boolean;
  readonly endedAs?: Scenario['endings'][number]['kind'];
  /** The rules that ran for it, in their order. */
  readonly rules: readonly string[];
  /** Which better events there are, if it was a mistake: a poor or unsafe event, or leaving too soon. */
  readonly better: readonly string[];
};

const TRUST = 'trust';

/**
 * Every event of a visit, one by one, in the order in which it happened. What came after an ending is left out: nothing
 * could follow from it. A turn that went differently with other rules is told as it was saved, with its trust as a whole.
 */
export function lookBack(
  scenario: Scenario,
  turns: readonly Pick<SavedTurn, 'n' | 'events' | 'ran' | 'state'>[],
): Seen[] {
  const seen: Seen[] = [];
  let before = startState(scenario);
  for (const { n: turn, events, ran, state: saved } of inOrder(turns)) {
    let state = before;
    for (const played of events) {
      const { event, from } = played;
      const isUncertain = played.from === 'words' && played.certainty === 'uncertain';
      if (!played.applied && !isUncertain) continue;
      const result = played.applied ? playEvent(scenario, state, event, factOf(played)) : undefined;
      const after = played.applied ? (result?.ok ? result.state : saved) : state;
      const endedAs = scenario.endings.find((one) => one.id === after.ending)?.kind;
      seen.push({
        ...{ turn, event, from, certainty: isUncertain ? 'uncertain' : 'clear' },
        ...(played.from === 'words' ? { quote: played.quote } : {}),
        trust: { before: numberOf(state, TRUST), after: numberOf(after, TRUST) },
        movedOn: after.stage !== state.stage || after.ending !== state.ending,
        opened: after.facts.length > state.facts.length,
        ...(endedAs === undefined ? {} : { endedAs }),
        rules: played.applied ? rulesOf(event, result?.ok ? result.ran : ran) : [],
        better: betterIfItEnds(scenario, event, endedAs),
      });
      state = after;
    }
    before = saved;
  }
  return seen;
}

const rulesOf = (event: string, ran: readonly RuleRun[]): string[] => [
  ...new Set(ran.flatMap((run) => (run.event === event ? [run.rule] : []))),
];

/** What a goal that is judged by rules came to (design, section 11.2). */
export type RuleResult = {
  readonly criterionId: string;
  readonly result: 'shown' | 'partly_shown' | 'not_shown' | 'not_observed' | 'not_enough_evidence';
  readonly certainty: 'clear' | 'uncertain';
  /** What speaks for it and against it, in the order of the visit. */
  readonly evidence: readonly Pick<Seen, 'turn' | 'event' | 'quote'>[];
};

/**
 * Step 1 of design 11.1. For a goal speak the events that show it, against it those with one of these as their better
 * event: an order speaks against asking first. Nobody is told "not shown" only because nothing was heard. Something
 * unsafe is never averaged with something good (INV-13): the good is judged by itself, and the other stands in `safety`.
 */
export function judgeByRules(scenario: Scenario, seen: readonly Seen[]): RuleResult[] {
  return (scenario.rubric ?? [])
    .filter(({ judgedBy }) => judgedBy === 'rule')
    .map(({ criterionId, shownBy }) => {
      const speaksFor = ({ event }: Seen) => shownBy.includes(event);
      // Silence, and what our own code has raised, is never held against anybody.
      const speaksAgainst = ({ from, better, event }: Seen) =>
        from !== 'system' && !shownBy.includes(event) && better.some((one) => shownBy.includes(one));
      const about = seen.filter((one) => speaksFor(one) || speaksAgainst(one));
      const clear = about.filter(({ certainty }) => certainty === 'clear');
      const isShown = clear.some(speaksFor);
      const counts = isShown ? clear.filter((one) => !isUnsafeEvent(scenario, one.event)) : clear;
      const isMissed = counts.some(speaksAgainst);
      const isUncertain = about.length > clear.length;
      return {
        criterionId,
        result: isShown
          ? isMissed
            ? 'partly_shown'
            : 'shown'
          : isMissed
            ? 'not_shown'
            : isUncertain
              ? 'not_enough_evidence'
              : 'not_observed',
        certainty: isUncertain ? 'uncertain' : 'clear',
        evidence: counts.map(({ turn, event, quote }) => ({ turn, event, ...(quote === undefined ? {} : { quote }) })),
      };
    });
}

/** Whether an event is one that nobody may do, whatever it led to. */
export const isUnsafeEvent = (scenario: Pick<Scenario, 'events'>, event: string): boolean =>
  groupOf(scenario, event) === 'unsafe';
