import { expect, test } from 'vitest';
import { bath } from './examples/bath.ts';
import { at, said, small } from './examples/small.ts';
import { brokenRules, type ScenarioRule } from './scenario.ts';
import { playTurn } from './turn.ts';

const none = 'nowhere';
const doing = (effect: ScenarioRule['do'][number]): ScenarioRule => ({ id: 'r', on: 'one', do: [effect] });
const when = (condition: NonNullable<ScenarioRule['when']>[number]): ScenarioRule => ({
  id: 'r',
  on: 'one',
  when: [condition],
  do: [{ goTo: 'first' }],
});

test('the bath scenario has no broken rule', () => {
  expect(brokenRules(bath)).toEqual([]);
});

test.each<[string, ScenarioRule]>([
  ['no_such_stage', when({ stage: none })],
  ['no_such_number', when({ var: none, atLeast: 1 })],
  ['no_such_number', when({ var: none, atMost: 1 })],
  ['no_such_fact', when({ has: none })],
  ['no_such_fact', when({ lacks: none })],
  ['no_such_hidden_fact', when({ names: none })],
  ['no_such_stage', doing({ goTo: none })],
  ['no_such_number', doing({ add: none, by: 1 })],
  ['no_such_number', doing({ set: none, to: 1 })],
  ['no_such_fact', doing({ unlock: none })],
  ['no_such_ending', doing({ end: none })],
])('%s: %o', (problem, rule) => {
  const scenario = small(rule);
  expect(brokenRules(scenario)).toEqual([{ rule: 'r', problem, name: none }]);
  expect(() => playTurn(scenario, at(scenario), [said('two')])).toThrow(none);
});

test('a rule about naming needs a hidden fact: a known one cannot be found out', () => {
  const naming: ScenarioRule = { ...when({ names: 'secret' }), on: 'named_hidden_fact' };
  const known = small(naming);
  expect(brokenRules(known)).toEqual([{ rule: 'r', problem: 'no_such_hidden_fact', name: 'secret' }]);
  const hidden = { ...known, facts: known.facts.map((fact) => ({ ...fact, visibility: 'hidden' as const })) };
  expect(brokenRules(hidden)).toEqual([]);
});

test('two rules with one ID', () => {
  expect(brokenRules(small(doing({ goTo: 'first' }), doing({ goTo: 'second' })))).toEqual([
    { rule: 'r', problem: 'same_id', name: 'r' },
  ]);
});
