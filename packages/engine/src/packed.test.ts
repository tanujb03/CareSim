import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { bath } from './examples/bath.ts';
import { diceFrom, randomContent } from './examples/random.ts';
import {
  createPlayer,
  type Field,
  isPossible,
  type Kept,
  keepAll,
  keepWhatCounts,
  type Move,
  movesOf,
  type Packed,
  pack,
  packState,
  readField,
} from './packed.ts';
import { brokenRules, type Scenario } from './scenario.ts';
import { type State, startState } from './state.ts';
import { playEvent } from './turn.ts';

/** A situation as the engine writes it, with only the parts that are kept, and lists in the order of the alphabet. */
function unpacked(packed: Packed, words: Int32Array) {
  const { stage, ending, numbers, facts, fired, flags, scenario } = packed;
  const those = (fields: ReadonlyMap<string, Field>) =>
    [...fields].flatMap(([name, field]) => (readField(words, 0, field) === 1 ? [name] : [])).sort();
  return {
    stage: scenario.stages[readField(words, 0, stage)]?.id,
    ending: scenario.endings[readField(words, 0, ending) - 1]?.id,
    vars: Object.fromEntries([...numbers].map(([name, field]) => [name, readField(words, 0, field)])),
    facts: those(facts),
    fired: those(fired),
    flags: those(flags),
  };
}
function onlyKept(state: State, kept: Kept) {
  return {
    stage: state.stage,
    ending: state.ending,
    vars: Object.fromEntries([...kept.numbers].map((name) => [name, state.vars[name]])),
    facts: state.facts.filter((fact) => kept.facts.has(fact)).sort(),
    fired: [...state.fired].sort(),
    flags: state.flags.filter((flag) => kept.flags.has(flag)).sort(),
  };
}

/** As text: far quicker to compare than to walk through. */
const text = (value: unknown) => JSON.stringify(value);
/** Asks Vitest only if there is a difference to show: asking it costs more than all the rest of these tests. */
function same(one: unknown, other: unknown): void {
  if (text(one) !== text(other)) expect(one).toEqual(other);
}

type Keep = (scenario: Scenario, moves: readonly Move[]) => Kept;

/** Plays a visit with both forms of the engine, and compares them after every step. */
function comparePlay(scenario: Scenario, keep: Keep, choose: (sides: number) => number, steps: number) {
  const moves = movesOf(
    scenario,
    scenario.facts.map((fact) => fact.id),
  );
  const kept = keep(scenario, moves);
  const packed = pack(scenario, kept, moves);
  const player = createPlayer(packed);
  const quick = createPlayer(packed);
  let state = startState(scenario);
  player.now.set(packed.start);
  same(unpacked(packed, player.now), onlyKept(state, kept));
  const seen = { steps: 0, faults: 0, endings: 0, rules: 0 };

  for (let i = 0; i < steps; i++) {
    const move = choose(moves.length);
    const before = player.now.slice();
    const { event = '', fact } = moves[move] ?? {};
    const truth = playEvent(scenario, state, event, fact);
    const settled = player.play(move);
    same(settled, truth.ok);
    const names = (from: number, to: number) => [...player.tried.subarray(from, to)].map((r) => scenario.rules[r]?.id);
    if (!truth.ok) {
      same(names(player.count.lastRound, player.count.tried), truth.fault.rules);
      return { ...seen, faults: 1 };
    }
    same(unpacked(packed, player.now), onlyKept(truth.state, kept));
    same([...packState(packed, truth.state)], [...player.now]);
    same(
      names(0, player.count.ran),
      truth.ran.map((run) => run.rule),
    );
    if (i > 0) {
      // The short cut for a situation in which "auto" rules have already settled leads to the same place.
      quick.now.set(before);
      same(quick.play(move, true), true);
      same([...quick.now], [...player.now]);
    }
    state = truth.state;
    seen.steps++;
    seen.rules += truth.ran.length;
    if (state.ending !== undefined) seen.endings = 1;
  }
  return seen;
}

describe('the packed form does what the engine does', { timeout: 120_000 }, () => {
  test.each([
    ['with everything kept', keepAll],
    ['with only what counts', keepWhatCounts],
  ])('10,000 random scenarios, %s', async (_, keep) => {
    const total = { steps: 0, faults: 0, endings: 0, rules: 0 };
    await fc.assert(
      fc.property(fc.integer(), fc.integer({ min: 1, max: 14 }), (seed, rules) => {
        const scenario = randomContent(seed, rules);
        fc.pre(brokenRules(scenario).length === 0);
        const seen = comparePlay(scenario, keep, diceFrom(~seed), 8);
        for (const part of ['steps', 'faults', 'endings', 'rules'] as const) total[part] += seen[part];
      }),
      { numRuns: 10_000 },
    );
    // The random scenarios must really reach all of this.
    expect(total.steps).toBeGreaterThan(50_000);
    expect(total.faults).toBeGreaterThan(200);
    expect(total.endings).toBeGreaterThan(2_000);
    expect(total.rules).toBeGreaterThan(20_000);
  });

  test('a scenario too big for one whole number: 60 rules that run once, 10 facts and 4 numbers', () => {
    const names = Array.from({ length: 10 }, (_, i) => `n${i}`);
    const scenario: Scenario = {
      ...bath,
      vars: names.slice(0, 4).map((id) => ({ id, start: 5 })),
      facts: names.map((id) => ({ id })),
      rules: Array.from({ length: 60 }, (_, i) => ({
        id: `r${i}`,
        on: i % 3 === 0 ? 'auto' : (bath.events[i % 12]?.id ?? ''),
        when: [{ var: names[i % 4] ?? '', atLeast: i % 8 }, { lacks: names[i % 10] ?? '' }],
        do: [{ add: names[i % 4] ?? '', by: i % 2 ? 1 : -1 }, { unlock: names[(i * 7) % 10] ?? '' }],
        once: true,
      })),
    };
    expect(brokenRules(scenario)).toEqual([]);
    expect(pack(scenario, keepAll(scenario), []).words).toBe(3);
    for (let seed = 0; seed < 200; seed++) comparePlay(scenario, keepAll, diceFrom(seed), 20);
  });
});

describe('what is kept', () => {
  const withRule = (rule: Scenario['rules'][number]): Scenario => ({ ...bath, rules: [rule] });

  test('what a rule reads, and nothing else', () => {
    const kept = keepWhatCounts(bath, []);
    expect([...kept.numbers].sort()).toEqual(['distress', 'trust']);
    expect([...kept.facts]).toEqual(['fear_of_falling']); // "misses_wife" is never read.
    expect([...kept.flags]).toEqual(['criticalUnsafe']);
    expect(keepWhatCounts(withRule({ id: 'r', on: 'greeted', do: [{ add: 'trust', by: 1 }] }), []).numbers.size).toBe(
      0,
    );
    const offered = withRule({ id: 'r', on: 'greeted', do: [{ flag: 'repairOffered' }] });
    expect(keepWhatCounts(offered, []).flags.size).toBe(0);
  });

  test('what an "auto" rule changes, because it decides whether the rules settle', () => {
    const growing = withRule({ id: 'r', on: 'auto', do: [{ add: 'trust', by: 1 }] });
    const scenario = { ...growing, vars: [{ id: 'trust', start: 0 }] };
    expect(playEvent(scenario, startState(scenario), 'greeted').ok).toBe(false);
    const packed = pack(scenario, keepWhatCounts(scenario, []), movesOf(scenario, []));
    const player = createPlayer(packed);
    player.now.set(packed.start);
    expect(player.play(0)).toBe(false);
  });
});

describe('moves', () => {
  test('every event, "quiet" even if it is not listed, and never "auto"', () => {
    const own = (id: string) => ({ id, group: 'good' as const, own: true });
    const scenario = { ...bath, events: [own('greeted'), own('auto'), own('greeted')] };
    expect(movesOf(scenario, ['a'])).toEqual([{ event: 'greeted' }, { event: 'quiet' }]);
  });
  test('naming a hidden fact keeps that fact, but only where a rule listens', () => {
    const listens: Scenario = {
      ...bath,
      events: [{ id: 'named_hidden_fact', group: 'system', own: false }],
      rules: [{ id: 'r', on: 'named_hidden_fact', do: [{ unlock: 'misses_wife' }] }],
    };
    const moves = movesOf(listens, ['misses_wife']);
    expect([...keepWhatCounts(listens, moves).facts]).toEqual(['misses_wife']);
    expect([...keepWhatCounts({ ...listens, rules: [] }, moves).facts]).toEqual([]);
    expect(() => pack(listens, keepWhatCounts(listens, []), moves)).toThrow('has to be kept');

    const packed = pack(listens, keepWhatCounts(listens, moves), moves);
    const player = createPlayer(packed);
    player.now.set(packed.start);
    expect(isPossible(packed, 0, player.now)).toBe(true);
    player.play(0);
    expect(isPossible(packed, 0, player.now)).toBe(false);
    expect(isPossible(packed, 1, player.now)).toBe(true);
  });
  test('only the fact that a rule listens for is kept, and each fact has its own rules', () => {
    const tells = (id: string, fact?: string) => ({
      ...{ id, on: 'named_hidden_fact', do: [{ add: 'trust', by: 1 }] },
      when: fact === undefined ? [] : [{ names: fact }],
    });
    const visit = (...rules: Scenario['rules']): Scenario => ({
      ...bath,
      events: [{ id: 'named_hidden_fact', group: 'system', own: false }],
      rules,
    });
    const both = ['fear_of_falling', 'misses_wife'];
    const packedOf = (scenario: Scenario) => {
      const moves = movesOf(scenario, both);
      return pack(scenario, keepWhatCounts(scenario, moves), moves);
    };
    const rulesOf = ({ rulesOf, scenario }: Packed) =>
      rulesOf.map((list) => list.rules.map((rule) => scenario.rules[rule.index]?.id));

    const one = packedOf(visit(tells('fear', 'fear_of_falling')));
    expect([...one.facts.keys()]).toEqual(['fear_of_falling']);
    expect(rulesOf(one)).toEqual([['fear'], [], []]);
    expect(one.lockOf.map((lock) => lock !== undefined)).toEqual([true, false, false]);

    const each = packedOf(visit(tells('fear', 'fear_of_falling'), tells('wife', 'misses_wife'), tells('any')));
    expect(rulesOf(each)).toEqual([['any', 'fear'], ['any', 'wife'], []]);
    expect([...each.twinOf]).toEqual([0, 1, 2]);

    const alike = packedOf(visit(tells('any')));
    expect([...alike.facts.keys()]).toEqual(both);
    expect([...alike.twinOf]).toEqual([0, 0, 2]);
  });
  test('naming a hidden fact is one move for each', () => {
    const scenario = { ...bath, events: [{ id: 'named_hidden_fact', group: 'system' as const, own: false }] };
    expect(movesOf(scenario, ['fear_of_falling', 'misses_wife'])).toEqual([
      { event: 'named_hidden_fact', fact: 'fear_of_falling' },
      { event: 'named_hidden_fact', fact: 'misses_wife' },
      { event: 'quiet' },
    ]);
    expect(movesOf(scenario, [])).toEqual([{ event: 'quiet' }]);
  });
});
