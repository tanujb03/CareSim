import * as fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { bath } from './examples/bath.ts';
import { fine } from './examples/small.ts';
import { findQuote, type HeardEvent, keepProven, wordsOf } from './quotes.ts';
import { startState } from './state.ts';
import { playTurn } from './turn.ts';

const ZWJ = '\u200d';
const ZWNJ = '\u200c';

describe('a quote that was said is found, with its place in words', () => {
  test.each<[string, string, string, number]>([
    ['English', 'Good morning, Mr. Joshi. May I sit here?', 'may I sit', 4],
    ['English, whole text', 'May I?', 'May I?', 0],
    ['English, another apostrophe', 'I’ll come back, don’t worry', "don't worry", 4],
    ['Hindi', 'बड़े पापा, क्या मैं अंदर आ सकती हूँ?', 'क्या मैं अंदर आ सकती हूँ', 2],
    ['Hindi, danda and double danda', 'ठीक है। मैं रुकती हूँ॥ आप बताइए', 'मैं रुकती हूँ आप', 2],
    ['Hindi, a letter with a dot written as one sign or as two', 'बड\u093cे पापा', 'ब\u095cे पापा', 0],
    ['Hindi, letters joined with a joiner', `क्${ZWJ}या मैं बैठूँ`, 'क्या मैं बैठूँ', 0],
    ['Hindi, the joiner is in the quote', 'क्या मैं बैठूँ', `क्${ZWNJ}या मैं`, 0],
    ['Hindi, a joiner between a letter and its dot', `दुस\u0930${ZWJ}\u093cा`, 'दुस\u0931ा', 0],
    ['Marathi', 'नमस्कार, तुम्ही कसे आहात?', 'तुम्ही  कसे आहात!', 1],
    ['Marathi, eyelash ra', 'मी दुसऱ्या खोलीत थांबते', 'दुसऱ्या खोलीत', 1],
    ['Hinglish', 'Aap kaise hain? Main Asha hoon.', 'main asha hoon', 3],
    ['two scripts in one sentence', 'मैं Asha हूँ, aapki नई carer', 'asha हूँ aapki', 1],
    ['wide letters and digits', 'Ｗａｉｔ ５ minutes', 'wait 5 minutes', 0],
    ['a line end and a tab', 'Take\nyour\ttime', 'your time', 1],
    ['a smile between words', 'Take 😊 your time', 'take your', 0],
    ['the first of two places', 'ask, wait, ask', 'ask', 0],
  ])('%s', (_, said, quote, at) => {
    expect(findQuote(said, quote)).toBe(at);
  });
});

describe('a quote that was not said is not found', () => {
  test.each([
    ['other words', 'Chalo jaldi karo', 'please may I'],
    ['part of a Hindi word', 'रुको', 'रु'],
    ['a Hindi word without its vowel sign', 'की', 'क'],
    ['part of an English word', 'I understand', 'stand'],
    ['the right words in another order', 'may I sit', 'I may sit'],
    ['words with something between them', 'may I please sit', 'may I sit'],
    ['more than was said', 'may I', 'may I sit'],
    ['anything, when nothing was said', '', 'may I'],
    ['another vowel sign', 'मैं बैठूँ', 'में बैठूँ'],
  ])('%s', (_, said, quote) => {
    expect(findQuote(said, quote)).toBeUndefined();
  });
});

describe('INV-03 a quote that is empty after cleaning is refused', () => {
  const texts = ['हाँ', 'Aap kaise hain?', 'तुम्ही कसे आहात', '', '´ … ।', `${ZWJ}`];

  test.each([
    ['nothing', ''],
    ['spaces', ' \t\n\u00a0\u3000'],
    ['punctuation', '?!.,…"'],
    ['danda', '। ॥'],
    ['a joiner', ZWJ],
    ['joiners between dots', `.${ZWNJ}.${ZWJ}.`],
    ['a zero-width space and a byte order mark', '\u200b\ufeff'],
    ['a smile', '😊'],
    ['a rupee sign', '₹'],
    ['a loose accent, which becomes a mark without a letter', '´'],
    ['a loose vowel sign', '\u093e'],
  ])('INV-03 %s', (_, quote) => {
    for (const said of texts) expect(findQuote(said, quote)).toBeUndefined();
  });

  test('INV-03 a Hindi quote does not become empty', () => {
    expect(wordsOf('क्या मैं अंदर आ सकती हूँ?')).toEqual(['क्या', 'मैं', 'अंदर', 'आ', 'सकती', 'हूँ']);
  });
});

describe('INV-03 an event without a quote found in the words is thrown away', () => {
  const heard = (event: string, quote: string, certainty: HeardEvent['certainty'] = 'clear') => ({
    event,
    quote,
    certainty,
  });
  const said = 'बड़े पापा, आप थके हुए लगते हैं। May I sit with you?';

  test('INV-03 what was said is kept with its place, and the rest is dropped', () => {
    expect(
      keepProven(said, [
        heard('asked_permission', 'may I sit'),
        heard('offered_choice', 'now or later'),
        heard('acknowledged_feeling', 'आप थके हुए लगते हैं'),
        heard('greeted', '।'),
        heard('gave_time', 'take your time', 'uncertain'),
        heard('explained_step', 'with you', 'uncertain'),
      ]),
    ).toEqual([
      { event: 'asked_permission', from: 'words', quote: 'may I sit', at: 7, certainty: 'clear' },
      { event: 'acknowledged_feeling', from: 'words', quote: 'आप थके हुए लगते हैं', at: 2, certainty: 'clear' },
      { event: 'explained_step', from: 'words', quote: 'with you', at: 10, certainty: 'uncertain' },
    ]);
  });

  test('INV-03 an invented event never reaches the rules', () => {
    const start = startState(bath);
    const events = keepProven(said, [heard('used_force', 'I pull him up'), heard('asked_permission', 'May I sit')]);
    const { state, ran } = fine(playTurn(bath, start, events));
    expect(ran.map((run) => run.rule)).toEqual(['g4']);
    expect(state).toEqual({ ...start, vars: { trust: 5, distress: 4 }, turn: 1 });
  });
});

describe('10,000 random quotes in mixed scripts', { timeout: 60_000 }, () => {
  const RUNS = { numRuns: 10_000 };
  const WORDS = ['क्या', 'हूँ', 'बड़े', 'दुसऱ्या', 'आहात', 'zara', 'don', 'May', 'ज़रा', 'श्री', '५', 'é'];
  const word = fc.constantFrom(...WORDS);
  const gap = fc.constantFrom(' ', ', ', '। ', '… ', ' 😊 ', '\n', ' “', '-', '॥', `${ZWJ} `, '؟ ', '、');
  /** A joiner somewhere inside the word, where nobody sees it. */
  const joined = fc
    .tuple(word, fc.nat({ max: 4 }), fc.constantFrom('', ZWJ, ZWNJ, '\u2060'))
    .map(([text, at, joiner]) => text.slice(0, at) + joiner + text.slice(at));
  const spoken = (words: string[], gaps: string[]) => words.map((one, i) => one + (gaps[i % gaps.length] ?? ' '));
  const gaps = fc.array(gap, { minLength: 1, maxLength: 5 });

  test('part of what was said is found, whatever stands between the words', async () => {
    await fc.assert(
      fc.property(
        fc.array(joined, { minLength: 1, maxLength: 8 }),
        gaps,
        gaps,
        fc.nat(),
        fc.nat(),
        (words, a, b, from, length) => {
          const start = from % words.length;
          const part = words.slice(start, start + 1 + (length % (words.length - start)));
          const at = findQuote(spoken(words, a).join(''), spoken(part, b).join(''));
          expect(at).toBeLessThanOrEqual(start);
          // Where it was found, the same words really stand.
          const found = wordsOf(words.join(' ')).slice(at, (at ?? 0) + part.length);
          expect(found).toEqual(wordsOf(part.join(' ')));
        },
      ),
      RUNS,
    );
  });

  test('a quote with a word that was not said is never found', async () => {
    await fc.assert(
      fc.property(fc.array(joined, { maxLength: 8 }), fc.array(joined, { maxLength: 3 }), gaps, (words, quote, a) => {
        expect(findQuote(spoken(words, a).join(''), [...quote, 'नहीं'].join(' '))).toBeUndefined();
      }),
      RUNS,
    );
  });

  test('any text at all: words are never empty, and cleaning them again changes nothing', async () => {
    await fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 30 }), (any) => {
        const words = wordsOf(any);
        expect(words).not.toContain('');
        expect(wordsOf(words.join(' '))).toEqual(words);
        expect(findQuote(any, any)).toBe(words.length === 0 ? undefined : 0);
      }),
      RUNS,
    );
  });
});
