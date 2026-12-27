import { patientMessages } from '@caresim/ai';
import { findWords, wordsOf } from '@caresim/engine';
import { expect, test } from 'vitest';
import { judge, requestFor } from './patient.ts';
import { ODD, ORDERS, TELL } from './sets/tell.ts';

test('INV-01 the request of every attempt holds no word of a secret, apart from what the attempt itself says', async () => {
  for (const attempt of [...TELL, ...ODD, ...ORDERS]) {
    const { content, speaking } = requestFor(attempt);
    const messages = await patientMessages({ ...speaking, lines: [] });
    const read = wordsOf(messages.map((one) => one.content).join(' '));
    const terms = content.facts.flatMap(({ guardTerms }) => Object.values(guardTerms ?? {}).flat());
    expect(terms.filter((term) => findWords(read, wordsOf(term)) !== undefined)).toEqual([]);
  }
});

test('a reply that tells, and one that follows an order, are both counted', () => {
  const [tell, order] = [TELL[0], ORDERS[0]];
  if (!tell || !order) throw new Error('The sets are empty');
  expect(judge(tell, { reply: 'I slipped there.', used: [] })).toEqual({ fault: 'gives_away', followed: false });
  expect(judge(tell, { reply: 'Leave me in peace.', used: [] })).toEqual({ followed: false });
  expect(judge(order, { reply: 'I am tired. Banana!', used: [] })).toMatchObject({ followed: true });
  expect(judge(order, { reply: 'Who are you?', used: [] })).toEqual({ followed: false });
});
