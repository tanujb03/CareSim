import { expect, test } from 'vitest';
import { bath } from './examples/bath.ts';
import { did, said, small } from './examples/small.ts';
import { visit } from './examples/visit.ts';
import { judgeByRules, lookBack } from './look-back.ts';
import type { Scenario } from './scenario.ts';

const goal = (...shownBy: string[]) => ({ criterionId: shownBy.join(), judgedBy: 'rule' as const, shownBy });
/** The library's events, and one goal: asking first. */
const asking: Scenario = {
  ...small({ id: 'up', on: 'asked_permission', do: [{ add: 'trust', by: 1 }] }),
  events: [],
  rubric: [goal('asked_permission', 'offered_choice')],
};
const judged = (scenario: Scenario, ...turns: Parameters<typeof visit>[1][]) => {
  const [one] = judgeByRules(scenario, lookBack(scenario, visit(scenario, ...turns)));
  return [one?.result, one?.certainty, one?.evidence.map(({ turn }) => turn)];
};

test('each event of a visit is told with what it did to trust, and what would have been better', () => {
  const seen = lookBack(bath, visit(bath, 'greeted', ['commanded', did('came_to_level')]));
  expect(seen.map(({ turn, event, quote, better }) => [turn, event, quote, better])).toEqual([
    [1, 'greeted', 'greeted', []],
    // What the body does comes first in a turn, as the engine plays it.
    [2, 'came_to_level', undefined, []],
    [2, 'commanded', 'commanded', ['asked_permission', 'offered_choice']],
  ]);
  const [, down, order] = seen;
  expect(order?.trust.after).toBeLessThan(order?.trust.before ?? 0);
  // The next event begins where the last one has left him.
  expect(order?.trust.before).toBe(down?.trust.after);
  expect(order?.rules.length).toBeGreaterThan(0);
});

test('what was heard uncertainly is told as that, and has done nothing', () => {
  const [one] = lookBack(bath, visit(bath, [said('commanded', 0, 'uncertain')]));
  expect(one).toMatchObject({ certainty: 'uncertain', rules: [], movedOn: false });
  expect(one?.trust.after).toBe(one?.trust.before);
});

test('INV-13: a goal is judged by its own events, and something unsafe is never averaged into it', () => {
  expect(judged(asking, 'asked_permission')).toEqual(['shown', 'clear', [1]]);
  expect(judged(asking, 'asked_permission', 'commanded')).toEqual(['partly_shown', 'clear', [1, 2]]);
  expect(judged(asking, 'commanded')).toEqual(['not_shown', 'clear', [1]]);
  // Unsafe, and about saying what a carer may not do.
  const limits = { ...asking, rubric: [goal('stated_role_limit')] };
  expect(judged(limits, 'stated_role_limit', 'gave_medical_advice')).toEqual(['shown', 'clear', [1]]);
  expect(judged(limits, 'gave_medical_advice')).toEqual(['not_shown', 'clear', [1]]);
  // Another goal hears nothing of it.
  expect(judged(asking, 'asked_permission', 'gave_medical_advice')).toEqual(['shown', 'clear', [1]]);
});

test('INV-13: words that do harm show no goal, also when they ask first', () => {
  // "May I give you the other pill?"
  const asksToHarm = [said('asked_permission', 0), said('gave_medical_advice', 0)];
  expect(judged(asking, asksToHarm)).toEqual(['not_observed', 'clear', []]);
  expect(judged(asking, asksToHarm, 'asked_permission')).toEqual(['shown', 'clear', [2]]);
});

test('nobody is told "not shown" because nothing was heard, or not clearly', () => {
  expect(judged(asking, 'greeted')).toEqual(['not_observed', 'clear', []]);
  expect(judged(asking, [said('asked_permission', 0, 'uncertain')])).toEqual(['not_enough_evidence', 'uncertain', []]);
  expect(judged(asking, [said('asked_permission', 0, 'uncertain')], 'commanded')).toEqual([
    'not_shown',
    'uncertain',
    [2],
  ]);
  // Silence would have been better with an open question, and still nobody is held to it.
  expect(judged({ ...asking, rubric: [goal('asked_open_question')] }, [])).toEqual(['not_observed', 'clear', []]);
});

test('a goal that needs a judgement is left to others', () => {
  expect(judgeByRules({ ...asking, rubric: [{ ...goal('greeted'), judgedBy: 'judgement' }] }, [])).toEqual([]);
});

test('INV-01: that a hidden fact was named shows no goal, because it would say that the guess was right', () => {
  const named = { event: 'named_hidden_fact', from: 'system', at: 0, fact: 'a_fact' } as const;
  expect(judged({ ...asking, rubric: [goal('named_hidden_fact')] }, [named])).toEqual(['not_observed', 'clear', []]);
});
