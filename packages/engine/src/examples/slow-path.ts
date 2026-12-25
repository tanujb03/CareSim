import { betterEvents, LIBRARY } from '../library.ts';
import type { SavedTurn } from '../replay.ts';
import type { Scenario } from '../scenario.ts';
import { type State, startState } from '../state.ts';
import { playEvent } from '../turn.ts';

// Only for tests. The path not taken once more, as simply as possible: it plays everything with the engine itself, and
// looks for each distance anew. It shares nothing with path.ts but the engine and the table of better events.

const LOST = 1_000_000;

/** The fewest good and body events from a state to the main ending. LOST if there is no way. */
function stepsFrom(scenario: Scenario, from: State): number {
  const known: string[] = [...LIBRARY.good, ...LIBRARY.body];
  const library: string[] = Object.values(LIBRARY).flat();
  const kind = scenario.events
    .filter(({ id, group }) => known.includes(id) || (!library.includes(id) && ['good', 'body'].includes(group)))
    .map((event) => event.id)
    .filter((id) => id !== 'auto');
  const isMain = (state: State) => scenario.endings.find((one) => one.id === state.ending)?.main === true;
  const keyOf = ({ turn, ...rest }: State) => JSON.stringify(rest);
  const seen = new Set([keyOf(from)]);
  let edge = [from];
  for (let steps = 0; edge.length > 0; steps++) {
    if (edge.some(isMain)) return steps;
    const next: State[] = [];
    for (const state of edge) {
      for (const event of kind) {
        const result = playEvent(scenario, state, event);
        if (!result.ok || seen.has(keyOf(result.state))) continue;
        seen.add(keyOf(result.state));
        next.push(result.state);
      }
    }
    edge = next;
  }
  return LOST;
}

export type SlowMoment = { turn: number; did: string; better: string; trust: number[]; steps: number[] };

export function lookSlowly(scenario: Scenario, turns: readonly SavedTurn[]): SlowMoment[] {
  const library: string[] = Object.values(LIBRARY).flat();
  const kindOf = (id: string) => {
    const known = Object.entries(LIBRARY).find(([, ids]) => (ids as readonly string[]).includes(id))?.[0];
    return known ?? scenario.events.find((one) => one.id === id)?.group ?? '';
  };
  const all: (SlowMoment & { nearer: number; more: number })[] = [];
  let state = startState(scenario);
  for (const turn of turns) {
    for (const { event, applied } of turn.events) {
      if (!applied) continue;
      const before = state;
      const real = playEvent(scenario, before, event);
      if (!real.ok) throw new Error('It was played once already');
      state = real.state;
      const ending = scenario.endings.find((one) => one.id === real.state.ending)?.kind;
      if (!library.includes(event) && !['poor', 'unsafe'].includes(kindOf(event))) continue;
      for (const better of betterEvents(scenario, event, ending)) {
        const other = playEvent(scenario, before, better);
        if (!['good', 'body'].includes(kindOf(better)) || !other.ok) continue;
        const trust = [before, real.state, other.state].map((one) => one.vars.trust ?? 0);
        const steps = [real.state, other.state].map((one) => stepsFrom(scenario, one));
        const nearer = (steps[0] ?? 0) - (steps[1] ?? 0);
        const more = (trust[2] ?? 0) - (trust[1] ?? 0);
        if (nearer > 0 || (nearer === 0 && more > 0)) {
          all.push({ turn: turn.n, did: event, better, trust, steps, nearer, more });
        }
      }
    }
  }
  const first = (list: typeof all) =>
    list.find((a) => list.every((b) => a.nearer > b.nearer || (a.nearer === b.nearer && a.more >= b.more)));
  const one = first(all);
  const two = one && first(all.filter(({ turn, better }) => turn !== one.turn && better !== one.better));
  return [one, two]
    .flatMap((moment) => (moment ? [moment] : []))
    .sort((a, b) => a.turn - b.turn)
    .map(({ turn, did, better, trust, steps }) => ({ turn, did, better, trust, steps }));
}
