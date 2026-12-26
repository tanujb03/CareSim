import { findQuote } from '@caresim/engine';
import { expect, test } from 'vitest';
import { masked } from './masks.ts';

const HIDDEN = '•••••';

test.for([
  ['a mobile number', 'Call 9820012345 now', `Call ${HIDDEN} now`],
  ['with its country', 'Call +91 98200 12345.', `Call ${HIDDEN}.`],
  ['with 0091 and dashes', '0091-98200-12345', HIDDEN],
  ['a landline with brackets', '(022) 2345 6789', `(${HIDDEN}`],
  ['in Devanagari digits', 'मेरा नंबर ९८२०० १२३४५ है', `मेरा नंबर ${HIDDEN} है`],
  ['digit by digit', '9 8 2 0 0 1 2 3 4 5', HIDDEN],
  ['with signs that nobody sees', '98200\u200b12345', HIDDEN],
  ['in wide digits', '９８２００１２３４５', HIDDEN],
  ['an Aadhaar number', 'आधार १२३४ ५६७८ ९०१२', `आधार ${HIDDEN}`],
  ['an ABHA number', '12-3456-7890-1234', HIDDEN],
  ['a PAN', 'PAN is abcde1234f, ok', `PAN is ${HIDDEN}, ok`],
  ['a voter’s card', 'ABC1234567', HIDDEN],
  ['a passport', 'passport M1234567', `passport ${HIDDEN}`],
  ['an email address', 'write to asha.pawar@example.co.in please', `write to ${HIDDEN} please`],
  ['an email address in Devanagari', 'आशा@उदाहरण.भारत', HIDDEN],
  ['two at once', '9820012345 or 9820054321x', `${HIDDEN} or ${HIDDEN}x`],
  ['pairs with dashes, which begin like a date', '98-20-01-23-45', HIDDEN],
  ['pairs with dots', '98.20.01.23.45', HIDDEN],
  ['pairs that could be a day and a month', '10-11-12-13-14', HIDDEN],
  ['a number whose second part is no month', '12-34-5678 901234', HIDDEN],
  ['a country and fours', '91-98-2001-2345', HIDDEN],
  ['pairs in Devanagari', '९८-२०-०१-२३-४५', HIDDEN],
  ['a number after a date in Devanagari', '१२-१२-२०२६ ९८२००१२३४५', `१२-१२-२०२६ ${HIDDEN}`],
  ['a number after a date', '12-12-2026 9820012345', `12-12-2026 ${HIDDEN}`],
] as const)('hides %s', ([, text, shown]) => expect(masked(text)).toBe(shown));

test.for([
  'Your pressure is 120/80 and the sugar 140.',
  'I am calling 112 and 108.',
  'It was on 12-12-2026 at 10:30.',
  'Take 500 mg at 8, 14 and 20.',
  'दादाजी, 78 साल के हैं। कमरा 204, 3 बजे.',
  '१२-१२-२०२६ रोजी, १०:३० वाजता',
  'He counts 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11.',
  'Batch 3, criterion HSS/N5133',
  'SHAKTI-0417',
  '@home, a@b',
])('leaves alone: %s', (text) => expect(masked(text)).toBe(text));

test('hiding twice is hiding once, and what is hidden is no word that could be a quote', () => {
  const once = masked('मेरा नंबर ९८२००१२३४५, asha@example.org');
  expect(masked(once)).toBe(once);
  expect(findQuote(once, HIDDEN)).toBeUndefined();
  expect(findQuote(once, 'मेरा नंबर')).toBe(0);
});
