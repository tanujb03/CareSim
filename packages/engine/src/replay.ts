import type { Scenario } from './scenario.ts';
import { isSameList, isSameState, type State, startState } from './state.ts';
import { type Fault, type PlayedEvent, playTurn, type RuleRun } from './turn.ts';

/**
 * The version of the rules engine, saved with every turn (design, section 7.4). Raise it whenever the same scenario,
 * state and events would give another result than before. The behaviour of a released version never changes.
 */
export const ENGINE_VERSION = '1';

/** The parts of a saved turn that matter here. */
export type SavedTurn = {
  /** Counted from 1, without gaps. */
  readonly n: number;
  /** The version of the engine that made it. */
  readonly engine: string;
  readonly events: readonly PlayedEvent[];
  /** The rules that ran, in their order. */
  readonly ran: readonly RuleRun[];
  /** The full state after the turn. */
  readonly state: State;
};

/**
 * Shows a visit again, turn by turn. It only reads what was saved: no rule runs and no scenario is needed, so it
 * works for a visit of any age (INV-16).
 */
export function replay(turns: readonly Pick<SavedTurn, 'n' | 'state'>[]): { n: number; state: State }[] {
  return inOrder(turns).map(({ n, state }) => ({ n, state }));
}

type Outcome = { readonly state: State; readonly rules: readonly string[] };
export type Difference = {
  readonly n: number;
  /** The version that made the saved turn. */
  readonly engine: string;
  readonly saved: Outcome;
  readonly now: Outcome | { readonly fault: Fault };
};

/**
 * Runs the rules of today on a saved visit, and reports every turn that would come out differently. Each turn begins
 * from the saved state before it, so one difference does not cause others after it. It changes nothing.
 */
export function recompute(scenario: Scenario, turns: readonly SavedTurn[]): Difference[] {
  let before = startState(scenario);
  const differences: Difference[] = [];
  for (const { n, engine, events, ran, state } of inOrder(turns)) {
    const saved: Outcome = { state, rules: ran.map((run) => run.rule) };
    const result = playTurn(scenario, before, events);
    if (!result.ok) {
      differences.push({ n, engine, saved, now: { fault: result.fault } });
    } else {
      const now: Outcome = { state: result.state, rules: result.ran.map((run) => run.rule) };
      const same = isSameState(saved.state, now.state) && isSameList(saved.rules, now.rules);
      if (!same) differences.push({ n, engine, saved, now });
    }
    before = state;
  }
  return differences;
}

/** By their number. A visit has one history without gaps or doubles (INV-06), so anything else is an error. */
export function inOrder<T extends { readonly n: number }>(turns: readonly T[]): T[] {
  const sorted = turns.toSorted((a, b) => a.n - b.n);
  const wrong = sorted.findIndex((turn, i) => turn.n !== i + 1);
  if (wrong !== -1) throw new Error(`Turn ${wrong + 1} is missing or saved twice`);
  return sorted;
}
