import type { ScenarioContent } from '@caresim/contracts';
import { expect, test } from 'vitest';
import { meet, pick, put } from './merge.ts';

const base: ScenarioContent = {
  meta: { topics: ['bathing'], safetyCritical: false },
  criteria: [],
  characters: [{ id: 'joshi', age: 78, languages: ['hi', 'mr'] }],
  facts: [
    { id: 'fact_1', character: 'joshi', visibility: 'hidden', guardTerms: { en: ['fell'] } },
    { id: 'fact_2', character: 'joshi', visibility: 'known', guardTerms: {} },
  ],
  vars: [{ id: 'trust', start: 5 }],
  ...{ stages: [], events: [], rules: [], endings: [], rubric: [], perception: [], hints: [] },
  text: { en: { title: 'The bath', facts: { fact_1: { fact: 'He fell.' }, fact_2: { fact: 'He taught.' } } } },
};
const TELL = ['text', 'en', 'facts', 'fact_1', 'tell'];
const AGE = ['characters', 'joshi', 'age'];

test('one thing is changed, added and taken away, and the rest stays the same object', () => {
  const next = put(base, TELL, 'He looks away.');
  expect(pick(next, TELL)).toBe('He looks away.');
  expect(next.characters).toBe(base.characters);
  expect(put(next, TELL, undefined)).toEqual(base);
  expect(put(base, AGE, 80).characters).toEqual([{ id: 'joshi', age: 80, languages: ['hi', 'mr'] }]);
  expect(put(base, ['text', 'mr', 'title'], 'आंघोळ').text.mr).toEqual({ title: 'आंघोळ' });
  expect(put(base, ['facts', 'fact_2'], undefined).facts.map(({ id }) => id)).toEqual(['fact_1']);
});

test('two people change different things, in the same list too, and both stay', () => {
  const yours = put(put(base, TELL, 'He looks away.'), ['facts', 'fact_1', 'guardTerms', 'en'], ['fell', 'slipped']);
  const theirs = put(put(base, AGE, 80), ['facts', 'fact_3'], { id: 'fact_3', visibility: 'known', guardTerms: {} });
  const { content, clashes } = meet(base, yours, theirs);
  expect(clashes).toEqual([]);
  expect(content.characters[0]?.age).toBe(80);
  expect(content.facts.map(({ id }) => id)).toEqual(['fact_1', 'fact_2', 'fact_3']);
  expect(content.facts[0]?.guardTerms).toEqual({ en: ['fell', 'slipped'] });
  expect(pick(content, TELL)).toBe('He looks away.');
});

test('both changed the same thing: yours stays for now, and both are named', () => {
  const { content, clashes } = meet(base, put(base, AGE, 79), put(base, AGE, 80));
  expect(content.characters[0]?.age).toBe(79);
  expect(clashes).toEqual([{ path: AGE, theirs: 80, yours: 79 }]);
});

test('they took away what you changed: it is asked, and not lost', () => {
  const yours = put(base, ['facts', 'fact_1', 'guardTerms', 'en'], ['slipped']);
  const { content, clashes } = meet(base, yours, put(base, ['facts', 'fact_1'], undefined));
  expect(clashes).toEqual([{ path: ['facts', 'fact_1'], theirs: undefined, yours: yours.facts[0] }]);
  expect(content.facts).toHaveLength(2);
});

test('the same change by both is no clash', () => {
  const both = put(base, AGE, 80);
  expect(meet(base, both, put(base, AGE, 80))).toEqual({ content: both, clashes: [] });
});

test('the order in which a thing was written down is no change', () => {
  const rule = { id: 'opens_1', on: 'gave_time', when: [{ var: 'trust', atLeast: 6 }], do: [{ unlock: 'fact_1' }] };
  const turned = { do: [{ unlock: 'fact_1' }], when: [{ atLeast: 6, var: 'trust' }], on: 'gave_time', id: 'opens_1' };
  const [yours, theirs] = [rule, turned].map((one) => ({ ...base, rules: [one] }));
  expect(yours && theirs && meet(base, yours, theirs).clashes).toEqual([]);
});

test('nothing without a name comes into a list of named things', () => {
  expect(put(base, ['facts', 'fact_9', 'guardTerms'], { en: ['fell'] })).toEqual(base);
});
