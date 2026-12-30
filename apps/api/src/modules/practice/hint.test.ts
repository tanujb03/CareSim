import { startState } from '@caresim/engine';
import { describe, expect, test } from 'vitest';
import { BATH } from '../../test/practice.ts';
import { hintAt } from './hint.ts';

/** The stages he is in after each turn. */
const after = (...stages: string[]) => stages.map((stage, i) => ({ n: i + 1, state: { ...startState(BATH), stage } }));

describe('one hint at a time', () => {
  test('those of the stage in their order, then those without a stage, then none', () => {
    const played = Array.from({ length: 5 }, () => 'refusing');
    const seen = [0, 1, 2, 3, 4].map((n) => hintAt(BATH, after(...played.slice(0, n))));
    expect(seen).toEqual(['say_why_you_came', 'sit_down', 'ask_not_tell', 'wait_for_him', undefined]);
  });

  test('a stage that comes back goes on where it stopped, and nothing comes twice', () => {
    const stages = ['listening', 'refusing', 'listening', 'refusing', 'willing'];
    const seen = [0, 1, 2, 3, 4, 5].map((n) => hintAt(BATH, after(...stages.slice(0, n))));
    expect(seen).toEqual([
      'say_why_you_came',
      'stay_with_it',
      'sit_down',
      'wait_for_him',
      'ask_not_tell',
      'do_it_together',
    ]);
  });

  test('the turns may come in any order', () => {
    const turns = after('listening', 'refusing');
    expect(hintAt(BATH, turns.toReversed())).toBe(hintAt(BATH, turns));
  });
});
