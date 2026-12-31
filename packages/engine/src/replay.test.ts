import { describe, expect, test } from 'vitest';
import { bath } from './examples/bath.ts';
import { savedVisit } from './examples/saved-visit.ts';
import * as engine from './index.ts';
import { ENGINE_VERSION, recompute, replay, type SavedTurn } from './replay.ts';
import type { Scenario } from './scenario.ts';

const states = savedVisit.map(({ n, state }) => ({ n, state }));

describe('INV-16 a saved visit can be shown again', () => {
  test('INV-16 it replays turn by turn to its ending', () => {
    const shown = replay(savedVisit);
    expect(shown).toEqual(states);
    expect(shown.map(({ state }) => state.vars.trust)).toEqual([5, 5, 6, 4, 4, 6, 6, 9, 9]);
    expect(shown.at(-1)?.state.ending).toBe('agreed');
  });

  test('INV-16 also after it was written to a database and read again', () => {
    expect(replay(JSON.parse(JSON.stringify(savedVisit)))).toEqual(states);
  });

  test('INV-16 nothing but the number and the state of a turn is even looked at', () => {
    const looked = new Set<string | symbol>();
    const watched = savedVisit.map(
      (turn) =>
        new Proxy(turn, {
          get(target, name) {
            looked.add(name);
            return Reflect.get(target, name);
          },
        }),
    );
    replay(watched);
    expect([...looked].sort()).toEqual(['n', 'state']);
  });

  test('INV-16 it does not matter which version of the engine made it', () => {
    expect(replay(savedVisit.map((turn) => ({ ...turn, engine: 'long gone' })))).toEqual(states);
  });
});

describe('the history has no gaps and no doubles', () => {
  test('turns come in the order of their numbers', () => {
    expect(replay(savedVisit.toReversed())).toEqual(states);
  });
  test('no turns yet', () => {
    expect(replay([])).toEqual([]);
    expect(recompute(bath, [])).toEqual([]);
  });
  test.each<[string, readonly SavedTurn[], string]>([
    ['the first is missing', savedVisit.slice(1), 'Turn 1'],
    ['one in the middle is missing', savedVisit.toSpliced(3, 1), 'Turn 4'],
    ['one is there twice', savedVisit.toSpliced(3, 0, ...savedVisit.slice(3, 4)), 'Turn 5'],
  ])('%s: an error, never a guess', (_, turns, message) => {
    expect(() => replay(turns)).toThrow(message);
    expect(() => recompute(bath, turns)).toThrow(message);
  });
});

describe('recompute', () => {
  /** The bath scenario with one rule changed, as if the engine or the rules had moved on. */
  const withRule = (id: string, change: Partial<Scenario['rules'][number]>): Scenario => ({
    ...bath,
    rules: bath.rules.map((rule) => (rule.id === id ? { ...rule, ...change } : rule)),
  });

  test(`version ${ENGINE_VERSION} still gives the same visit. If this fails, the behaviour changed: raise ENGINE_VERSION`, () => {
    expect(new Set(savedVisit.map((turn) => turn.engine))).toEqual(new Set(['1']));
    expect(recompute(bath, savedVisit)).toEqual([]);
    expect(recompute(bath, JSON.parse(JSON.stringify(savedVisit)))).toEqual([]);
  });

  test('a difference is reported once, where it is, with both results', () => {
    const now = recompute(withRule('p1', { do: [{ add: 'trust', by: -1 }] }), savedVisit);
    expect(now).toEqual([
      {
        n: 4,
        engine: '1',
        saved: { state: savedVisit[3]?.state, rules: ['p1'] },
        now: { state: { ...savedVisit[3]?.state, vars: { trust: 5, distress: 5 } }, rules: ['p1'] },
      },
    ]);
  });

  test('other rules with the same result are a difference too', () => {
    const twin = { id: 'z1', on: 'rushed', do: [{ add: 'trust', by: 0 }] };
    const now = recompute({ ...bath, rules: [...bath.rules, twin] }, savedVisit);
    expect(now.map(({ n, now }) => [n, 'rules' in now && now.rules])).toEqual([[4, ['p1', 'z1']]]);
  });

  test('rules that no longer settle are reported as such', () => {
    const circle: Scenario['rules'] = [
      { id: 'x1', on: 'auto', when: [{ stage: 'refusing' }], do: [{ goTo: 'willing' }] },
      { id: 'x2', on: 'auto', when: [{ stage: 'willing' }], do: [{ goTo: 'refusing' }] },
    ];
    const [found] = recompute({ ...bath, rules: [...bath.rules, ...circle] }, savedVisit.slice(0, 1));
    expect(found?.now).toMatchObject({ fault: { code: 'RULES_DO_NOT_SETTLE', event: 'greeted' } });
  });

  test('every kind of difference in a state is seen', () => {
    const [first] = savedVisit;
    if (!first) throw new Error('no turn');
    const changes: Partial<SavedTurn['state']>[] = [
      { stage: 'willing' },
      { vars: { trust: 4, distress: 5 } },
      { vars: { trust: 5 } },
      { vars: { trust: 5, distress: 5, anger: 0 } },
      { facts: ['misses_wife'] },
      { fired: ['g1'] },
      { flags: ['repairOffered'] },
      { ending: 'later' },
      { turn: 2 },
    ];
    for (const change of changes) {
      const turn = { ...first, state: { ...first.state, ...change } };
      expect(recompute(bath, [turn]), JSON.stringify(change)).toHaveLength(1);
    }
    const listedOtherwise = { ...first, state: { ...first.state, vars: { distress: 5, trust: 5 } } };
    expect(recompute(bath, [listedOtherwise])).toEqual([]);
  });
});

test('what other packages can use', () => {
  expect(Object.keys(engine).sort()).toEqual([
    'CHECKS',
    'COUNTERPARTS',
    'DEMO_TURNS',
    'ENGINE_VERSION',
    'LIBRARY',
    'MOST_TURNS',
    'PROFILES',
    'PROFILE_NAMES',
    'TRAINEES',
    'betterEvents',
    'brokenRules',
    'checkInSteps',
    'checkScenario',
    'findEmergency',
    'findNamed',
    'findPathNotTaken',
    'findQuote',
    'findWords',
    'groupOf',
    'isUnsafeEvent',
    'judgeByRules',
    'keepProven',
    'lookBack',
    'namingTerms',
    'phrases',
    'playEvent',
    'playTurn',
    'quickFindings',
    'recompute',
    'replay',
    'runSwarm',
    'shareWords',
    'startState',
    'wordsOf',
  ]);
});
