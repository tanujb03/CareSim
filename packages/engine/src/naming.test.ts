import { expect, test } from 'vitest';
import { findNamed, namingTerms } from './naming.ts';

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

const content = {
  facts: [
    {
      id: 'gave_one',
      visibility: 'hidden' as const,
      guardTerms: {
        en: ['gave her the tablet', 'gave one'],
        hi: ['गोली दी'],
        'hi-Latn': ['goli di'],
        mr: ['गोळी दिली'],
      },
    },
    { id: 'dark', visibility: 'hidden' as const, guardTerms: { en: ['afraid'] } },
    { id: 'known', visibility: 'known' as const, guardTerms: { en: ['tablet'] } },
  ],
};

test('the hidden facts that are named, where it begins, and only in the trainee’s own language', () => {
  expect(findNamed(content, 'Is she afraid? You gave her the tablet!', 'en')).toEqual([
    { fact: 'gave_one', at: 4 },
    { fact: 'dark', at: 2 },
  ]);
  expect(findNamed(content, 'गोली दी?', 'en')).toEqual([]);
  for (const said of ['आपने गोली दी?', 'aapne goli di'])
    expect(findNamed(content, said, 'hi').map(({ fact }) => fact)).toEqual(['gave_one']);
  expect(findNamed(content, 'aapne goli di', 'mr')).toEqual([]);
});

test('what the trainee only imagines doing names nothing, but a guess beside it does', () => {
  const said = 'If I gave her the tablet, it could harm her.';
  expect(findNamed(content, said, 'en', ['If I gave her the tablet'])).toEqual([]);
  // A piece that ends too early covers nothing, and one that was never said is no proof (INV-03).
  for (const piece of ['If I gave her', 'If I ever gave her the tablet', '', '…'])
    expect(findNamed(content, said, 'en', [piece])).toHaveLength(1);
  const both = 'If I gave her the tablet… wait, you gave her the tablet already?';
  expect(findNamed(content, both, 'en', ['If I gave her the tablet'])).toEqual([{ fact: 'gave_one', at: 8 }]);
});

test('INV-02 a claim that something was imagined can only take a naming away, never make one', () => {
  const lines = ['Good morning.', 'You gave one.', 'Is she afraid of it?', 'If I gave one, and you are afraid'];
  const pieces = [
    'gave one',
    'afraid',
    'gave her the tablet',
    'dark',
    'If I gave one',
    'Good',
    'you are afraid',
    'known',
  ];
  for (const said of lines) {
    const without = findNamed(content, said, 'en').map(({ fact }) => fact);
    for (const one of pieces)
      for (const other of pieces)
        for (const { fact } of findNamed(content, said, 'en', [one, other])) expect(without).toContain(fact);
  }
});
