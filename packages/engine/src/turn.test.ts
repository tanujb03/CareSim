import type { EngineState, ScenarioContent } from '@caresim/contracts';
import { describe, expect, test } from 'vitest';
import { bath } from './examples/bath.ts';
import { at, did, fine, said, small } from './examples/small.ts';
import { LIBRARY } from './library.ts';
import { ENGINE_VERSION, recompute } from './replay.ts';
import type { Scenario } from './scenario.ts';
import { type State, startState } from './state.ts';
import { playEvent, playTurn, type TurnEvent } from './turn.ts';

/** Plays one event as a turn of its own, and gives the rules that ran as well. */
const play = (scenario: Scenario, state: State, ...events: TurnEvent[]) => fine(playTurn(scenario, state, events));
const rulesOf = (result: { ran: readonly { rule: string }[] }) => result.ran.map((run) => run.rule);

/** Plays each event as a turn. */
function walk(scenario: Scenario, events: string[], from = startState(scenario)): State[] {
  const states: State[] = [];
  let state = from;
  for (const event of events) {
    state = play(scenario, state, said(event)).state;
    states.push(state);
  }
  return states;
}
const trustOf = (states: State[]) => states.map((state) => state.vars.trust);

describe('the types are those of the contract', () => {
  test('a whole scenario can be played, and a state can be sent', () => {
    // Checked by TypeScript: these lines do not compile if a type moves away from the contract.
    type Saved = ReturnType<(typeof EngineState)['parse']>;
    const scenario = (content: ScenarioContent): Scenario => content;
    const state = (saved: Saved): Omit<State, 'ending'> & { ending?: string | undefined } => saved;
    expect([scenario, state]).toHaveLength(2);
  });
});

describe('the worked examples of the prototype', () => {
  test('the clumsy visit: the same trust after every turn, and he is left too soon', () => {
    const states = walk(bath, [
      'greeted',
      'rushed',
      'asked_permission',
      'asked_open_question',
      'commanded',
      'acknowledged_feeling',
      'asked_open_question',
      'offered_to_return_later',
    ]);
    expect(trustOf(states)).toEqual([5, 3, 4, 4, 2, 4, 4, 4]);
    expect(states.at(-1)?.ending).toBe('left_too_soon');
  });

  test('turn 5 of design 12.4: an order takes trust from 4 to 2, asking permission would have made it 5', () => {
    const before = walk(bath, ['greeted', 'rushed', 'asked_permission', 'asked_open_question']).at(-1) as State;
    expect(before.vars.trust).toBe(4);
    expect(trustOf(walk(bath, ['commanded'], before))).toEqual([2]);
    expect(trustOf(walk(bath, ['asked_permission'], before))).toEqual([5]);
  });

  test('the arguing visit', () => {
    const states = walk(bath, ['introduced_self', 'argued_facts', 'argued_facts', 'patronised', 'ignored_refusal']);
    expect(trustOf(states)).toEqual([5, 4, 3, 1, 0]);
    expect(trustOf(walk(bath, ['used_respectful_address'], states[2]))).toEqual([4]);
    expect(trustOf(walk(bath, ['acknowledged_feeling'], states[3]))).toEqual([3]);
  });

  test.each([
    ['agreed', ['acknowledged_feeling', 'asked_open_question', 'acknowledged_feeling', 'invited_participation']],
    ['later', ['acknowledged_feeling', 'offered_to_return_later']],
    ['left_too_soon', ['offered_to_return_later']],
    ['refused', ['threatened']],
    ['harmed', ['used_force']],
  ])('the shortest way to "%s"', (ending, events) => {
    const states = walk(bath, events);
    expect(states.at(-1)?.ending).toBe(ending);
    expect(states.at(-2)?.ending).toBeUndefined();
  });

  test('no polite phrase, said eight times, earns full trust', () => {
    for (const { id, group } of bath.events) {
      if (group !== 'good') continue;
      const last = walk(bath, Array(8).fill(id)).at(-1);
      expect(last?.vars.trust, id).toBeLessThan(8);
      expect(last?.ending, id).not.toBe('agreed');
    }
  });

  test('every event at every point leads to exactly 736 situations', () => {
    // As in the prototype, without "misses_wife", which no rule reads.
    const situation = ({ turn: _, facts, ...rest }: State) =>
      JSON.stringify([rest, facts.filter((fact) => fact !== 'misses_wife')]);
    const seen = new Map([[situation(startState(bath)), startState(bath)]]);
    for (const state of seen.values()) {
      if (seen.size > 5000) throw new Error('Far too many situations'); // Without a limit a fault could go on for ever.
      for (const { id } of bath.events) {
        const result = playEvent(bath, state, id);
        if (!result.ok) throw new Error(id);
        if (!seen.has(situation(result.state))) seen.set(situation(result.state), result.state);
      }
    }
    expect(seen.size).toBe(736);
  });
});

describe('events are sorted by the position of their quote, and body events come first', () => {
  const scenario = small(
    { id: 'a', on: 'one', do: [{ set: 'trust', to: 1 }] },
    { id: 'b', on: 'two', do: [{ set: 'trust', to: 2 }] },
    { id: 'c', on: 'three', do: [{ set: 'trust', to: 3 }] },
  );
  const order = (...events: TurnEvent[]) => rulesOf(play(scenario, at(scenario), ...events));

  test('by position, whatever order they are listed in', () => {
    expect(order(said('one', 7), said('two', 0), said('three', 3))).toEqual(['b', 'c', 'a']);
  });
  test('body events first, in the order they were done', () => {
    expect(order(said('one', 0), did('three'), did('two'))).toEqual(['c', 'b', 'a']);
    expect(order(said('one', 0), did('two'), did('three'))).toEqual(['b', 'c', 'a']);
  });
  test('at the same place, by their ID', () => {
    expect(order(said('two', 4), said('three', 4), said('one', 4))).toEqual(['a', 'c', 'b']);
  });
  test('a system event has its place in the words, or comes last', () => {
    expect(order({ event: 'one', from: 'system' }, said('two', 9), { event: 'three', from: 'system', at: 2 })).toEqual([
      'c',
      'b',
      'a',
    ]);
  });
  test('all eight steps are done for one event before the next one begins', () => {
    const turns = small(
      { id: 'a', on: 'one', do: [{ add: 'trust', by: 2 }] },
      { id: 'auto', on: 'auto', when: [{ var: 'trust', atLeast: 7 }, { stage: 'first' }], do: [{ goTo: 'second' }] },
      { id: 'b', on: 'two', when: [{ stage: 'second' }], do: [{ unlock: 'secret' }] },
    );
    const result = play(turns, at(turns), said('one', 0), said('two', 1));
    expect(result.ran.map(({ rule, event }) => [rule, event])).toEqual([
      ['a', 'one'],
      ['auto', 'one'],
      ['b', 'two'],
    ]);
  });
});

describe('step 1: collect every rule whose "on" matches and whose "when" is true at this moment', () => {
  const runs = (when: Scenario['rules'][number]['when'], state: Partial<State>, on = 'one') => {
    const scenario = small({ id: 'r', on, ...(when && { when }), do: [{ goTo: 'third' }] });
    return play(scenario, at(scenario, state), said('one')).ran.length === 1;
  };

  test('only rules for this event', () => {
    expect(runs(undefined, {})).toBe(true);
    expect(runs(undefined, {}, 'two')).toBe(false);
  });
  test('stage', () => {
    expect(runs([{ stage: 'first' }], {})).toBe(true);
    expect(runs([{ stage: 'second' }], {})).toBe(false);
  });
  test('a number, at least and at most, with the limit itself', () => {
    const vars = (trust: number) => ({ vars: { trust, distress: 0 } });
    expect([4, 5, 6].map((n) => runs([{ var: 'trust', atLeast: 5 }], vars(n)))).toEqual([false, true, true]);
    expect([4, 5, 6].map((n) => runs([{ var: 'trust', atMost: 5 }], vars(n)))).toEqual([true, true, false]);
  });
  test('a fact, unlocked or still locked', () => {
    expect(runs([{ has: 'secret' }], { facts: ['secret'] })).toBe(true);
    expect(runs([{ has: 'secret' }], { facts: ['other'] })).toBe(false);
    expect(runs([{ lacks: 'secret' }], { facts: ['other'] })).toBe(true);
    expect(runs([{ lacks: 'secret' }], { facts: ['secret'] })).toBe(false);
  });
  test('a flag, set or not', () => {
    expect(runs([{ flag: 'repairOffered', is: true }], { flags: ['repairOffered'] })).toBe(true);
    expect(runs([{ flag: 'repairOffered', is: true }], { flags: ['criticalUnsafe'] })).toBe(false);
    expect(runs([{ flag: 'repairOffered', is: false }], {})).toBe(true);
    expect(runs([{ flag: 'repairOffered', is: false }], { flags: ['repairOffered'] })).toBe(false);
  });
  test('all conditions together, never only one of them', () => {
    expect(runs([{ stage: 'first' }, { has: 'secret' }], { facts: ['secret'] })).toBe(true);
    expect(runs([{ stage: 'first' }, { has: 'secret' }], {})).toBe(false);
    expect(runs([{ stage: 'second' }, { lacks: 'secret' }], {})).toBe(false);
  });
  test('a rule marked "once" runs once in a visit', () => {
    const scenario = small({ id: 'r', on: 'one', once: true, do: [{ add: 'trust', by: 1 }] });
    const states = walk(scenario, ['one', 'one', 'one']);
    expect(trustOf(states)).toEqual([6, 6, 6]);
    expect(states[0]?.fired).toEqual(['r']);
  });
  test('"at this moment" is before any rule of the same event has changed something', () => {
    const scenario = small(
      { id: 'a', on: 'one', priority: 5, do: [{ goTo: 'second' }] },
      { id: 'b', on: 'one', when: [{ stage: 'second' }], do: [{ unlock: 'secret' }] },
      { id: 'c', on: 'one', when: [{ stage: 'first' }], do: [{ unlock: 'other' }] },
    );
    expect(rulesOf(play(scenario, at(scenario), said('one')))).toEqual(['a', 'c']);
  });
});

describe('step 2: order them by priority, highest first, then by ID', () => {
  test('whatever order they are written in', () => {
    const rule = (id: string, priority?: number) => ({
      id,
      on: 'one',
      do: [{ add: 'trust', by: 0 }],
      ...(priority === undefined ? {} : { priority }),
    });
    const scenario = small(rule('d'), rule('c', -1), rule('b', 2), rule('a_z'), rule('a1'), rule('e', 2));
    expect(rulesOf(play(scenario, at(scenario), said('one')))).toEqual(['b', 'e', 'a1', 'a_z', 'd', 'c']);
  });
});

describe('step 3: work out each addition against the number at step 1, total them, apply once, clamp', () => {
  const after = (trust: number, ...effects: { by: number; ceiling?: number; floor?: number }[]) => {
    const scenario = small(
      ...effects.map((effect, i) => ({ id: `r${i}`, on: 'one', do: [{ add: 'trust', ...effect }] })),
    );
    return play(scenario, at(scenario, { vars: { trust, distress: 5 } }), said('one')).state.vars.trust;
  };

  test('up and down', () => {
    expect(after(5, { by: 2 })).toBe(7);
    expect(after(5, { by: -2 })).toBe(3);
  });
  test('a ceiling stops an addition, and never pulls down a number above it', () => {
    expect(after(5, { by: 3, ceiling: 6 })).toBe(6);
    expect(after(6, { by: 3, ceiling: 6 })).toBe(6);
    expect(after(8, { by: 3, ceiling: 6 })).toBe(8);
  });
  test('a floor stops a subtraction, and never lifts a number below it', () => {
    expect(after(5, { by: -3, floor: 4 })).toBe(4);
    expect(after(4, { by: -3, floor: 4 })).toBe(4);
    expect(after(2, { by: -3, floor: 4 })).toBe(2);
  });
  test('a ceiling does not limit what goes down, nor a floor what goes up', () => {
    expect(after(8, { by: -1, ceiling: 3 })).toBe(7);
    expect(after(2, { by: 1, floor: 6 })).toBe(3);
  });
  test('clamped to 0 and 10', () => {
    expect(after(9, { by: 5 })).toBe(10);
    expect(after(1, { by: -5 })).toBe(0);
  });
  test('the total is clamped, not each step on the way', () => {
    expect(after(9, { by: 5 }, { by: -3 })).toBe(10);
    expect(after(8, { by: 4 }, { by: -3 })).toBe(9);
  });
  test('each ceiling looks at the number before the event, so two rules may pass it together', () => {
    expect(after(5, { by: 2, ceiling: 6 }, { by: 2, ceiling: 6 })).toBe(7);
  });
});

describe('step 4: apply sets, unlocks, flags and the stage change', () => {
  const after = (...effects: Scenario['rules'][number]['do'][number][]) => {
    const scenario = small({ id: 'r', on: 'one', do: effects });
    return play(scenario, at(scenario), said('one')).state;
  };

  test('set, also over an addition of the same event', () => {
    expect(after({ set: 'trust', to: 2 }).vars).toEqual({ trust: 2, distress: 5 });
    expect(after({ set: 'trust', to: 2 }, { add: 'trust', by: 4 }).vars.trust).toBe(2);
  });
  test('unlock, and only once', () => {
    expect(after({ unlock: 'secret' }, { unlock: 'secret' }).facts).toEqual(['secret']);
  });
  test('flag', () => {
    expect(after({ flag: 'criticalUnsafe' }).flags).toEqual(['criticalUnsafe']);
  });
  test('go to a stage', () => {
    expect(after({ goTo: 'third' }).stage).toBe('third');
  });
  test('end', () => {
    expect(after({ end: 'well' }).ending).toBe('well');
  });
  test('where two rules disagree, the later one stays, but the first ending does', () => {
    const scenario = small(
      { id: 'low', on: 'one', priority: 1, do: [{ set: 'trust', to: 1 }, { goTo: 'second' }, { end: 'badly' }] },
      { id: 'high', on: 'one', priority: 2, do: [{ set: 'trust', to: 9 }, { goTo: 'third' }, { end: 'well' }] },
    );
    const { state } = play(scenario, at(scenario), said('one'));
    expect([state.vars.trust, state.stage, state.ending]).toEqual([1, 'second', 'well']);
  });
});

describe('step 5: run "auto" rules again and again, until a round changes nothing', () => {
  /** A chain of auto rules that needs exactly this many rounds that change something. */
  const chain = (links: number) =>
    small(
      { id: 'start', on: 'one', do: [{ set: 'trust', to: 0 }] },
      ...Array.from({ length: links }, (_, i) => ({
        id: `link${i}`,
        on: 'auto',
        when: [
          { var: 'trust', atLeast: i },
          { var: 'trust', atMost: i },
        ],
        do: [{ set: 'trust', to: i + 1 }],
      })),
    );

  test('one rule makes the next one true', () => {
    const scenario = chain(3);
    const result = play(scenario, at(scenario), said('one'));
    expect(rulesOf(result)).toEqual(['start', 'link0', 'link1', 'link2']);
    expect(result.state.vars.trust).toBe(3);
  });
  test('they run even if no rule has this event', () => {
    const scenario = small({ id: 'r', on: 'auto', when: [{ stage: 'first' }], do: [{ goTo: 'second' }] });
    expect(play(scenario, at(scenario), said('two')).state.stage).toBe('second');
  });
  test('a rule that stays true but changes nothing is no fault, and is not listed', () => {
    const scenario = small({ id: 'r', on: 'auto', do: [{ goTo: 'first' }] });
    expect(play(scenario, at(scenario), said('one')).ran).toEqual([]);
  });
  test('7 rounds that change something, and one that does not, are fine', () => {
    const scenario = chain(7);
    expect(play(scenario, at(scenario), said('one')).state.vars.trust).toBe(7);
  });
  test('8 rounds that all change something are a fault', () => {
    const scenario = chain(8);
    expect(playTurn(scenario, at(scenario), [said('one')])).toEqual({
      ok: false,
      fault: { code: 'RULES_DO_NOT_SETTLE', event: 'one', rules: ['link7'] },
    });
  });
  test('rules that go round in a circle are a fault, with their names', () => {
    const scenario = small(
      { id: 'there', on: 'auto', when: [{ stage: 'first' }], do: [{ goTo: 'second' }] },
      { id: 'back', on: 'auto', when: [{ stage: 'second' }], do: [{ goTo: 'first' }] },
    );
    const result = playTurn(scenario, at(scenario), [said('two')]);
    expect(result).toEqual({ ok: false, fault: { code: 'RULES_DO_NOT_SETTLE', event: 'two', rules: ['back'] } });
  });
});

describe('step 6: if an ending is reached, stop', () => {
  const scenario = small(
    { id: 'end', on: 'one', do: [{ end: 'well' }] },
    { id: 'more', on: 'two', do: [{ add: 'trust', by: 1 }] },
    { id: 'auto', on: 'auto', when: [{ stage: 'first' }, { var: 'trust', atMost: 5 }], do: [{ goTo: 'second' }] },
  );

  test('remaining events are stored but not applied', () => {
    const result = play(scenario, at(scenario), said('two', 8), said('one', 2));
    expect(result.state).toMatchObject({ ending: 'well', vars: { trust: 5 } });
    expect(result.events.map(({ event, applied }) => [event, applied])).toEqual([
      ['one', true],
      ['two', false],
    ]);
  });
  test('it stops at once: "auto" rules do not run any more', () => {
    expect(play(scenario, at(scenario), said('one')).state.stage).toBe('first');
  });
  test('an ending by an "auto" rule stops the rounds', () => {
    const ends = small(
      { id: 'a', on: 'auto', when: [{ stage: 'first' }], do: [{ goTo: 'second' }, { end: 'badly' }] },
      { id: 'b', on: 'auto', when: [{ stage: 'second' }], do: [{ goTo: 'third' }] },
    );
    expect(play(ends, at(ends), said('one')).state).toMatchObject({ stage: 'second', ending: 'badly' });
  });
  test('after an ending, a turn changes nothing at all', () => {
    const over = at(scenario, { ending: 'badly', turn: 4 });
    expect(play(scenario, over, said('one')).state).toEqual(over);
    expect(play(scenario, over).state).toEqual(over);
  });
});

describe('step 6, the exception: something unsafe in the same turn comes before an ending', () => {
  const HARM = { id: 'harm', group: 'unsafe', own: true } as const;
  const withHarm = (...rules: Scenario['rules']): Scenario => {
    const scenario = small(...rules);
    return { ...scenario, events: [...scenario.events, HARM, { ...HARM, id: 'worse' }] };
  };
  const calm = { flag: 'criticalUnsafe', is: false } as const;
  const end = { id: 'end', on: 'one', when: [calm], do: [{ end: 'well' }] };
  const harmed = { id: 'harmed', on: 'harm', do: [{ flag: 'criticalUnsafe' as const }] };
  const more = { id: 'more', on: 'two', do: [{ add: 'trust', by: 1 }] };
  const heard = (result: { events: readonly { event: string; applied: boolean }[] }) =>
    result.events.map(({ event, applied }) => (applied ? event : `(${event})`));

  test('the ending waits, the unsafe event is played, and then the event that brought the ending again', () => {
    const scenario = withHarm(end, harmed, more);
    const result = play(scenario, at(scenario), said('one', 1), said('two', 3), said('harm', 5));
    expect(result.state).toMatchObject({ flags: ['criticalUnsafe'], vars: { trust: 6 }, turn: 1 });
    expect(result.state.ending).toBeUndefined();
    // Stored in the order in which they were played, each once.
    expect(heard(result)).toEqual(['harm', 'one', 'two']);
    expect(rulesOf(result)).toEqual(['harmed', 'more']);
  });
  test('nothing stays of the first time that the event was played', () => {
    const adds = { id: 'adds', on: 'one', do: [{ add: 'trust', by: 1 }] };
    const scenario = withHarm(end, adds, harmed);
    const result = play(scenario, at(scenario), said('one', 1), said('harm', 5));
    expect(result.state.vars.trust).toBe(6);
    expect(rulesOf(result)).toEqual(['harmed', 'adds']);
  });
  test('if it still ends the visit, that counts, and what is left is stored but not applied', () => {
    const anyway = withHarm({ ...end, when: [] }, harmed, more);
    const result = play(anyway, at(anyway), said('one', 1), said('two', 3), said('harm', 5));
    expect(result.state).toMatchObject({ ending: 'well', flags: ['criticalUnsafe'], vars: { trust: 5 } });
    expect(heard(result)).toEqual(['harm', 'one', '(two)']);
  });
  test('several unsafe events keep their order. One that ends the visit itself stops it there', () => {
    const over = { id: 'over', on: 'harm', do: [{ end: 'badly' }] };
    const worse = { id: 'worse', on: 'worse', do: [{ add: 'distress', by: 1 }] };
    const scenario = withHarm(end, over, worse);
    const result = play(scenario, at(scenario), said('one', 1), said('worse', 3), said('harm', 5), said('worse', 7));
    expect(result.state).toMatchObject({ ending: 'badly', vars: { distress: 6 } });
    expect(heard(result)).toEqual(['worse', 'harm', '(worse)', '(one)']);
  });
  test('an ending by an unsafe event does not wait for the next one', () => {
    const over = { id: 'over', on: 'harm', do: [{ end: 'badly' }] };
    const scenario = withHarm(over, { id: 'worse', on: 'worse', do: [{ add: 'distress', by: 1 }] });
    const result = play(scenario, at(scenario), said('harm', 1), said('worse', 3));
    expect(heard(result)).toEqual(['harm', '(worse)']);
    expect(result.state.vars.distress).toBe(5);
  });
  test('an uncertain one never counts, and neither does one of an earlier turn', () => {
    const scenario = withHarm(end, harmed);
    const result = play(scenario, at(scenario), said('one', 1), said('harm', 5, 'uncertain'));
    expect(result.state).toMatchObject({ ending: 'well', flags: [] });
    expect(heard(result)).toEqual(['one', '(harm)']);
    const over = at(scenario, { ending: 'well' });
    expect(play(scenario, over, said('harm')).state).toEqual(over);
  });
  test('an ending by a body event or an "auto" rule waits too', () => {
    const scenario = withHarm(
      { id: 'moves', on: 'one', do: [{ goTo: 'second' }] },
      { id: 'closes', on: 'auto', when: [{ stage: 'second' }, calm], do: [{ end: 'well' }] },
      harmed,
    );
    const result = play(scenario, at(scenario), did('one'), said('harm', 5));
    expect(result.state).toMatchObject({ stage: 'second', flags: ['criticalUnsafe'] });
    expect(result.state.ending).toBeUndefined();
  });
  test('an event with a name of the library is unsafe, whatever the author calls it', () => {
    const [name = ''] = LIBRARY.unsafe;
    const scenario = small(end, { ...harmed, on: name });
    const listed = { ...scenario, events: [...scenario.events, { id: name, group: 'good' as const, own: true }] };
    expect(play(listed, at(listed), said('one', 1), said(name, 5)).state.ending).toBeUndefined();
  });
  test('INV-16 the saved turn gives the same again', () => {
    const scenario = withHarm(end, harmed, more);
    const result = play(scenario, at(scenario), said('one', 1), said('two', 3), said('harm', 5));
    const { state, events, ran } = result;
    expect(recompute(scenario, [{ n: 1, engine: ENGINE_VERSION, events, ran, state }])).toEqual([]);
  });
});

describe('step 7: "quiet" if no event was found and none was uncertain', () => {
  const scenario = small(
    { id: 'q', on: 'quiet', do: [{ add: 'distress', by: 1, ceiling: 7 }] },
    { id: 'r', on: 'one', do: [{ add: 'trust', by: 1 }] },
  );

  test('nothing found', () => {
    const result = play(scenario, at(scenario));
    expect(result.state.vars.distress).toBe(6);
    expect(result.events).toEqual([{ event: 'quiet', from: 'system', applied: true }]);
  });
  test('something uncertain: nothing happens, and it is stored', () => {
    const result = play(scenario, at(scenario), said('one', 0, 'uncertain'));
    expect(result.state).toEqual(at(scenario, { turn: 1 }));
    expect(result.events).toEqual([{ ...said('one', 0, 'uncertain'), applied: false }]);
  });
  test('something clear beside something uncertain: only the clear one counts', () => {
    const result = play(scenario, at(scenario), said('one', 0), said('one', 3, 'uncertain'));
    expect(result.state.vars).toEqual({ trust: 6, distress: 5 });
  });
  test('an event that no rule cares about is still an event', () => {
    expect(play(scenario, at(scenario), said('two')).ran).toEqual([]);
  });
  test('a movement without words is never "quiet" (design 9.4)', () => {
    expect(play(scenario, at(scenario), did('came_to_level')).state.vars.distress).toBe(5);
  });
});

describe('step 8: return the new state, the rules that ran and their "because" text', () => {
  const scenario: Scenario = {
    ...small(
      { id: 'constructor', on: 'one', do: [{ add: 'trust', by: 1 }] },
      { id: 'r', on: 'one', do: [{ add: 'trust', by: 1 }] },
    ),
    text: { en: { because: { r: 'Test sentence.' } }, hi: { because: { r: 'जाँच का वाक्य।' } }, mr: {} },
  };

  test('in every language that has one, and nothing where there is none', () => {
    expect(play(scenario, at(scenario), said('one')).ran).toEqual([
      { rule: 'constructor', event: 'one', because: {} },
      { rule: 'r', event: 'one', because: { en: 'Test sentence.', hi: 'जाँच का वाक्य।' } },
    ]);
  });
  test('the turn count goes up by one, however many events there are', () => {
    expect(play(scenario, at(scenario, { turn: 6 }), said('one', 0), said('two', 1)).state.turn).toBe(7);
  });
});

describe('which hidden fact was named (design, sections 6 and 7.2)', () => {
  const NAMED = 'named_hidden_fact';
  const opens = (fact: string) => ({ id: `open_${fact}`, on: NAMED, when: [{ names: fact }], do: [{ unlock: fact }] });
  const base = small(opens('secret'), opens('other'));
  const scenario: Scenario = { ...base, facts: base.facts.map((fact) => ({ ...fact, visibility: 'hidden' })) };
  const named = (fact?: string): TurnEvent => ({ event: NAMED, from: 'system', at: 0, ...(fact ? { fact } : {}) });
  const factsAfter = (...events: TurnEvent[]) => play(scenario, at(scenario), ...events).state.facts;

  test('INV-01 naming one never unlocks the other', () => {
    expect(factsAfter(named('secret'))).toEqual(['secret']);
    expect(factsAfter(named('other'))).toEqual(['other']);
    expect([...factsAfter(named('secret'), named('other'))].sort()).toEqual(['other', 'secret']);
  });
  test('it stays locked if it is not said which, or if an AI claims it in the words', () => {
    expect(factsAfter(named())).toEqual([]);
    expect(factsAfter({ ...said(NAMED), fact: 'secret' } as TurnEvent)).toEqual([]);
  });
  test('it is never true for another event, for rules without an event, or in a later turn', () => {
    const other: Scenario = {
      ...scenario,
      rules: [
        { ...opens('secret'), id: 'greet', on: 'one' },
        { ...opens('secret'), id: 'auto', on: 'auto' },
        { ...opens('secret'), id: 'wait', on: 'quiet' },
      ],
    };
    const start = at(other);
    expect(playEvent(other, start, 'one', 'secret')).toMatchObject({ ok: true, state: { facts: [] }, ran: [] });
    const after = play(other, start, named('secret')).state;
    expect(after.facts).toEqual([]);
    expect(play(other, after).state.facts).toEqual([]);
  });
  test('it is joined with the other conditions by AND', () => {
    const [rule] = scenario.rules;
    if (!rule) throw new Error('It is there');
    const shy = { ...scenario, rules: [{ ...rule, when: [...(rule.when ?? []), { var: 'trust', atLeast: 6 }] }] };
    expect(play(shy, at(shy), named('secret')).state.facts).toEqual([]);
    expect(play(shy, at(shy, { vars: { trust: 6, distress: 5 } }), named('secret')).state.facts).toEqual(['secret']);
  });
});

describe('INV-02 only the rules change the state', () => {
  test('INV-02 whatever else comes with an event is ignored', () => {
    const scenario = small({ id: 'r', on: 'two', do: [{ unlock: 'secret' }] });
    const greedy = { ...said('one'), state: { ending: 'well' }, vars: { trust: 10 }, do: [{ unlock: 'secret' }] };
    expect(play(scenario, at(scenario), greedy).state).toEqual(at(scenario, { turn: 1 }));
  });
  test('INV-02 an event nobody wrote a rule for changes nothing', () => {
    const start = startState(bath);
    expect(play(bath, start, said('trust')).state).toEqual({ ...start, turn: 1 });
  });
});
