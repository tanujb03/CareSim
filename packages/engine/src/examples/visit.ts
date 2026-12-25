import { ENGINE_VERSION, type SavedTurn } from '../replay.ts';
import type { Scenario } from '../scenario.ts';
import { startState } from '../state.ts';
import { playTurn, type TurnEvent } from '../turn.ts';
import { said } from './small.ts';

// Only for tests: plays a visit and gives its turns as they are saved.

/** Each turn is one event, several, or none at all, which is silence. */
export function visit(
  scenario: Scenario,
  ...turns: readonly (string | readonly (string | TurnEvent)[])[]
): SavedTurn[] {
  let state = startState(scenario);
  return turns.map((turn, i) => {
    const heard = (typeof turn === 'string' ? [turn] : turn).map((one, at) =>
      typeof one === 'string' ? said(one, at) : one,
    );
    const result = playTurn(scenario, state, heard);
    if (!result.ok) throw new Error(`The rules do not settle after "${result.fault.event}"`);
    state = result.state;
    const ran = result.ran.map(({ rule, event }) => ({ rule, event }));
    return { n: i + 1, engine: ENGINE_VERSION, events: result.events, ran, state };
  });
}
