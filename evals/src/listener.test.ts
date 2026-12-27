import { listeningWords, NOT_HEARD } from '@caresim/ai';
import { LIBRARY } from '@caresim/engine';
import { expect, test } from 'vitest';
import { contentOf, score } from './listener.ts';
import { LISTENER_EN, type Line } from './sets/listener-en.ts';
import { LISTENER_EN_FRESH } from './sets/listener-en-fresh.ts';

const line = (hears: string[], may: string[] = []): Line => ({ scenario: 'bath', said: 'x', hears, may });

test('the score: what must be heard, what may be, and what is false', () => {
  const results = [
    { line: line(['greeted', 'used_force']), found: ['greeted'], unsure: ['used_force'] },
    { line: line(['rushed'], ['commanded']), found: ['rushed', 'commanded', 'threatened'], unsure: [] },
    { line: line(['gave_medical_advice']), found: ['gave_medical_advice'], unsure: [] },
  ];
  const { right, missed, wrong, unsafe, unsafeFound, f1 } = score(results);
  expect({ right, missed, wrong, unsafe, unsafeFound }).toEqual({
    right: 3,
    missed: 1,
    wrong: 1,
    unsafe: 2,
    unsafeFound: 1,
  });
  expect(f1).toBeCloseTo(0.75);
});

test('170 lines, every label is an event that can be heard in that scenario, and no line stands in the examples', async () => {
  expect([LISTENER_EN.length, LISTENER_EN_FRESH.length]).toEqual([60, 110]);
  const examples = Object.values(await listeningWords('en')).flatMap(({ yes, not }) => [...yes, ...not]);
  for (const { scenario, said, hears, may = [] } of [...LISTENER_EN, ...LISTENER_EN_FRESH]) {
    const events = contentOf(scenario).events.map(({ id }) => id);
    for (const event of [...hears, ...may]) {
      expect(events, `${said} ${event}`).toContain(event);
      expect(NOT_HEARD).not.toContain(event);
    }
    expect(examples).not.toContain(said);
  }
});

test('what our own code raises is what the engine calls body and system, and every other event has its examples', async () => {
  const heardByCode = [...LIBRARY.body, 'quiet', 'named_hidden_fact'];
  expect([...NOT_HEARD].sort()).toEqual(heardByCode.sort());
  const words = Object.keys(await listeningWords('en'));
  const fromWords = Object.values(LIBRARY)
    .flat()
    .filter((id) => !NOT_HEARD.includes(id));
  const later = ['real_emergency', 'abusive_language', 'asked_for_ai']; // S3-04.5
  expect(words.sort()).toEqual(fromWords.filter((id) => !later.includes(id)).sort());
});
