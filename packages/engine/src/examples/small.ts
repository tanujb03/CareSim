import type { Scenario, ScenarioRule } from '../scenario.ts';
import type { State } from '../state.ts';
import { startState } from '../state.ts';
import type { TurnEvent, TurnResult } from '../turn.ts';

// Only for tests: a tiny scenario around the rules a test gives, and short ways to write events.

export const small = (...rules: ScenarioRule[]): Scenario => ({
  stages: [{ id: 'first' }, { id: 'second' }, { id: 'third' }],
  vars: [
    { id: 'trust', start: 5 },
    { id: 'distress', start: 5 },
  ],
  facts: [{ id: 'secret' }, { id: 'other' }],
  events: ['one', 'two', 'three'].map((id) => ({ id, group: 'good', own: true })),
  endings: [
    { id: 'well', kind: 'good', main: true },
    { id: 'badly', kind: 'poor', main: false },
  ],
  rules,
  text: {},
});

export const said = (event: string, at = 0, certainty: 'clear' | 'uncertain' = 'clear'): TurnEvent => ({
  event,
  from: 'words',
  quote: event,
  at,
  certainty,
});
export const did = (event: string): TurnEvent => ({ event, from: 'body' });

/** The start of a scenario, with some of it replaced. */
export const at = (scenario: Scenario, changes: Partial<State> = {}): State => ({
  ...startState(scenario),
  ...changes,
});

/** The result of a turn that must not end in a fault. */
export function fine(result: TurnResult): Extract<TurnResult, { ok: true }> {
  if (!result.ok) throw new Error(`The rules do not settle after "${result.fault.event}"`);
  return result;
}
