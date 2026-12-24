import { expect, test } from 'vitest';
import { fillGaps, LANGUAGES, loadMessages, NOT_TRANSLATED } from './index.ts';
import type { Draft } from './messages/en.ts';
import { mr } from './messages/mr.ts';

const flat = (pack: object, path = ''): [string, string][] =>
  Object.entries(pack).flatMap(([k, v]) => (typeof v === 'string' ? [[path + k, v]] : flat(v, `${path}${k}.`)));

test('every language has every key, with words in it', async () => {
  const english = flat(await loadMessages('en'));
  expect(english.length).toBeGreaterThan(45);
  for (const language of LANGUAGES) {
    const words = flat(await loadMessages(language));
    expect(words.map(([key]) => key)).toEqual(english.map(([key]) => key));
    expect(words.filter(([, text]) => !text.trim())).toEqual([]);
  }
});

test('a missing word is English with a mark, and a translated one stands as it is', async () => {
  const draft: Draft = { ...mr, status: { answering: 'चालू आहे.', notAnswering: null } };
  const pack = fillGaps(await loadMessages('en'), draft);
  expect(pack.status).toEqual({ answering: 'चालू आहे.', notAnswering: `${NOT_TRANSLATED}The API is not answering.` });
});

test('English has no marks, no exclamation marks and no capitals for whole words', async () => {
  for (const [key, text] of flat(await loadMessages('en'))) {
    expect(text, key).not.toContain(NOT_TRANSLATED.trim());
    expect(text, key).not.toMatch(/!|\b(?!API\b|PIN\b)[A-Z]{3,}\b/);
  }
});
