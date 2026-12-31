import { NOT_HEARD } from '@caresim/ai';
import type { ScenarioContent } from '@caresim/contracts';
import {
  COUNTERPARTS,
  ENGINE_VERSION,
  groupOf,
  isUnsafeEvent,
  judgeByRules,
  lookBack,
  type PathNotTaken,
  type Seen,
  shareWords,
  wordsOf,
} from '@caresim/engine';
import type { AttemptDoc, Happened, RulesPart, TurnDoc } from '../../data/collections.ts';
import { newId } from '../../ids.ts';
import { isTellingEvent } from '../practice/untold.ts';

// What of a visit goes into the feedback, by rules alone (SDD 11.1, steps 1 and 3). It chooses and orders, and writes no
// sentence. Nothing here decides anything about the visit itself: that has been saved, turn by turn (INV-02).

/** "Up to three things to work on, most important first" (SDD 11.3). As many good ones. */
const MOST = 3;
/** Doing one of these is the opposite of something unsafe, such as calling for help. */
const SAFE: ReadonlySet<string> = new Set([
  ...COUNTERPARTS.gave_medical_advice,
  ...COUNTERPARTS.agreed_to_exceed_role,
  ...COUNTERPARTS.left_person_unsafe,
  ...COUNTERPARTS.failed_to_escalate,
]);

type Visit = {
  readonly content: ScenarioContent;
  readonly attempt: Pick<AttemptDoc, 'state'>;
  readonly turns: readonly TurnDoc[];
  readonly path: PathNotTaken;
};

export function pickByRules({ content, attempt, turns, path }: Visit): RulesPart {
  const seen = lookBack(content, turns);
  // Heard only uncertainly, it is not told as something that happened.
  const clear = seen.filter(({ certainty }) => certainty === 'clear');
  const isUnsafe = ({ event }: Seen) => isUnsafeEvent(content, event);
  const { facts } = attempt.state;
  // Praise for "said that he fell" would tell somebody that they were right, whatever the words of the praise (INV-01).
  const isTelling = ({ event }: Seen) => isTellingEvent(content, facts, event);
  const goals = judgeByRules(content, seen);
  return {
    engine: ENGINE_VERSION,
    goals,
    ...(seen.some(isTelling)
      ? {
          goalsToTell: judgeByRules(
            content,
            seen.filter((one) => !isTelling(one)),
          ),
        }
      : {}),
    wentWell: goodOnes(content, clear, isTelling).map((one) => withTellingRules(content, one)),
    points: mistakes(content, clear, turns).map((one) => withTellingRules(content, withBestFirst(one, path))),
    // Every one, on its own. It is never weighed against anything good (INV-13).
    safety: clear.filter(isUnsafe).map((one) => withTellingRules(content, asHappened(one))),
    missedSomething: content.facts.some(({ id, visibility }) => visibility === 'hidden' && !facts.includes(id)),
    ...(path.found === 'moments' ? { path: { moments: path.moments } } : {}),
    // "There was no better path" is only true if we know what they did. Nothing at all may have been recognised.
    ...(path.found === 'nothing_better' && clear.some(({ from }) => from !== 'system')
      ? { path: { nothingBetter: true as const } }
      : {}),
  };
}

const asHappened = ({ turn, event, quote, rules, better }: Seen): Happened => ({
  ...{ turn, event, rules },
  ...(quote === undefined ? {} : { quote }),
  ...(better.length === 0 ? {} : { better }),
});
const inOrder = <T extends { readonly turn: number }>(all: readonly T[]): T[] =>
  all.toSorted((a, b) => a.turn - b.turn);
/** The first of each event. */
const onceEach = (all: readonly Seen[]): Seen[] =>
  all.filter(({ event }, i) => all.findIndex((one) => one.event === event) === i);
const gain = ({ trust }: Seen): number => trust.after - trust.before;

/**
 * Good care that changed something, or that shows a goal. What shows safety or a goal comes first: calling for help may
 * raise no trust at all, and is still the best thing that somebody did.
 */
function goodOnes(content: ScenarioContent, clear: readonly Seen[], isTelling: (one: Seen) => boolean): Happened[] {
  const goals = new Set(content.rubric.flatMap(({ shownBy }) => shownBy));
  const unsafe = clear.filter(({ event }) => isUnsafeEvent(content, event));
  /** "I am opening your buttons now" says what comes next. That is no good care, but the same words as the harm. */
  const isAlsoHarm = (one: Seen) => unsafe.some((other) => shareWords(one, other));
  // So does what brought the visit to a good end, such as coming back later after a no.
  const rank = ({ event, endedAs }: Seen) => (SAFE.has(event) ? 2 : goals.has(event) || endedAs === 'good' ? 1 : 0);
  const good = clear.filter((one) => {
    const group = groupOf(content, one.event);
    if ((group !== 'good' && group !== 'body') || one.from === 'system' || one.better.length > 0) return false;
    if (one.endedAs === 'safety' || one.endedAs === 'poor' || isAlsoHarm(one) || isTelling(one)) return false;
    return gain(one) > 0 || one.movedOn || one.opened || rank(one) > 0;
  });
  const best = good.toSorted(
    (a, b) =>
      rank(b) - rank(a) ||
      Number(b.opened || b.movedOn) - Number(a.opened || a.movedOn) ||
      gain(b) - gain(a) ||
      a.turn - b.turn,
  );
  // The author's reason is praise only if something came of it. "He does not answer yet" is none.
  const cameToSomething = (one: Seen) => gain(one) > 0 || one.opened || (one.movedOn && one.endedAs !== 'partial');
  // Nor may the reason of a good ending be praise: it says that he agreed. A reward for that would hide whether his wish
  // was respected. Our own words say what the trainee did.
  const ends = new Set(content.rules.flatMap(({ id, do: all }) => (all.some((effect) => 'end' in effect) ? [id] : [])));
  return inOrder(onceEach(best).slice(0, MOST)).map((one) =>
    asHappened({ ...one, rules: cameToSomething(one) ? one.rules.filter((rule) => !ends.has(rule)) : [] }),
  );
}

/** One of the two is a part of the other, word by word. Nothing is a part of nothing. */
export function overlap(a: string, b: string): boolean {
  const [one, other] = [` ${wordsOf(a).join(' ')} `, ` ${wordsOf(b).join(' ')} `];
  return one.includes(other) || other.includes(one);
}

/** What to work on: each mistake once, where it did most. What is unsafe comes first, then what cost most trust. */
function mistakes(content: ScenarioContent, clear: readonly Seen[], turns: readonly TurnDoc[]): RulesPart['points'] {
  const isBadEnding = ({ endedAs }: Seen) => endedAs === 'partial' || endedAs === 'poor' || endedAs === 'safety';
  const rank = (one: Seen) => (isUnsafeEvent(content, one.event) ? 1 : 0);
  const found = clear.filter((one) => {
    // Nothing was recognised in what they said. Worth a word only if it really made things worse.
    if (one.event === 'quiet') return isBadEnding(one) || (one.movedOn && gain(one) <= 0);
    if (one.from === 'system') return false;
    const group = groupOf(content, one.event);
    return one.better.length > 0 || group === 'poor' || group === 'unsafe';
  });
  const worst = found.toSorted(
    (a, b) =>
      rank(b) - rank(a) || gain(a) - gain(b) || Number(isBadEnding(b)) - Number(isBadEnding(a)) || a.turn - b.turn,
  );
  return onceEach(worst)
    .flatMap((one) => {
      // Without words there is no line to work on. It stays in the path not taken, and in safety.
      const quote = one.quote ?? turns.find(({ n }) => n === one.turn)?.text;
      return quote === undefined ? [] : [{ ...asHappened(one), id: newId(), quote }];
    })
    .slice(0, MOST);
}

/**
 * What can be said comes first, because the line that would have been better is about the first one. Among those, the one
 * that the path not taken names, so that the two never say different things.
 */
function withBestFirst<T extends Happened>(one: T, path: PathNotTaken): T {
  const onPath =
    path.found === 'moments'
      ? path.moments.find(({ turn, did }) => turn === one.turn && did === one.event)?.better
      : '';
  const rank = (event: string) => (NOT_HEARD.includes(event) ? 0 : 2) + (event === onPath ? 1 : 0);
  return one.better ? { ...one, better: one.better.toSorted((a, b) => rank(b) - rank(a)) } : one;
}

/**
 * Where several rules ran for one event, the author's reason is that of a rule that did something to him. One that only
 * moves the scene on says what comes next, such as "She asks a second time", and that is neither praise nor a reason.
 */
function withTellingRules<T extends Happened>({ rules: all }: ScenarioContent, one: T): T {
  const does = (id: string) => (all.find((rule) => rule.id === id)?.do.some((effect) => !('goTo' in effect)) ? 1 : 0);
  return { ...one, rules: one.rules.toSorted((a, b) => does(b) - does(a)) };
}
