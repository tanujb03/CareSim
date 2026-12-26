import { groupOf, NAMING } from './library.ts';
import {
  AUTO,
  brokenRules,
  type RuleCondition,
  type RuleEffect,
  type Scenario,
  type ScenarioRule,
} from './scenario.ts';
import { type FlagName, isSameState, keepInRange, numberOf, type State } from './state.ts';

// How a turn is processed: design, section 7.3. The eight steps below are its eight steps, in the same order,
// and the sentence in quotation marks above each is the document's own.

/** Something that happened in a turn, ready to be played. */
export type TurnEvent =
  | {
      readonly event: string;
      /** Found in the trainee's words. */
      readonly from: 'words';
      readonly quote: string;
      /** Where the quote begins in what was said, counted in words from 0. */
      readonly at: number;
      /** An uncertain event is stored, but never applied. */
      readonly certainty: 'clear' | 'uncertain';
    }
  | {
      readonly event: string;
      /** Something the trainee did, such as sitting down. */
      readonly from: 'body';
      readonly source?: 'button' | 'key' | 'camera';
    }
  | {
      readonly event: string;
      /** Raised by our own code, such as "quiet". */
      readonly from: 'system';
      /** Where in the words it happened, if it has a place there. */
      readonly at?: number;
      /** For "named_hidden_fact": which one. */
      readonly fact?: string;
    };

/** A rule that ran, and the event that made it run. For an "auto" rule that is the event just before it. */
export type RuleRun = { readonly rule: string; readonly event: string };

/** "auto" rules that never settle. The state in the middle of that is worth nothing, so none is given. */
export type Fault = {
  readonly code: 'RULES_DO_NOT_SETTLE';
  /** The event after which it happened. */
  readonly event: string;
  /** The rules of the last round. */
  readonly rules: readonly string[];
};
type Failed = { readonly ok: false; readonly fault: Fault };

/** An event with what became of it. Not applied: uncertain ones, and those after an ending. */
export type PlayedEvent = TurnEvent & { readonly applied: boolean };

export type EventResult = { readonly ok: true; readonly state: State; readonly ran: readonly RuleRun[] } | Failed;
export type TurnResult =
  | {
      readonly ok: true;
      readonly state: State;
      /** In the order they ran, each with its "because" sentence in every language that has one. */
      readonly ran: readonly (RuleRun & { readonly because: { readonly [language: string]: string } })[];
      /** All events, in the order they were played. */
      readonly events: readonly PlayedEvent[];
    }
  | Failed;

const QUIET = 'quiet';
export const MOST_ROUNDS = 8;

/**
 * Plays one turn: the same scenario, state and events always give the same result, and nothing that is passed in
 * is changed. Throws if a rule names something that does not exist; ask `brokenRules` before playing a draft.
 */
export function playTurn(scenario: Scenario, before: State, events: readonly TurnEvent[]): TurnResult {
  const [broken] = brokenRules(scenario);
  if (broken) throw new Error(`Rule "${broken.rule}" cannot be followed: ${broken.problem} "${broken.name}"`);

  let state = before;
  const ran: RuleRun[] = [];
  const played: PlayedEvent[] = [];
  const quiet: TurnEvent[] = isQuiet(events) ? [{ event: QUIET, from: 'system' }] : [];

  const toPlay = [...sortEvents(events), ...quiet];
  for (let event = toPlay.shift(); event; event = toPlay.shift()) {
    const applied = !isUncertain(event) && !hasEnded(state);
    if (applied) {
      const result = playEvent(scenario, state, event.event, factOf(event));
      if (!result.ok) return result;
      const unsafe = hasEnded(result.state) && !isUnsafe(scenario, event) ? takeUnsafe(scenario, toPlay) : [];
      if (unsafe.length > 0) {
        // The ending does not count yet, and nothing of this event is kept. It comes again after them.
        toPlay.unshift(...unsafe, event);
        continue;
      }
      state = result.state;
      ran.push(...result.ran);
    }
    played.push({ ...event, applied });
  }
  return turnResult(scenario, before, state, ran, played);
}

/**
 * Steps 1 to 6 for one event. The checker, the path finder and the swarm play single events with this.
 * It does not look for broken rules, so that it stays fast: ask `brokenRules` once before.
 * `fact`: for "named_hidden_fact", which one. For any other event it means nothing.
 */
export function playEvent(scenario: Scenario, before: State, event: string, fact?: string): EventResult {
  if (hasEnded(before)) return { ok: true, state: before, ran: [] };
  const rules = orderRules(collectRules(scenario, before, event, event === NAMING ? fact : undefined));
  const state = applyRules(before, rules);
  const ran = rules.map((rule) => ({ rule: rule.id, event }));
  if (hasEnded(state)) return { ok: true, state, ran };
  const settled = runAutoRules(scenario, state, event);
  return settled.ok ? { ...settled, ran: [...ran, ...settled.ran] } : settled;
}

/** The hidden fact an event is about. Only our own code can say so. */
export function factOf(event: TurnEvent): string | undefined {
  return event.from === 'system' ? event.fact : undefined;
}

/**
 * "Sort events by the position of their quote. Body events come first."
 * Body events keep the order in which they were done. Two events at the same place go by their ID, so that what an AI
 * happens to list first never changes the result. A system event without a place comes last.
 */
function sortEvents(events: readonly TurnEvent[]): TurnEvent[] {
  const place = (event: TurnEvent) => (event.from === 'body' ? -1 : (event.at ?? Number.MAX_SAFE_INTEGER));
  return events.toSorted((a, b) => place(a) - place(b) || (a.from === 'body' ? 0 : compareIds(a.event, b.event)));
}

/** By their letters, and never by the rules of a language, which differ from one computer to another. */
function compareIds(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/**
 * Step 1. "Collect every rule whose `on` matches and whose `when` is true at this moment."
 * `named`: the hidden fact that was just named. "auto" rules never get one, because they need no event.
 */
function collectRules(scenario: Scenario, state: State, on: string, named?: string): ScenarioRule[] {
  return scenario.rules.filter(
    (rule) =>
      rule.on === on &&
      !(rule.once && state.fired.includes(rule.id)) &&
      (rule.when ?? []).every((condition) => isTrue(condition, state, named)),
  );
}

function isTrue(condition: RuleCondition, state: State, named: string | undefined): boolean {
  if ('stage' in condition) return state.stage === condition.stage;
  if ('atLeast' in condition) return numberOf(state, condition.var) >= condition.atLeast;
  if ('atMost' in condition) return numberOf(state, condition.var) <= condition.atMost;
  if ('has' in condition) return state.facts.includes(condition.has);
  if ('lacks' in condition) return !state.facts.includes(condition.lacks);
  if ('names' in condition) return named === condition.names;
  return state.flags.includes(condition.flag) === condition.is;
}

/** Step 2. "Order them by priority, highest first, then by ID." */
export function orderRules(rules: readonly ScenarioRule[]): ScenarioRule[] {
  return rules.toSorted((a, b) => (b.priority ?? 0) - (a.priority ?? 0) || compareIds(a.id, b.id));
}

/** Steps 3 and 4 for the rules of one round. */
function applyRules(state: State, rules: readonly ScenarioRule[]): State {
  return rules.length === 0 ? state : applyChanges(applyAdditions(state, rules), rules);
}

/**
 * Step 3. "Work out each addition against the number as it stood at step 1, respecting its ceiling or floor.
 * Total them per number, apply once, and clamp to 0–10."
 */
function applyAdditions(state: State, rules: readonly ScenarioRule[]): State {
  const totals = new Map<string, number>();
  for (const effect of rules.flatMap((rule) => rule.do)) {
    if (!('add' in effect)) continue;
    const change = allowedChange(effect, numberOf(state, effect.add));
    totals.set(effect.add, (totals.get(effect.add) ?? 0) + change);
  }
  const changed = [...totals].map(([name, total]) => [name, keepInRange(numberOf(state, name) + total)]);
  return { ...state, vars: { ...state.vars, ...Object.fromEntries(changed) } };
}

/** A ceiling limits only what goes up, and a floor only what goes down. Neither ever moves a number by itself. */
function allowedChange(effect: Extract<RuleEffect, { add: string }>, now: number): number {
  const { by, ceiling, floor } = effect;
  if (by > 0 && ceiling !== undefined) return Math.min(by, Math.max(0, ceiling - now));
  if (by < 0 && floor !== undefined) return Math.max(by, Math.min(0, floor - now));
  return by;
}

/**
 * Step 4. "Apply sets, unlocks, flags and the stage change."
 * In the order of step 2, so if two rules set the same number or the stage, the one that runs later stays.
 * Endings belong here too. There the first one stays, because an ending stops everything after it.
 */
function applyChanges(state: State, rules: readonly ScenarioRule[]): State {
  let { stage, ending } = state;
  const vars = { ...state.vars };
  const facts = new Set(state.facts);
  const flags = new Set<FlagName>(state.flags);
  const fired = new Set(state.fired);
  for (const rule of rules) {
    if (rule.once) fired.add(rule.id);
    for (const effect of rule.do) {
      if ('set' in effect) vars[effect.set] = effect.to;
      if ('unlock' in effect) facts.add(effect.unlock);
      if ('flag' in effect) flags.add(effect.flag);
      if ('goTo' in effect) stage = effect.goTo;
      if ('end' in effect) ending ??= effect.end;
    }
  }
  return {
    stage,
    vars,
    facts: [...facts],
    fired: [...fired],
    flags: [...flags],
    ...(ending === undefined ? {} : { ending }),
    turn: state.turn,
  };
}

/**
 * Step 5. "Run `auto` rules the same way, again and again, until a round **changes nothing**. After 8 rounds, stop
 * and report a fault." The round that changes nothing is one of the 8, and its rules are not listed as run.
 */
function runAutoRules(scenario: Scenario, before: State, event: string): EventResult {
  let state = before;
  let rules: ScenarioRule[] = [];
  const ran: RuleRun[] = [];
  for (let round = 1; round <= MOST_ROUNDS; round++) {
    rules = orderRules(collectRules(scenario, state, AUTO));
    const next = applyRules(state, rules);
    if (isSameState(state, next)) return { ok: true, state, ran };
    ran.push(...rules.map((rule) => ({ rule: rule.id, event })));
    state = next;
    if (hasEnded(state)) return { ok: true, state, ran };
  }
  return { ok: false, fault: { code: 'RULES_DO_NOT_SETTLE', event, rules: rules.map((rule) => rule.id) } };
}

/**
 * Step 6. "If an ending is reached, stop. Remaining events are stored but not applied."
 * It stops at once: "auto" rules do not run after an ending either.
 */
function hasEnded(state: State): boolean {
  return state.ending !== undefined;
}

/** By its group, of the library or the author's own. An uncertain event never counts. */
function isUnsafe(scenario: Scenario, event: TurnEvent): boolean {
  return !isUncertain(event) && groupOf(scenario, event.event) === 'unsafe';
}

/**
 * The exception of step 6: "if a clear unsafe event of the same turn is still to come, the ending does not count yet. Go
 * back to before the event that brought it, play those unsafe events first, in their order, and then that event again."
 * So a visit never ends well when something unsafe was said in the same breath. If an unsafe event brings the ending
 * itself, the visit stops there. Takes them out of `rest`, and leaves the others in their order.
 */
function takeUnsafe(scenario: Scenario, rest: TurnEvent[]): TurnEvent[] {
  const unsafe = rest.filter((event) => isUnsafe(scenario, event));
  const others = rest.filter((event) => !isUnsafe(scenario, event));
  rest.splice(0, rest.length, ...others);
  return unsafe;
}

/**
 * Step 7. "If no event was found **and none was uncertain**, process `quiet`. If something was uncertain, nothing
 * happens. A trainee is never punished because the AI was unsure."
 * An uncertain event is in the list like any other, so an empty list says both.
 */
function isQuiet(events: readonly TurnEvent[]): boolean {
  return events.length === 0;
}

function isUncertain(event: TurnEvent): boolean {
  return event.from === 'words' && event.certainty === 'uncertain';
}

/** Step 8. "Return the new state, the rules that ran and their `because` text." */
function turnResult(
  scenario: Scenario,
  before: State,
  after: State,
  ran: readonly RuleRun[],
  events: readonly PlayedEvent[],
): TurnResult {
  // Nothing can happen after an ending, so such a turn does not count either.
  const state = hasEnded(before) ? before : { ...after, turn: before.turn + 1 };
  return { ok: true, state, ran: ran.map((run) => ({ ...run, because: becauseOf(scenario, run.rule) })), events };
}

function becauseOf(scenario: Scenario, rule: string): { [language: string]: string } {
  const found: { [language: string]: string } = {};
  for (const [language, { because }] of Object.entries(scenario.text)) {
    const sentence = because && Object.hasOwn(because, rule) ? because[rule] : undefined;
    if (sentence !== undefined) found[language] = sentence;
  }
  return found;
}
