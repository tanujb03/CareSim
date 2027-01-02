import { expect, test } from 'vitest';
import { createAi } from './complete.ts';
import { type Picking, pick, pickerMessages, pickerShape } from './picker.ts';
import { readAiSettings } from './settings.ts';

const picking = (more: Partial<Picking> = {}): Picking => ({
  ...{ language: 'mr', name: 'Mr. Joshi', persona: 'Proud and dry.', direction: 'He waits.', mood: 1 },
  answers: [
    { about: 'offers tea', lines: [{ text: 'चहा चालेल.', meaning: 'Tea would be fine.' }, { text: 'नको.' }] },
    { about: 'says something else', lines: [{ text: 'बरं.', meaning: 'All right.' }] },
  ],
  lines: [
    { who: 'you', text: 'बसा.' },
    { who: 'carer', text: 'चहा?' },
  ],
  ...more,
});

test('the lines are counted through all answers, and the newest words come last', async () => {
  const [system, user] = await pickerMessages(picking());
  expect(system?.content).toContain('Who Mr. Joshi is:\nProud and dry.');
  expect(user?.content).toContain(
    'If the carer offers tea:\n1. चहा चालेल. (Tea would be fine.)\n2. नको.\nIf the carer says something else:\n3. बरं. (All right.)',
  );
  expect(user?.content).toContain('<said_in_the_room>\nMr. Joshi: बसा.\ncarer: चहा?\n</said_in_the_room>');
  expect(user?.content).toContain('Mr. Joshi does not trust the carer at all');
});

test('only the last six lines are sent', async () => {
  const lines = Array.from({ length: 7 }, (_, n) => ({ who: 'carer' as const, text: `line ${n + 1}.` }));
  const [, user] = await pickerMessages(picking({ lines }));
  expect([user?.content.includes('line 1.'), user?.content.includes('line 2.')]).toEqual([false, true]);
});

test('a number and nothing else is an answer', () => {
  const fits = [0, 7, 1.5, -1, '7', null, { line: 7 }].map((one) => pickerShape.safeParse(one).success);
  expect(fits).toEqual([true, true, false, false, false, false, false]);
});

test('one try, with one model, whatever it answers', async () => {
  const { settings } = readAiSettings({
    AI_CHAIN_PICKER: 'groq:openai/gpt-oss-20b,groq:b',
    AI_KEY_GROQ: 'k',
    AI_LIMIT_GROQ: '9',
  });
  const sent: string[] = [];
  const answers = ['3', 'line 3', '3.', ''];
  const send = (async (_, init) => {
    sent.push(String(init?.body));
    return Response.json({ choices: [{ message: { content: answers[sent.length - 1] } }] });
  }) as typeof fetch;
  const count = { add: async () => 1, read: async () => 0 };
  const ai = createAi({ settings, count, record: () => undefined, send });
  const all = [];
  for (const _ of answers) all.push(await pick(ai, picking(), { words: 'of a person' }));
  expect(all.map((one) => (one.ok ? one.data : one.why))).toEqual([3, 'over_budget', 'over_budget', 'over_budget']);
  expect(sent).toHaveLength(4);
  expect(JSON.parse(sent[0] ?? '{}')).toMatchObject({
    model: 'openai/gpt-oss-20b',
    temperature: 0,
    reasoning_effort: 'low',
  });
});
