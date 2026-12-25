import type { Flag } from '@caresim/contracts';
import type { Scenario } from './scenario.ts';

/**
 * Where a visit stands (design, section 7.1). Everything in it is read-only: only the engine makes a new state,
 * and nobody else changes one (INV-02).
 */
export type State = {
  /** Current stage. */
  readonly stage: string;
  /** Current numbers, each from 0 to 10. */
  readonly vars: { readonly [name: string]: number };
  /** Unlocked hidden facts. */
  readonly facts: readonly string[];
  /** Rules marked "once" that have already run. */
  readonly fired: readonly string[];
  readonly flags: readonly FlagName[];
  /** Missing until an ending is reached. */
  readonly ending?: string;
  /** Turn count. Not visible to ordinary rules. */
  readonly turn: number;
};
export type FlagName = ReturnType<(typeof Flag)['parse']>;

const LOWEST = 0;
const HIGHEST = 10;

/** Every number in a scenario's state stays between 0 and 10 (design, section 7). */
export function keepInRange(value: number): number {
  return Math.min(HIGHEST, Math.max(LOWEST, value));
}

/** The state before the first turn. */
export function startState(scenario: Scenario): State {
  const first = scenario.stages[0];
  if (!first) throw new Error('A scenario without a stage cannot start');
  return {
    stage: first.id,
    vars: Object.fromEntries(scenario.vars.map((one) => [one.id, one.start])),
    facts: [],
    fired: [],
    flags: [],
    turn: 0,
  };
}

/** A number of the state. A missing one is never taken for 0. */
export function numberOf(state: State, name: string): number {
  const value = Object.hasOwn(state.vars, name) ? state.vars[name] : undefined;
  if (value === undefined) throw new Error(`The state has no number called "${name}"`);
  return value;
}

/** Whether nothing changed from one state to the next. Facts, rules and flags are only ever added, so counting them is enough. */
export function isUnchanged(before: State, after: State): boolean {
  return (
    before.stage === after.stage &&
    before.ending === after.ending &&
    before.facts.length === after.facts.length &&
    before.fired.length === after.fired.length &&
    before.flags.length === after.flags.length &&
    Object.keys(before.vars).every((name) => before.vars[name] === after.vars[name])
  );
}
