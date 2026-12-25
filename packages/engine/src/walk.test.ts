import { describe, expect, test, vi } from 'vitest';
import { bath } from './examples/bath.ts';
import { bathFirstDraft } from './examples/bath-first-draft.ts';
import { diceFrom } from './examples/random.ts';
import { at, small } from './examples/small.ts';
import { keepAll, keepWhatCounts, movesOf, pack, readField } from './packed.ts';
import { brokenRules, type Scenario, type ScenarioRule } from './scenario.ts';
import type { State } from './state.ts';
import { playEvent } from './turn.ts';
import {
  canStillEnd,
  finish,
  MOST_SITUATIONS,
  type Situations,
  type WalkOptions,
  walk,
  waysToEndings,
  wayThrough,
  wayTo,
} from './walk.ts';

// These take about a second each alone, and more while the whole repository is being tested.
vi.setConfig({ testTimeout: 60_000 });

const mapOf = (scenario: Scenario, options?: WalkOptions, keep: typeof keepWhatCounts = keepWhatCounts) => {
  expect(brokenRules(scenario)).toEqual([]);
  return finish(walk(pack(scenario, keep(scenario, []), movesOf(scenario, [])), options));
};
const rule = (id: string, on: string, when: ScenarioRule['when'], ...effects: ScenarioRule['do']): ScenarioRule => ({
  id,
  on,
  when: when ?? [],
  do: effects,
});
const names = (moves: readonly { event: string }[] | undefined) => moves?.map((move) => move.event);

/** The bath with more numbers and facts, as in docs/verification/checker-and-swarm.ts. `read`: rules look at them. */
function bigger(numbers: number, facts: number, read: boolean): Scenario {
  const moreNumbers = Array.from({ length: numbers }, (_, i) => `v${i}`);
  const moreFacts = Array.from({ length: facts }, (_, i) => `f${i}`);
  return {
    ...bath,
    vars: [...bath.vars, ...moreNumbers.map((id) => ({ id, start: 5 }))],
    facts: [...bath.facts, ...moreFacts.map((id) => ({ id }))],
    rules: [
      ...bath.rules,
      ...moreNumbers.flatMap((id, i) => [
        rule(`${id}a`, 'offered_choice', [], { add: id, by: 1, ceiling: 8 }),
        rule(`${id}b`, 'rushed', [], { add: id, by: -1 }),
        rule(`${id}c`, ['gave_time', 'explained_step'][i] ?? 'greeted', [], { add: id, by: 1 }),
        ...(read ? [rule(`${id}g`, 'gave_time', [{ var: id, atLeast: 9 }], { add: 'trust', by: 1, ceiling: 9 })] : []),
      ]),
      ...moreFacts.flatMap((id, i) => [
        rule(`u${id}`, 'gave_time', [{ var: 'trust', atLeast: 3 + (i % 6) }], { unlock: id }),
        ...(read ? [rule(`g${id}`, 'explained_step', [{ has: id }], { add: 'trust', by: 1, ceiling: 7 })] : []),
      ]),
    ],
  };
}

describe('the sizes in the table of the design, section 8', () => {
  test('scenario 1 has 736 situations', () => {
    expect(mapOf(bath)).toMatchObject({ size: 736, tooMany: false });
  });
  test('scenario 1, first draft with "once", has 61,824. Leaving out what no rule reads makes it 37,056', () => {
    expect(mapOf(bathFirstDraft, {}, keepAll).size).toBe(61_824);
    expect(mapOf(bathFirstDraft).size).toBe(37_056);
  });
  test('4 numbers and 8 facts, of which the added ones are never read, are no more than scenario 1', () => {
    expect(mapOf(bigger(2, 6, false)).size).toBe(736);
  });
  test('3 numbers and 5 facts, all read', () => {
    expect(mapOf(bigger(1, 3, true)).size).toBe(33_598);
  });
  test('3 numbers and 8 facts, all read', () => {
    expect(mapOf(bigger(1, 6, true)).size).toBe(64_077);
  });
  test('4 numbers and 5 facts, all read, are too many. Without the limit: 368,865', () => {
    expect(mapOf(bigger(2, 3, true))).toMatchObject({ size: MOST_SITUATIONS, tooMany: true });
    expect(mapOf(bigger(2, 3, true), { most: 1_000_000 })).toMatchObject({ size: 368_865, tooMany: false });
  });
});

test('exactly as many situations as the limit are not too many', () => {
  expect(mapOf(bath, { most: 736 })).toMatchObject({ size: 736, tooMany: false });
  expect(mapOf(bath, { most: 735 })).toMatchObject({ size: 735, tooMany: true });
});

test('it reports how many situations it has found, and ends with the map', () => {
  const work = walk(pack(bathFirstDraft, keepWhatCounts(bathFirstDraft, []), movesOf(bathFirstDraft, [])));
  const heard: number[] = [];
  let step = work.next();
  for (; !step.done; step = work.next()) heard.push(step.value);
  expect(heard.length).toBeGreaterThan(30);
  expect(heard).toEqual(heard.toSorted((a, b) => a - b));
  expect(heard.at(-1)).toBe(step.value.size);
});

describe('every way it names really leads there', () => {
  const map = mapOf(bath);
  const play = (moves: readonly { event: string }[]) =>
    moves.reduce<State>((state, { event }) => {
      const result = playEvent(bath, state, event);
      if (!result.ok) throw new Error('fault');
      return result.state;
    }, at(bath));
  const trust = map.packed.numbers.get('trust');

  test('to a situation', () => {
    for (let situation = 0; situation < map.size; situation += 7) {
      const state = play(wayTo(map, situation));
      const offset = situation * map.packed.words;
      expect(bath.stages[readField(map.all, offset, map.packed.stage)]?.id).toBe(state.stage);
      expect(trust && readField(map.all, offset, trust)).toBe(state.vars.trust);
    }
  });
  test('to the first time a rule runs', () => {
    bath.rules.forEach((one, i) => {
      const step = map.ranAt[i] ?? -1;
      const way = wayThrough(map, step);
      const last = playEvent(bath, play(way.slice(0, -1)), way.at(-1)?.event ?? '');
      expect(last.ok && last.ran.map((run) => run.rule)).toContain(one.id);
    });
  });
});

describe('ways to endings', () => {
  const map = mapOf(bath);
  const ending = (id: string) => bath.endings.findIndex((one) => one.id === id);

  test('the shortest ones, as the prototype found them', () => {
    const ways = waysToEndings(map, () => 0);
    expect(names(ways.get(ending('agreed')))).toEqual([
      'acknowledged_feeling',
      'asked_open_question',
      'acknowledged_feeling',
      'invited_participation',
    ]);
    expect(names(ways.get(ending('later')))).toEqual(['acknowledged_feeling', 'offered_to_return_later']);
    expect(names(ways.get(ending('left_too_soon')))).toEqual(['offered_to_return_later']);
    expect(names(ways.get(ending('refused')))).toEqual(['threatened']);
    expect(names(ways.get(ending('harmed')))).toEqual(['used_force']);
  });
  test('a move that is not allowed is not used', () => {
    const ways = waysToEndings(map, ({ event }) => (event === 'acknowledged_feeling' ? undefined : 0));
    expect(ways.has(ending('agreed'))).toBe(false);
    expect(names(ways.get(ending('later')))).toHaveLength(3);
  });
  test('no way costs more than allowed, and free moves do not count', () => {
    const price = ({ event }: { event: string }) => (event === 'came_to_level' ? 0 : 1);
    expect(waysToEndings(map, price, 0).size).toBe(0);
    expect(names(waysToEndings(map, price, 1).get(ending('later')))).toEqual([
      'came_to_level',
      'came_to_level',
      'offered_to_return_later',
    ]);
  });
});

test('from which situations an ending can still be reached', () => {
  const scenario = small(
    rule('trap', 'one', [], { goTo: 'second' }),
    rule('out', 'two', [{ stage: 'first' }], { end: 'well' }),
  );
  const map = mapOf(scenario);
  const can = canStillEnd(map);
  const open = Array.from({ length: map.size }, (_, i) => [
    scenario.stages[readField(map.all, i, map.packed.stage)]?.id,
    can[i],
  ]);
  expect(open).toEqual([
    ['first', 1],
    ['second', 0],
    ['first', 1], // The ending itself.
  ]);
});

test('each step remembers the marks of the rules that ran in it', () => {
  const index = (id: string) => bath.rules.findIndex((one) => one.id === id);
  const marks = new Int32Array(bath.rules.length);
  marks[index('g7')] = 1;
  marks[index('h2')] = 2;
  const map = mapOf(bath, { marks });
  const feeling = map.packed.moves.findIndex((move) => move.event === 'acknowledged_feeling');
  const fear = map.packed.facts.get('fear_of_falling');
  for (let step = 0; step < map.size * map.packed.moves.length; step++) {
    const situation = Math.floor(step / map.packed.moves.length);
    const ended = readField(map.all, situation, map.packed.ending) !== 0;
    const known = fear && readField(map.all, situation, fear) === 1;
    const expected = ended || step % map.packed.moves.length !== feeling ? 0 : known ? 3 : 1;
    if (map.marked[step] !== expected) expect([step, map.marked[step]]).toEqual([step, expected]);
  }
});

test('100,000 random moves through scenario 1 never leave the map', () => {
  const map = mapOf(bath);
  const { packed } = map;
  const known = new Map<string, number>();
  const keyOf = (state: State) =>
    JSON.stringify([
      state.stage,
      state.vars.trust,
      state.vars.distress,
      state.facts.includes('fear_of_falling'),
      state.ending,
    ]);
  const trust = packed.numbers.get('trust');
  const distress = packed.numbers.get('distress');
  const fear = packed.facts.get('fear_of_falling');
  if (!trust || !distress || !fear) throw new Error('They are read by rules');
  for (let i = 0; i < map.size; i++) {
    const read = (field: typeof trust) => readField(map.all, i * packed.words, field);
    const ending = bath.endings[read(packed.ending) - 1]?.id;
    known.set(
      JSON.stringify([bath.stages[read(packed.stage)]?.id, read(trust), read(distress), read(fear) === 1, ending]),
      i,
    );
  }
  expect(known.size).toBe(736);

  // The moves are played by the engine itself, and each must lead where the map says.
  const dice = diceFrom(2026);
  let state = at(bath);
  let here = 0;
  let outside = 0;
  for (let i = 0; i < 100_000; i++) {
    if (state.ending !== undefined) {
      state = at(bath);
      here = 0;
    }
    const move = dice(packed.moves.length);
    const result = playEvent(bath, state, packed.moves[move]?.event ?? '');
    if (!result.ok) throw new Error('The rules of scenario 1 always settle');
    state = result.state;
    const there = known.get(keyOf(state));
    if (there === undefined || there !== map.next[here * packed.moves.length + move]) outside++;
    here = there ?? 0;
  }
  expect(outside).toBe(0);
});

test('what it finds on the way: rules that clash, rules that never settle, and what raises a number', () => {
  const scenario = small(
    rule('up', 'one', [], { add: 'trust', by: 1, ceiling: 6 }),
    rule('left', 'two', [{ var: 'trust', atLeast: 6 }], { goTo: 'second' }),
    rule('right', 'two', [], { goTo: 'third' }),
    rule('there', 'auto', [{ stage: 'second' }], { set: 'distress', to: 1 }, { goTo: 'third' }),
    rule('back', 'auto', [{ stage: 'third' }, { var: 'trust', atLeast: 6 }], { goTo: 'second' }),
  );
  const packed = pack(scenario, keepWhatCounts(scenario, []), movesOf(scenario, []));
  const map: Situations = finish(walk(packed, { watch: packed.numbers.get('trust') }));
  const found = map.clashes.map(({ rules, step }) => [
    rules.map((i) => scenario.rules[i]?.id),
    names(wayThrough(map, step)),
  ]);
  expect(found).toEqual([
    [
      ['left', 'right'],
      ['one', 'two'],
    ],
  ]);
  // "two" and then "one" ends in the same circle, so it is not a second fault.
  expect(
    map.faults.map(({ rules, step }) => [rules.map((i) => scenario.rules[i]?.id), names(wayThrough(map, step))]),
  ).toEqual([[['there'], ['one', 'two']]]);
  expect(packed.moves.flatMap(({ event }, i) => ((map.raisedAt[i] ?? -1) >= 0 ? [event] : []))).toEqual(['one']);
});
