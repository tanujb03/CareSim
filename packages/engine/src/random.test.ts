import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { anyScenario, anyTurn, anyVisit, bodyEvent, uncertainEvent, wordEvent } from './examples/random.ts';
import type { Scenario } from './scenario.ts';
import { isSameState, type State, startState } from './state.ts';
import { playEvent, playTurn, type TurnEvent, type TurnResult } from './turn.ts';

// Tries to break the engine with random scenarios and random visits. A failure prints the smallest case that breaks it.

const RUNS = { numRuns: 10_000 };

/** Every turn of a visit with the state before it, up to a fault. */
function playVisit(scenario: Scenario, visit: readonly TurnEvent[][]) {
  const turns: { before: State; events: TurnEvent[]; result: TurnResult }[] = [];
  let state = startState(scenario);
  for (const events of visit) {
    const result = playTurn(scenario, state, events);
    turns.push({ before: state, events, result });
    if (!result.ok) break;
    state = result.state;
  }
  return turns;
}

/** Makes every later change to a value, however deep, an error. */
function freeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(freeze);
  }
  return value;
}

/** Whole values as text: far quicker to compare than to walk through, and the order of names must be the same too. */
const text = (value: unknown) => JSON.stringify(value);
const copy = <T>(value: T): T => JSON.parse(text(value));

// Each test takes one or two seconds alone, and more while the whole repository is being tested.
describe(`${RUNS.numRuns} random visits`, { timeout: 60_000 }, () => {
  test('the same input always gives the same output', () => {
    fc.assert(
      fc.property(anyScenario, anyVisit, (scenario, visit) => {
        expect(text(playVisit(copy(scenario), copy(visit)))).toBe(text(playVisit(scenario, visit)));
      }),
      RUNS,
    );
  });

  test('the order in which rules are written, and events are listed, does not matter', () => {
    fc.assert(
      fc.property(anyScenario, fc.array(wordEvent, { maxLength: 5 }), fc.nat(), (scenario, events, turn) => {
        const turned = <T>(list: readonly T[]) => {
          const by = list.length ? turn % list.length : 0;
          return [...list.slice(by), ...list.slice(0, by)].reverse();
        };
        const start = startState(scenario);
        const one = playTurn(scenario, start, events);
        const other = playTurn({ ...scenario, rules: turned(scenario.rules) }, start, turned(events));
        // The list of events may differ only where two are the same in place and name.
        const compared = (result: TurnResult) => text(result.ok ? [result.state, result.ran] : result.fault);
        expect(compared(other)).toBe(compared(one));
      }),
      RUNS,
    );
  });

  test('numbers are whole and stay from 0 to 10', () => {
    fc.assert(
      fc.property(anyScenario, anyVisit, (scenario, visit) => {
        for (const { result } of playVisit(scenario, visit)) {
          if (!result.ok) continue;
          const wrong = Object.values(result.state.vars).filter((n) => !Number.isInteger(n) || n < 0 || n > 10);
          expect(wrong).toEqual([]);
        }
      }),
      RUNS,
    );
  });

  test('"auto" rules settle, or report a fault, within 8 rounds', () => {
    let settled = 0;
    let faults = 0;
    fc.assert(
      fc.property(anyScenario, anyVisit, (scenario, visit) => {
        const autos = scenario.rules.filter((rule) => rule.on === 'auto');
        const onlyAutos = { ...scenario, rules: autos };
        for (const { result } of playVisit(scenario, visit)) {
          if (!result.ok) {
            faults++;
            expect(result.fault.code).toBe('RULES_DO_NOT_SETTLE');
            expect(result.fault.rules.length).toBeGreaterThan(0);
            continue;
          }
          settled++;
          // Each event brings at most 7 rounds that change something, and a round runs a rule at most once.
          const most = 7 * result.events.filter((event) => event.applied).length;
          const often = autos.filter(({ id }) => result.ran.filter((run) => run.rule === id).length > most);
          expect(often).toEqual([]);
          // Settled means settled: one more round changes nothing.
          if (result.state.ending !== undefined || !result.events.some((event) => event.applied)) continue;
          const again = playEvent(onlyAutos, result.state, 'nothing');
          expect(again.ok && isSameState(result.state, again.state)).toBe(true);
        }
      }),
      RUNS,
    );
    // The random scenarios must really reach both.
    expect(settled).toBeGreaterThan(1000);
    expect(faults).toBeGreaterThan(20);
  });

  test('an ending stops the turn, and everything after it', () => {
    let endings = 0;
    fc.assert(
      fc.property(anyScenario, anyVisit, (scenario, visit) => {
        for (const { before, result } of playVisit(scenario, visit)) {
          if (!result.ok) continue;
          if (before.ending !== undefined) {
            expect(text([result.state, result.ran])).toBe(text([before, []]));
          } else if (result.state.ending !== undefined) {
            endings++;
            const rules = result.ran.map((run) => scenario.rules.find((rule) => rule.id === run.rule));
            const end = rules.findIndex((rule) => rule?.do.some((effect) => 'end' in effect));
            expect(end).toBeGreaterThanOrEqual(0);
            // After the rule that ends it, only rules of the same round: none for another event, and no "auto" ones.
            expect(rules.slice(end).filter((rule) => rule?.on !== rules[end]?.on)).toEqual([]);
            expect(result.events.findLast((event) => event.applied)?.event).toBe(result.ran.at(-1)?.event);
          }
        }
      }),
      RUNS,
    );
    expect(endings).toBeGreaterThan(1000);
  });

  test('a turn with an ending is the same as that turn without the events after it', () => {
    fc.assert(
      fc.property(anyScenario, fc.array(wordEvent, { minLength: 1, maxLength: 5 }), (scenario, events) => {
        const whole = playTurn(scenario, startState(scenario), events);
        if (!whole.ok || whole.state.ending === undefined) return;
        const applied = whole.events.filter((event) => event.applied);
        const short = playTurn(scenario, startState(scenario), applied);
        expect(text(short.ok && short.state)).toBe(text(whole.state));
      }),
      RUNS,
    );
  });

  test('an uncertain event never counts as "quiet", and never changes anything', () => {
    fc.assert(
      fc.property(anyScenario, fc.array(uncertainEvent, { minLength: 1, maxLength: 5 }), (scenario, events) => {
        const start = startState(scenario);
        const result = playTurn(scenario, start, events);
        expect(text(result.ok && result.state)).toBe(text({ ...start, turn: 1 }));
        expect(result.ok && result.events.map((event) => event.event)).not.toContain('quiet');
      }),
      RUNS,
    );
  });

  test('an uncertain event beside others makes no difference to them', () => {
    const clear = fc.oneof(
      wordEvent.map((event): TurnEvent => (event.from === 'words' ? { ...event, certainty: 'clear' } : event)),
      bodyEvent,
    );
    fc.assert(
      fc.property(
        anyScenario,
        fc.array(clear, { minLength: 1, maxLength: 4 }),
        uncertainEvent,
        (scenario, events, extra) => {
          const start = startState(scenario);
          const without = playTurn(scenario, start, events);
          const beside = playTurn(scenario, start, [extra, ...events]);
          expect(text(beside.ok && beside.state)).toBe(text(without.ok && without.state));
        },
      ),
      RUNS,
    );
  });

  test('the input is never changed', () => {
    fc.assert(
      fc.property(anyScenario, anyTurn, (scenario, events) => {
        const start = startState(scenario);
        const before = text({ scenario, start, events });
        playTurn(freeze(scenario), freeze(start), freeze(events));
        expect(text({ scenario, start, events })).toBe(before);
      }),
      RUNS,
    );
  });

  test('an addition follows its ceiling or floor, checked against a second way of working it out', () => {
    // One step of 1 at a time, instead of the arithmetic in the engine.
    const slowly = (now: number, by: number, limit: number | undefined) => {
      let value = now;
      for (let i = 0; i < Math.abs(by); i++) {
        if (limit !== undefined && (by > 0 ? value >= limit : value <= limit)) break;
        value += Math.sign(by);
      }
      return Math.max(0, Math.min(10, value));
    };
    const level = fc.integer({ min: 0, max: 10 });
    fc.assert(
      fc.property(
        anyScenario,
        level,
        fc.integer({ min: -10, max: 10 }),
        fc.option(level, { nil: undefined }),
        (any, now, by, limit) => {
          const effect = { add: 'trust', by, ...(limit === undefined ? {} : { ceiling: limit, floor: limit }) };
          const scenario = { ...any, rules: [{ id: 'r', on: 'asked', do: [effect] }] };
          const start = startState(scenario);
          const result = playEvent(scenario, { ...start, vars: { ...start.vars, trust: now } }, 'asked');
          expect(result.ok && result.state.vars.trust).toBe(slowly(now, by, limit));
        },
      ),
      RUNS,
    );
  });
});
