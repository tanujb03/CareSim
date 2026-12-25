import { describe, expect, test } from 'vitest';
import { small } from './examples/small.ts';
import { keepInRange, numberOf, startState } from './state.ts';

test('a visit starts at the first stage, with the numbers of the scenario and nothing unlocked', () => {
  expect(startState(small())).toEqual({
    stage: 'first',
    vars: { trust: 5, distress: 5 },
    facts: [],
    fired: [],
    flags: [],
    turn: 0,
  });
});

test('a scenario without a stage cannot start', () => {
  expect(() => startState({ ...small(), stages: [] })).toThrow('without a stage');
});

test('a number stays as it is from 0 to 10, and ends there otherwise', () => {
  expect([-3, 0, 4, 10, 12].map(keepInRange)).toEqual([0, 0, 4, 10, 10]);
});

describe('a number that is not there', () => {
  test.each(['anger', 'constructor'])('"%s" is an error, never 0', (name) => {
    expect(() => numberOf(startState(small()), name)).toThrow(`"${name}"`);
  });
});
