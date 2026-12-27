import { expect, test } from 'vitest';
import { namingTerms } from './naming.ts';

test('what names a fact: its own list in that language, and without one the words that give it away', () => {
  const fact = { guardTerms: { en: ['fall'], hi: ['गिर'] }, namedBy: { en: ['of falling'] } };
  expect(namingTerms(fact, 'en')).toEqual(['of falling']);
  expect(namingTerms(fact, 'hi')).toEqual(['गिर']);
  expect(namingTerms(fact, 'mr')).toEqual([]);
  expect(namingTerms({ guardTerms: fact.guardTerms }, 'en')).toEqual(['fall']);
  // An author may say that nothing names it in a language. Names of our own objects are no languages.
  expect(namingTerms({ guardTerms: fact.guardTerms, namedBy: { en: [] } }, 'en')).toEqual([]);
  expect(namingTerms(fact, 'constructor')).toEqual([]);
});
