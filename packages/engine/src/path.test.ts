import * as fc from 'fast-check';
import { describe, expect, test, vi } from 'vitest';
import { bath } from './examples/bath.ts';
import { largest } from './examples/largest.ts';
import { diceFrom, randomContent } from './examples/random.ts';
import { did, said } from './examples/small.ts';
import { lookSlowly } from './examples/slow-path.ts';
import { visit } from './examples/visit.ts';
import { findPathNotTaken, type Moment } from './path.ts';
import type { SavedTurn } from './replay.ts';
import { brokenRules, type Scenario } from './scenario.ts';

// These take about a second each alone, and more while the whole repository is being tested.
vi.setConfig({ testTimeout: 60_000 });

const momentsOf = (scenario: Scenario, turns: readonly SavedTurn[]): readonly Moment[] => {
  const result = findPathNotTaken(scenario, turns);
  if (result.found === 'not_known') throw new Error(result.why);
  return result.found === 'moments' ? result.moments : [];
};
/** Short: turn, what was done, what would have been better. */
const advice = (scenario: Scenario, ...turns: Parameters<typeof visit>[1][]) =>
  momentsOf(scenario, visit(scenario, ...turns)).map(({ turn, did, better }) => [turn, did, better]);

const CLUMSY = [
  'greeted',
  'rushed',
  'asked_permission',
  'asked_open_question',
  'commanded',
  'acknowledged_feeling',
  'asked_open_question',
  'offered_to_return_later',
];

describe('the examples of docs/verification/path-and-quotes.ts', () => {
  test('the example in the design, section 12.4: turn 5, trust from 4 to 2, and it would have been 5', () => {
    const [first] = momentsOf(bath, visit(bath, ...CLUMSY));
    expect(first).toEqual({
      turn: 5,
      did: 'commanded',
      better: 'asked_permission',
      trust: { before: 4, after: 2, could: 5 },
      steps: { after: 5, could: 4 },
    });
  });
  test('the second moment of that visit: he was left too soon, and then there is no way any more', () => {
    const [, second, ...more] = momentsOf(bath, visit(bath, ...CLUMSY));
    expect(second).toMatchObject({
      turn: 8,
      did: 'offered_to_return_later',
      better: 'acknowledged_feeling',
      trust: { before: 4, after: 4, could: 6 },
    });
    expect(second?.steps).not.toHaveProperty('after');
    expect(more).toEqual([]);
  });
  test('somebody who argues', () => {
    const turns = visit(bath, 'introduced_self', 'argued_facts', 'argued_facts', 'patronised', 'ignored_refusal');
    expect(momentsOf(bath, turns)).toMatchObject([
      { turn: 4, did: 'patronised', better: 'used_respectful_address', trust: { before: 3, after: 1, could: 4 } },
      { turn: 5, did: 'ignored_refusal', better: 'acknowledged_feeling', trust: { before: 1, after: 0, could: 3 } },
    ]);
  });
  test('a good visit: there was no better path', () => {
    const turns = ['greeted', 'acknowledged_feeling', 'asked_open_question', 'acknowledged_feeling'];
    expect(findPathNotTaken(bath, visit(bath, ...turns, 'invited_participation'))).toEqual({
      found: 'nothing_better',
      looked: { turns: 5, mistakes: 0 },
    });
  });
});

describe('where it looks', () => {
  test('inside a turn, it goes back to just before that event, and not to the start of the turn', () => {
    const [moment] = momentsOf(bath, visit(bath, ['acknowledged_feeling', 'commanded']));
    expect(moment).toMatchObject({ turn: 1, did: 'commanded', trust: { before: 6, after: 4 } });
  });
  test('an uncertain event and one after an ending were never played, so they are no mistakes', () => {
    const unsure = visit(bath, [said('commanded', 0, 'uncertain')], ['offered_to_return_later', 'commanded']);
    expect(momentsOf(bath, unsure).map((moment) => moment.turn)).toEqual([2]);
    expect(findPathNotTaken(bath, unsure)).toMatchObject({ looked: { turns: 2, mistakes: 1 } });
  });
  test('silence can be a mistake, and force always is', () => {
    expect(advice(bath, 'acknowledged_feeling', [])).toEqual([[2, 'quiet', 'asked_open_question']]);
    expect(advice(bath, 'used_force')).toEqual([[1, 'used_force', 'gave_space']]);
  });
  test('leaving is one only if he was left too soon', () => {
    expect(advice(bath, 'offered_to_return_later')).toEqual([[1, 'offered_to_return_later', 'acknowledged_feeling']]);
    expect(advice(bath, 'acknowledged_feeling', 'offered_to_return_later')).toEqual([]);
  });
  test('body events are looked at like any other', () => {
    expect(advice(bath, [did('came_to_level')], 'commanded')).toEqual([[2, 'commanded', 'asked_permission']]);
  });
  test('no turns at all', () => {
    expect(findPathNotTaken(bath, [])).toEqual({ found: 'nothing_better', looked: { turns: 0, mistakes: 0 } });
  });
  test('a missing turn is an error, as everywhere', () => {
    expect(() => findPathNotTaken(bath, visit(bath, 'greeted', 'rushed').slice(1))).toThrow('missing');
  });
});

describe('what it advises', () => {
  test('at most two moments, in the order of the visit', () => {
    const turns = visit(bath, 'patronised', 'rushed', 'argued_facts', 'commanded');
    const moments = momentsOf(bath, turns);
    expect(moments).toHaveLength(2);
    expect(moments.map((one) => one.turn)).toEqual(moments.map((one) => one.turn).toSorted((a, b) => a - b));
  });
  test('never the same thing twice', () => {
    expect(advice(bath, 'argued_facts', 'argued_facts', 'argued_facts')).toHaveLength(1);
    // The best advice for both is to acknowledge the feeling, so the second one gets its other counterpart.
    const twice = advice(bath, 'threatened', 'greeted', 'ignored_refusal');
    expect(new Set(twice.map(([, , better]) => better)).size).toBe(twice.length);
  });
  test('never two moments in one turn', () => {
    expect(advice(bath, ['commanded', 'patronised', 'rushed'])).toHaveLength(1);
  });

  const withEvents = (...events: Scenario['events'][number][]): Scenario => ({
    ...bath,
    events: [...bath.events, ...events],
    rules: [...bath.rules, ...events.map(({ id }) => ({ id: `r_${id}`, on: id, do: [{ add: 'trust', by: -2 }] }))],
  });
  test("an author's own poor event goes by what the author named", () => {
    const sighed = { id: 'sighed', group: 'poor' as const, own: true, better: ['offered_choice'] };
    expect(advice(withEvents(sighed), 'sighed')).toEqual([[1, 'sighed', 'offered_choice']]);
  });
  test('a good event is never called a mistake, and nothing but a good or body event is ever advised', () => {
    const good = { id: 'sang', group: 'good' as const, own: true, better: ['offered_choice'] };
    expect(advice(withEvents(good), 'sang')).toEqual([]);
    const lost = {
      id: 'sighed',
      group: 'poor' as const,
      own: true,
      better: ['nothing_known', 'argued_facts', 'quiet'],
    };
    expect(advice(withEvents(lost), 'sighed')).toEqual([]);
  });
  test('an event of the library stays a mistake, also if the author calls it their own', () => {
    const events = bath.events.map((event) => ({ ...event, own: true }));
    expect(advice({ ...bath, events }, 'commanded', 'offered_to_return_later')).toEqual([
      [1, 'commanded', 'asked_permission'],
      [2, 'offered_to_return_later', 'acknowledged_feeling'],
    ]);
  });
  test('a better event that the scenario does not list changes nothing, and that can still be better', () => {
    const scenario = { ...bath, events: bath.events.filter((event) => event.id !== 'used_respectful_address') };
    const without = { ...scenario, rules: scenario.rules.filter((rule) => rule.id !== 'g3') };
    expect(momentsOf(without, visit(without, 'patronised'))).toMatchObject([
      { better: 'used_respectful_address', trust: { before: 4, after: 2, could: 4 } },
    ]);
  });
  test('a nearer ending counts before trust', () => {
    // Asking opens the door, though trust falls a little. Offering a choice only pleases him.
    const scenario: Scenario = {
      stages: [{ id: 'door' }, { id: 'inside' }],
      vars: [{ id: 'trust', start: 5 }],
      facts: [],
      events: [
        ...(['asked_permission', 'offered_choice', 'explained_step', 'greeted'] as const).map((id) => ({
          id,
          group: 'good' as const,
          own: false,
        })),
        { id: 'commanded', group: 'poor', own: false },
      ],
      rules: [
        { id: 'order', on: 'commanded', do: [{ add: 'trust', by: -1 }] },
        { id: 'ask', on: 'asked_permission', do: [{ goTo: 'inside' }, { add: 'trust', by: -2 }] },
        { id: 'choose', on: 'offered_choice', do: [{ add: 'trust', by: 3 }] },
        { id: 'end', on: 'explained_step', when: [{ stage: 'inside' }], do: [{ end: 'well' }] },
      ],
      endings: [
        { id: 'well', kind: 'good', main: true },
        { id: 'badly', kind: 'poor', main: false },
      ],
      text: {},
    };
    expect(momentsOf(scenario, visit(scenario, 'commanded'))).toEqual([
      {
        turn: 1,
        did: 'commanded',
        better: 'asked_permission',
        trust: { before: 5, after: 4, could: 3 },
        steps: { after: 2, could: 1 },
      },
    ]);
  });
  test('only the main ending counts, and not every good one', () => {
    const later: Scenario = {
      ...bath,
      endings: bath.endings.map((ending) => ({ ...ending, main: ending.id === 'later' })),
    };
    const [moment] = momentsOf(later, visit(later, ...CLUMSY.slice(0, 5)));
    expect(moment?.steps).toEqual({ after: 3, could: 2 });
  });
});

test('a visit in which a hidden fact was named is played again with that fact', () => {
  const scenario: Scenario = {
    ...bath,
    facts: bath.facts.map((fact) => ({ ...fact, visibility: 'hidden' })),
    events: [...bath.events, { id: 'named_hidden_fact', group: 'system', own: false }],
    rules: [
      ...bath.rules,
      { id: 'n1', on: 'named_hidden_fact', when: [{ names: 'misses_wife' }], do: [{ add: 'trust', by: 2 }] },
    ],
  };
  const named = { event: 'named_hidden_fact', from: 'system' as const, fact: 'misses_wife' };
  expect(advice(scenario, [named], 'commanded')).toEqual([[2, 'commanded', 'asked_permission']]);
});

test('INV-01 it says nothing about hidden facts, also if the better path would have opened one', () => {
  const turns = visit(bath, 'acknowledged_feeling', []);
  expect(advice(bath, 'acknowledged_feeling', [])).toEqual([[2, 'quiet', 'asked_open_question']]);
  const text = JSON.stringify(findPathNotTaken(bath, turns));
  for (const { id } of bath.facts) expect(text).not.toContain(id);
});

describe('when it cannot know', () => {
  test('a visit that these rules would have played differently', () => {
    const turns = visit(bath, 'greeted', 'commanded', 'rushed');
    const other = { ...bath, rules: bath.rules.map((rule) => (rule.id === 'p2' ? { ...rule, do: [] } : rule)) };
    expect(findPathNotTaken(other, turns)).toEqual({ found: 'not_known', why: 'other_rules', turn: 2 });
  });
  test('a draft without trust', () => {
    const draft: Scenario = { ...bath, vars: [], rules: [] };
    expect(findPathNotTaken(draft, visit(draft, 'rushed'))).toEqual({ found: 'not_known', why: 'no_trust' });
  });
  test('a draft with too many situations', () => {
    const numbers = ['a', 'b', 'c', 'd', 'e', 'f'];
    const draft: Scenario = {
      ...bath,
      vars: [...bath.vars, ...numbers.map((id) => ({ id, start: 0 }))],
      rules: [
        ...bath.rules,
        ...numbers.flatMap((id, i) => [
          { id: `up_${id}`, on: bath.events[i]?.id ?? '', do: [{ add: id, by: 1 }] },
          { id: `read_${id}`, on: 'quiet', when: [{ var: id, atLeast: 10 }], do: [{ add: 'trust', by: 1 }] },
        ]),
      ],
    };
    expect(findPathNotTaken(draft, visit(draft, 'rushed'))).toEqual({ found: 'not_known', why: 'too_complex' });
  });
  test('a rule that leads nowhere is an error, as it is for a turn', () => {
    const broken = { ...bath, rules: [{ id: 'x', on: 'greeted', do: [{ goTo: 'moon' }] }] };
    expect(() => findPathNotTaken(broken, [])).toThrow('no_such_stage');
  });
});

test('300 random visits: a slow and simple search finds the same moments', async () => {
  const seen = { moments: 0, two: 0, lost: 0, nothing: 0 };
  await fc.assert(
    fc.property(fc.integer(), fc.integer({ min: 1, max: 10 }), fc.boolean(), (seed, rules, useBath) => {
      const random = randomContent(seed, rules);
      // With poor events in it, or there would be little to find.
      const scenario: Scenario = useBath
        ? bath
        : { ...random, events: [...random.events, ...bath.events.filter((event) => event.group === 'poor')] };
      fc.pre(brokenRules(scenario).length === 0);
      const dice = diceFrom(~seed);
      const events = [...scenario.events.map((event) => event.id).filter((id) => id !== 'auto'), 'quiet'];
      let turns: SavedTurn[];
      try {
        const pick = () => Array.from({ length: dice(3) }, () => events[dice(events.length)] ?? 'quiet');
        turns = visit(scenario, ...Array.from({ length: 6 }, pick));
      } catch {
        return; // The rules do not settle, so such a visit cannot have been saved.
      }
      const frozen = JSON.stringify([scenario, turns]);
      const moments = momentsOf(scenario, turns);
      expect(JSON.stringify([scenario, turns])).toBe(frozen);
      const slow = lookSlowly(scenario, turns);
      const LOST = 1_000_000;
      expect(
        moments.map(({ turn, did, better, trust, steps }) => ({
          ...{ turn, did, better },
          trust: [trust.before, trust.after, trust.could],
          steps: [steps.after ?? LOST, steps.could ?? LOST],
        })),
      ).toEqual(slow);
      seen.moments += moments.length;
      if (moments.length === 2) seen.two++;
      if (moments.length === 0) seen.nothing++;
      if (moments.some((moment) => moment.steps.after === undefined)) seen.lost++;
    }),
    { numRuns: 300 },
  );
  // The random visits must really have all of this, or they would prove nothing.
  expect(Math.min(seen.two, seen.lost, seen.nothing)).toBeGreaterThan(10);
});

test('the largest scenario, with 30 poor turns', () => {
  const turns = visit(largest, ...Array.from({ length: 30 }, (_, i) => (i % 3 ? `poor_${i % 2}` : `good_${i % 14}`)));
  expect(findPathNotTaken(largest, turns).found).toBe('moments');
});
