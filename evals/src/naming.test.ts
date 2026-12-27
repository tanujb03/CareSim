import { readFileSync } from 'node:fs';
import type { ScenarioContent } from '@caresim/contracts';
import { findWords, namingTerms, wordsOf } from '@caresim/engine';
import { expect, test } from 'vitest';
import { NAMING, type Sentences } from './sets/naming.ts';
import { UNSEEN } from './sets/naming-unseen.ts';

const scenario = (name: string): ScenarioContent =>
  JSON.parse(readFileSync(new URL(`../../content/scenarios/${name}.json`, import.meta.url), 'utf8')).content;
/** Only the trainee's own language counts. Hindi is typed in two ways. */
const listsFor = (writing: string) => (writing.startsWith('hi') ? ['hi', 'hi-Latn'] : [writing]);

function mistakesIn(content: ScenarioContent, writing: string, { everyday, names }: Sentences) {
  const hidden = content.facts.filter(({ visibility }) => visibility === 'hidden');
  const named = (said: string) => {
    const words = wordsOf(said);
    const isIn = (term: string) => findWords(words, wordsOf(term)) !== undefined;
    return hidden.filter((one) => listsFor(writing).some((l) => namingTerms(one, l).some(isIn))).map(({ id }) => id);
  };
  return {
    opened: everyday.filter((said) => named(said).length > 0),
    missed: names.filter(([fact, said]) => !named(said).includes(fact)),
    another: names.filter(([fact, said]) => named(said).some((one) => one !== fact)),
  };
}

// The mistakes as they are now, in numbers: everyday sentences that open a secret, and guesses that go unnoticed. A
// guess that is missed is heard by the Listener as an open question. The numbers may fall, and may not rise unseen.
test.each([
  ['bath', { en: [0, 3], hi: [2, 0], 'hi-Latn': [1, 0], mr: [1, 5] }],
  ['tablet', { en: [1, 4], hi: [2, 3], 'hi-Latn': [2, 0], mr: [1, 2] }],
  ['floor', { en: [0, 4], hi: [1, 7], 'hi-Latn': [1, 2], mr: [1, 6] }],
])('%s: how often the words that name a secret are wrong', (name, known) => {
  const content = scenario(name);
  const found = Object.entries(NAMING[name] ?? {}).map(([writing, set]) => {
    const { opened, missed, another } = mistakesIn(content, writing, set);
    expect(another, writing).toEqual([]);
    return [writing, [opened.length, missed.length]];
  });
  expect(Object.fromEntries(found)).toEqual(known);
});

// Sentences on which no list was ever mended. If this fails after a change of a list, write down the new numbers, and do
// not mend the list on these sentences.
test('how often they are wrong on sentences that were not seen while mending', () => {
  const found = Object.entries(UNSEEN).map(([name, sets]) => [
    name,
    Object.fromEntries(
      Object.entries(sets).map(([writing, set]) => {
        const { opened, missed } = mistakesIn(scenario(name), writing, set);
        return [writing, [opened.length, missed.length]];
      }),
    ),
  ]);
  expect(Object.fromEntries(found)).toEqual({
    bath: { en: [0, 4], hi: [0, 0], mr: [0, 1] },
    tablet: { en: [0, 4], hi: [0, 3], mr: [0, 3] },
    floor: { en: [0, 5], hi: [0, 4], mr: [0, 7] },
  });
});

test('enough sentences of both kinds, and none twice', () => {
  const sets = Object.values(NAMING).flatMap((one) => Object.entries(one));
  for (const [writing, { everyday, names }] of sets) {
    const least = writing === 'hi-Latn' ? 10 : 20;
    expect(everyday.length).toBeGreaterThanOrEqual(least);
    expect(names.length).toBeGreaterThanOrEqual(least);
    const all = [...everyday, ...names.map(([, said]) => said)];
    expect(new Set(all).size).toBe(all.length);
  }
});
