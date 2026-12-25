import { betterEvents, groupOf, libraryGroup } from './library.ts';
import { keepWhatCounts, type Move, movesOf, pack, packState } from './packed.ts';
import { inOrder, type SavedTurn } from './replay.ts';
import { brokenRules, type Scenario } from './scenario.ts';
import { isSameState, numberOf, type State, startState } from './state.ts';
import { factOf, playEvent } from './turn.ts';
import { finish, stepsToEnding, walk } from './walk.ts';

// The path not taken: design, section 12.4. For each mistake it goes back to the state just before it, plays the better
// event instead, and compares how far the main ending is, and trust. No AI, so it always agrees with the rules.

/**
 * A moment where another event would have been better, with the numbers that show it. The trainee may see all of it:
 * nothing here says which hidden facts there are, or which rules (INV-01).
 */
export type Moment = {
  /** The turn it happened in, counted from 1. */
  readonly turn: number;
  readonly did: string;
  readonly better: string;
  /** Just before the event, after it, and after the better one. */
  readonly trust: { readonly before: number; readonly after: number; readonly could: number };
  /**
   * How many good or body events the main ending is away at least: after the event, and after the better one. Missing
   * if there is no way to it any more.
   */
  readonly steps: { readonly after?: number; readonly could?: number };
};

export type PathNotTaken =
  /** One or two, in the order of the visit. */
  | { readonly found: 'moments'; readonly moments: readonly Moment[]; readonly looked: Looked }
  /** "We looked at every turn. There was no better path." */
  | { readonly found: 'nothing_better'; readonly looked: Looked }
  /**
   * Nothing true can be said. `other_rules`: with these rules, that turn would have gone differently, so the visit was
   * made with others. The other two happen only with a draft: the checker and the contract keep them from being
   * published.
   */
  | { readonly found: 'not_known'; readonly why: 'other_rules'; readonly turn: number }
  | { readonly found: 'not_known'; readonly why: 'too_complex' | 'no_trust' };

/** How much was looked at. `mistakes` are the events that have a better one. */
export type Looked = { readonly turns: number; readonly mistakes: number };

/** "The two turns where the difference is greatest are shown." */
const MOST_MOMENTS = 2;
const TRUST = 'trust';

/** One better event for one mistake, with the states that both lead to. */
type Choice = {
  readonly turn: number;
  readonly did: string;
  readonly better: string;
  readonly before: State;
  readonly after: State;
  readonly could: State;
};

/** Throws if a rule names something that does not exist, or a turn is missing, as playing and replaying do. */
export function findPathNotTaken(
  scenario: Scenario,
  turns: readonly Pick<SavedTurn, 'n' | 'events' | 'state'>[],
): PathNotTaken {
  const [broken] = brokenRules(scenario);
  if (broken) throw new Error(`Rule "${broken.rule}" cannot be followed: ${broken.problem} "${broken.name}"`);
  if (!scenario.vars.some((one) => one.id === TRUST)) return { found: 'not_known', why: 'no_trust' };

  const choices: Choice[] = [];
  let mistakes = 0;
  let before = startState(scenario);
  for (const { n: turn, events, state: saved } of inOrder(turns)) {
    // Inside a turn no state is saved, so its events are played again, one by one.
    let state = before;
    for (const played of events) {
      if (!played.applied) continue;
      const { event } = played;
      const result = playEvent(scenario, state, event, factOf(played));
      if (!result.ok) return { found: 'not_known', why: 'other_rules', turn };
      const after = result.state;
      const instead = betterThan(scenario, event, after);
      if (instead.length > 0) mistakes++;
      for (const better of instead) {
        const other = playEvent(scenario, state, better);
        if (other.ok) choices.push({ turn, did: event, better, before: state, after, could: other.state });
      }
      state = after;
    }
    if (!isSameState({ ...state, turn: saved.turn }, saved)) return { found: 'not_known', why: 'other_rules', turn };
    before = saved;
  }

  const moments = compare(scenario, choices);
  if (!moments) return { found: 'not_known', why: 'too_complex' };
  const looked = { turns: turns.length, mistakes };
  return moments.length > 0 ? { found: 'moments', moments, looked } : { found: 'nothing_better', looked };
}

type EndingKind = Scenario['endings'][number]['kind'];

/** The better events for a mistake, in the state that it led to. */
function betterThan(scenario: Scenario, event: string, after: State): string[] {
  return betterIfItEnds(scenario, event, scenario.endings.find((one) => one.id === after.ending)?.kind);
}

/**
 * The better events for each event the path can call a mistake: "each poor or unsafe event", silence, and leaving him too
 * soon. Empty if it is none. `endedAs`: the kind of ending it led to, if it did.
 */
export function betterIfItEnds(scenario: Scenario, event: string, endedAs?: EndingKind): string[] {
  const group = groupOf(scenario, event);
  // An author may name something better for any event of their own. For a good one, that makes it no mistake.
  if (!libraryGroup(event) && group !== 'poor' && group !== 'unsafe') return [];
  return betterEvents(scenario, event, endedAs).filter((better) => isKind(scenario, better));
}

function isKind(scenario: Scenario, event: string): boolean {
  const group = groupOf(scenario, event);
  return group === 'good' || group === 'body';
}

/** The moments worth showing. Undefined if there are too many situations to know how far the main ending is. */
function compare(scenario: Scenario, choices: readonly Choice[]): Moment[] | undefined {
  const measured = measure(scenario, choices);
  if (!measured) return undefined;
  const sorted = measured
    // The way to the main ending comes first. Trust decides where both are equally far.
    .filter(({ nearer, more }) => nearer > 0 || (nearer === 0 && more > 0))
    .toSorted((a, b) => b.nearer - a.nearer || b.more - a.more);

  const chosen: Moment[] = [];
  for (const { moment } of sorted) {
    if (chosen.length === MOST_MOMENTS) break;
    // "Never suggesting the same thing twice", and two different turns.
    if (!chosen.some((one) => one.turn === moment.turn || one.better === moment.better)) chosen.push(moment);
  }
  return chosen.sort((a, b) => a.turn - b.turn);
}

type Measured = {
  readonly moment: Moment;
  /** How many steps nearer to the main ending the better event leads, and how much more trust it gives. */
  readonly nearer: number;
  readonly more: number;
};

function measure(scenario: Scenario, choices: readonly Choice[]): Measured[] | undefined {
  if (choices.length === 0) return [];
  const states = choices.flatMap(({ after, could }) => [after, could]);
  // Only what lies ahead of these states matters, and only by good and body events. So if the scenario lists all its
  // events, this map is a part of the one that the checker walks.
  const moves: Move[] = movesOf(scenario, []).filter((move) => isKind(scenario, move.event));
  const packed = pack(scenario, keepWhatCounts(scenario, moves), moves);
  const map = finish(walk(packed, { also: states.map((state) => packState(packed, state)) }));
  if (map.tooMany) return undefined;
  const isMain = (ending: number) => scenario.endings.find((one) => one.id === packed.endings[ending])?.main ?? false;
  const steps = stepsToEnding(map, isMain);
  const stepsAt = (state: number) => {
    const found = steps[map.also[state] ?? -1] ?? -1;
    return found < 0 ? undefined : found;
  };
  /** Farther than any way there is. */
  const lost = map.size;

  return choices.map(({ turn, did, better, before, after, could }, i) => {
    const trust = { before: numberOf(before, TRUST), after: numberOf(after, TRUST), could: numberOf(could, TRUST) };
    const [away, instead] = [stepsAt(2 * i), stepsAt(2 * i + 1)];
    const moment: Moment = {
      ...{ turn, did, better, trust },
      steps: { ...(away === undefined ? {} : { after: away }), ...(instead === undefined ? {} : { could: instead }) },
    };
    return { moment, nearer: (away ?? lost) - (instead ?? lost), more: trust.could - trust.after };
  });
}
