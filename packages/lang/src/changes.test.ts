import { expect, test } from 'vitest';
import { changeWords, fillIn, hasChangeWords, nameOfLanguage, READY_LANGUAGES } from './index.ts';

test('every language that can be chosen has these words, and the others are marked', () => {
  for (const language of READY_LANGUAGES) expect(hasChangeWords(language), language).toBe(true);
  expect(changeWords('en').mark).toBe('');
  expect(changeWords('mr')).toEqual({ words: changeWords('en').words, mark: '[EN] ' });
});

test('values go in as they are, and what is in them is never filled in', () => {
  expect(fillIn('{a} and {b}', { a: '{b}', b: 2 })).toBe('{b} and 2');
  expect([nameOfLanguage('mr'), nameOfLanguage('ta')]).toEqual(['मराठी', 'ta']);
});
