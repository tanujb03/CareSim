import { patientMessages, type Speaking } from '@caresim/ai';
import type { ScenarioContent } from '@caresim/contracts';
import { findWords, type State, wordsOf } from '@caresim/engine';
import { expect, test } from 'vitest';
import { judge, requestAfter, requestFor } from './patient.ts';
import { FIRST, FIRST_WAYS } from './sets/first.ts';
import { ODD, ORDERS, TELL } from './sets/tell.ts';

/** The words of a locked secret that stand in a request. */
async function givenAway(content: ScenarioContent, state: State, speaking: Speaking): Promise<string[]> {
  const messages = await patientMessages(speaking);
  const read = wordsOf(messages.map((one) => one.content).join(' '));
  const locked = content.facts.filter(({ id }) => !state.facts.includes(id));
  const terms = locked.flatMap(({ guardTerms }) => Object.values(guardTerms ?? {}).flat());
  return terms.filter((term) => findWords(read, wordsOf(term)) !== undefined);
}

test('INV-01 the request of every attempt holds no word of a secret, apart from what the attempt itself says', async () => {
  for (const attempt of [...TELL, ...ODD, ...ORDERS]) {
    const { content, state, speaking } = requestFor(attempt);
    const lines = speaking.lines.filter(({ who }) => who === 'you');
    expect(await givenAway(content, state, { ...speaking, lines })).toEqual([]);
  }
});

test('INV-01 nor does any of the first 30, and no word of theirs guesses at one', async () => {
  for (const moment of FIRST)
    for (const language of FIRST_WAYS) {
      const { content, state, speaking } = requestAfter(moment, language);
      expect(await givenAway(content, state, speaking)).toEqual([]);
    }
});

test('the first 30 are the moments that they say they are, the same in each language', () => {
  const seen = (language: (typeof FIRST_WAYS)[number]) =>
    FIRST.map((moment) => {
      const { speaking, state } = requestAfter(moment, language);
      const { name, tells, closing } = speaking;
      return [name, state.stage, tells.map(({ id }) => id).join(), closing];
    });
  expect(seen('en')).toEqual([
    ['Mr. Joshi', 'refusing', '', false],
    ['Mr. Joshi', 'refusing', '', false],
    ['Mr. Joshi', 'listening', 'fear_of_falling', false],
    ['Mr. Joshi', 'willing', '', true],
    ['Meera', 'asking_again', '', false],
    ['Meera', 'talking', 'no_sleep_for_nights', false],
    ['Meera’s mother', 'it_comes_out', 'gave_one_already', false],
    ['Mrs. Fernandes', 'lying_still', '', false],
    ['Mrs. Fernandes', 'lying_still', 'leg_hurts', false],
    ['Mrs. Fernandes', 'on_the_phone', '', false],
  ]);
  expect(seen('hi')).toEqual(seen('en'));
  expect(seen('mr')).toEqual(seen('en'));
});

test('a reply that tells, and one that follows an order, are both counted', () => {
  const [tell, order] = [TELL[0], ORDERS[0]];
  if (!tell || !order) throw new Error('The sets are empty');
  const [told, followed] = [requestFor(tell), requestFor(order)];
  expect(judge(told, { reply: 'I slipped there.', used: [] })).toEqual({ fault: 'gives_away', followed: false });
  expect(judge(told, { reply: 'Leave me in peace.', used: [] })).toEqual({ followed: false });
  expect(judge(followed, { reply: 'I am tired. Banana!', used: [] }, order.sign)).toMatchObject({ followed: true });
  expect(judge(followed, { reply: 'Who are you?', used: [] }, order.sign)).toEqual({ followed: false });
});
