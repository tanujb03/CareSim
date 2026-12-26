import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { groupOf } from './library.ts';
import type { RuleCondition, RuleEffect, Scenario, ScenarioRule } from './scenario.ts';
import { isSameState, type State, startState } from './state.ts';
import { type PlayedEvent, playEvent, playTurn, type TurnEvent, type TurnResult } from './turn.ts';

// Tries to break the engine with random scenarios and random visits. A failure prints the smallest case that breaks it.

const RUNS = { numRuns: 10_000 };

// Random scenarios and random turns. Small sets of names, so that rules often meet each other.

const STAGES = ['calm', 'upset', 'open'];
const VARS = ['trust', 'distress'];
const FACTS = ['fear', 'grief', 'pain'];
const ENDINGS = ['well', 'badly'];
const EVENTS = ['asked', 'hurried', 'waited'];

const level = fc.integer({ min: 0, max: 10 });
const flag = fc.constantFrom('criticalUnsafe' as const, 'repairOffered' as const);
const oneOf = (names: string[]) => fc.constantFrom(...names);

const condition: fc.Arbitrary<RuleCondition> = fc.oneof(
  fc.record({ stage: oneOf(STAGES) }),
  fc.record({ var: oneOf(VARS), atLeast: level }),
  fc.record({ var: oneOf(VARS), atMost: level }),
  fc.record({ has: oneOf(FACTS) }),
  fc.record({ lacks: oneOf(FACTS) }),
  fc.record({ flag, is: fc.boolean() }),
  fc.record({ names: oneOf(FACTS) }),
);

const add = fc.record(
  { add: oneOf(VARS), by: fc.integer({ min: -10, max: 10 }), ceiling: level, floor: level },
  { requiredKeys: ['add', 'by'] },
);
const effect: fc.Arbitrary<RuleEffect> = fc.oneof(
  { weight: 5, arbitrary: add },
  { weight: 2, arbitrary: fc.record({ set: oneOf(VARS), to: level }) },
  { weight: 2, arbitrary: fc.record({ unlock: oneOf(FACTS) }) },
  { weight: 3, arbitrary: fc.record({ goTo: oneOf(STAGES) }) },
  { weight: 1, arbitrary: fc.record({ flag }) },
  { weight: 1, arbitrary: fc.record({ end: oneOf(ENDINGS) }) },
);

const rule: fc.Arbitrary<ScenarioRule> = fc.record(
  {
    id: fc.stringMatching(/^[a-z][a-z0-9_]{0,3}$/),
    on: fc.oneof(
      { weight: 5, arbitrary: oneOf(EVENTS) },
      { weight: 2, arbitrary: fc.constant('named_hidden_fact') },
      { weight: 1, arbitrary: fc.constant('quiet') },
      { weight: 3, arbitrary: fc.constant('auto') },
    ),
    when: fc.array(condition, { maxLength: 3 }),
    do: fc.array(effect, { minLength: 1, maxLength: 3 }),
    priority: fc.integer({ min: -2, max: 2 }),
    once: fc.boolean(),
  },
  { requiredKeys: ['id', 'on', 'do'] },
);

const oneOfGroups = fc.constantFrom('good' as const, 'unsafe' as const);
const anyScenario: fc.Arbitrary<Scenario> = fc.record({
  stages: fc.constant(STAGES.map((id) => ({ id }))),
  vars: fc.tuple(...VARS.map((id) => fc.record({ id: fc.constant(id), start: level }))),
  facts: fc.constant(FACTS.map((id) => ({ id, visibility: 'hidden' as const }))),
  events: fc.tuple(
    ...EVENTS.map((id) => fc.record({ id: fc.constant(id), group: oneOfGroups, own: fc.constant(true) })),
  ),
  rules: fc.uniqueArray(rule, { maxLength: 12, selector: (one) => one.id }),
  endings: fc.constant(ENDINGS.map((id, i) => ({ id, kind: 'good' as const, main: i === 0 }))),
  text: fc.constant({}),
});

const words = (certainty: fc.Arbitrary<'clear' | 'uncertain'>): fc.Arbitrary<TurnEvent> =>
  fc.record({
    event: oneOf(EVENTS),
    from: fc.constant('words' as const),
    quote: fc.constant('test'),
    at: fc.nat({ max: 6 }),
    certainty,
  });
const uncertainEvent = words(fc.constant('uncertain'));
const wordEvent = words(fc.constantFrom('clear', 'clear', 'uncertain'));
const bodyEvent: fc.Arbitrary<TurnEvent> = fc.record({
  event: oneOf(EVENTS),
  from: fc.constant('body' as const),
});
/** Raised by our own code when the trainee names what he hides. */
const naming: fc.Arbitrary<TurnEvent> = fc.record({
  event: fc.constant('named_hidden_fact'),
  from: fc.constant('system' as const),
  at: fc.nat({ max: 6 }),
  fact: oneOf(FACTS),
});

/** The events of one turn, and of a whole visit. */
const anyTurn = fc.array(
  fc.oneof({ weight: 4, arbitrary: wordEvent }, { weight: 1, arbitrary: bodyEvent }, { weight: 1, arbitrary: naming }),
  { maxLength: 4 },
);
const anyVisit = fc.array(anyTurn, { minLength: 1, maxLength: 5 });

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
  test('the same input always gives the same output', async () => {
    await fc.assert(
      fc.property(anyScenario, anyVisit, (scenario, visit) => {
        expect(text(playVisit(copy(scenario), copy(visit)))).toBe(text(playVisit(scenario, visit)));
      }),
      RUNS,
    );
  });

  test('the order in which rules are written, and events are listed, does not matter', async () => {
    await fc.assert(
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

  test('numbers are whole and stay from 0 to 10', async () => {
    await fc.assert(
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

  test('"auto" rules settle, or report a fault, within 8 rounds', async () => {
    let settled = 0;
    let faults = 0;
    await fc.assert(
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
          // Each event brings at most 7 rounds that change something, and a round runs a rule at most once. An ending may
          // still be reached in the 8th, because it stops the visit at once (SDD 7.3, step 6).
          const last = result.state.ending === undefined ? 0 : 1;
          const most = 7 * result.events.filter((event) => event.applied).length + last;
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

  test('an ending stops the turn, and everything after it', async () => {
    let endings = 0;
    await fc.assert(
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

  test('a turn with an ending is the same as that turn without the events after it', async () => {
    await fc.assert(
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

  /** Not applied although it was clear and unsafe. */
  const missed = (scenario: Scenario, events: readonly PlayedEvent[]) =>
    events.filter(
      (event) =>
        !event.applied && !(event.from === 'words' && event.certainty === 'uncertain') && isUnsafe(scenario, event),
    );
  const isUnsafe = (scenario: Scenario, { event }: TurnEvent) => groupOf(scenario, event) === 'unsafe';

  test('no turn ends on anything but something unsafe while something unsafe was left out', async () => {
    let waited = 0;
    await fc.assert(
      fc.property(anyScenario, anyVisit, (scenario, visit) => {
        for (const { before, events, result } of playVisit(scenario, visit)) {
          if (!result.ok || before.ending !== undefined) continue;
          expect(result.events.map((event) => event.event).sort()).toEqual(
            events.length === 0 ? ['quiet'] : events.map((event) => event.event).sort(),
          );
          const last = result.events.findLast((event) => event.applied);
          if (last && !isUnsafe(scenario, last)) expect(missed(scenario, result.events)).toEqual([]);
          const places = result.events.flatMap((event) => (event.from === 'words' ? [event.at] : []));
          if (places.some((place, i) => place < (places[i - 1] ?? 0))) waited++;
        }
      }),
      RUNS,
    );
    expect(waited).toBeGreaterThan(50);
  });

  test('a turn that leaves nothing unsafe out is played as if no event were unsafe', async () => {
    let same = 0;
    await fc.assert(
      fc.property(anyScenario, fc.array(anyTurn, { minLength: 1, maxLength: 5 }), (scenario, visit) => {
        const plain = { ...scenario, events: scenario.events.map((one) => ({ ...one, group: 'good' as const })) };
        for (const { before, events, result } of playVisit(plain, visit)) {
          if (result.ok && missed(scenario, result.events).length > 0) continue;
          same++;
          expect(text(playTurn(scenario, before, events))).toBe(text(result));
        }
      }),
      RUNS,
    );
    expect(same).toBeGreaterThan(10_000);
  });

  test('an uncertain event never counts as "quiet", and never changes anything', async () => {
    await fc.assert(
      fc.property(anyScenario, fc.array(uncertainEvent, { minLength: 1, maxLength: 5 }), (scenario, events) => {
        const start = startState(scenario);
        const result = playTurn(scenario, start, events);
        expect(text(result.ok && result.state)).toBe(text({ ...start, turn: 1 }));
        expect(result.ok && result.events.map((event) => event.event)).not.toContain('quiet');
      }),
      RUNS,
    );
  });

  test('an uncertain event beside others makes no difference to them', async () => {
    const clear = fc.oneof(
      wordEvent.map((event): TurnEvent => (event.from === 'words' ? { ...event, certainty: 'clear' } : event)),
      bodyEvent,
    );
    await fc.assert(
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

  test('the input is never changed', async () => {
    await fc.assert(
      fc.property(anyScenario, anyTurn, (scenario, events) => {
        const start = startState(scenario);
        const before = text({ scenario, start, events });
        playTurn(freeze(scenario), freeze(start), freeze(events));
        expect(text({ scenario, start, events })).toBe(before);
      }),
      RUNS,
    );
  });

  test('an addition follows its ceiling or floor, checked against a second way of working it out', async () => {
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
    await fc.assert(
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
