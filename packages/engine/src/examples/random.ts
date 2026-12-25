import * as fc from 'fast-check';
import type { RuleCondition, RuleEffect, Scenario, ScenarioRule } from '../scenario.ts';
import type { TurnEvent } from '../turn.ts';

// Only for tests: random scenarios and random turns. Small sets of names, so that rules often meet each other.

const STAGES = ['calm', 'upset', 'open'];
const VARS = ['trust', 'distress'];
const FACTS = ['fear', 'grief', 'pain'];
const ENDINGS = ['well', 'badly'];
export const EVENTS = ['asked', 'rushed', 'waited'];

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

export const anyScenario: fc.Arbitrary<Scenario> = fc.record({
  stages: fc.constant(STAGES.map((id) => ({ id }))),
  vars: fc.tuple(...VARS.map((id) => fc.record({ id: fc.constant(id), start: level }))),
  facts: fc.constant(FACTS.map((id) => ({ id }))),
  events: fc.constant(EVENTS.map((id) => ({ id, group: 'good' as const, own: true }))),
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
export const uncertainEvent = words(fc.constant('uncertain'));
export const wordEvent = words(fc.constantFrom('clear', 'clear', 'uncertain'));
export const bodyEvent: fc.Arbitrary<TurnEvent> = fc.record({
  event: oneOf(EVENTS),
  from: fc.constant('body' as const),
});

/** The events of one turn, and of a whole visit. */
export const anyTurn = fc.array(fc.oneof({ weight: 4, arbitrary: wordEvent }, { weight: 1, arbitrary: bodyEvent }), {
  maxLength: 4,
});
export const anyVisit = fc.array(anyTurn, { minLength: 1, maxLength: 5 });
