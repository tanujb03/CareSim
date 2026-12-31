import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createTalk, type Parts, type View } from './talk.ts';

const ID = '0193f2a0-7777-7abc-8def-012345678901';
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

type Heard = { event: string; data: unknown };
const cue = (mood: number, cue = 'wary') => ({ event: 'cue', data: { cue, mood, description: 'He looks away.' } });
const reply = (text: string, more: object = {}) => ({
  event: 'reply',
  data: { turn: { reply: { text } }, ended: null, closed: false, ...more },
});

/** The server says this to each turn. An Error is thrown, and "never" takes for ever. */
function talkWith(answers: (Heard[] | Error | 'never')[], more: Partial<Parts> = {}, saved: object = {}) {
  const shown: View[] = [];
  const asked: unknown[] = [];
  const send = vi.fn(async (route: string) =>
    route === 'attempts.start' ? { id: ID, deviceKey: 'k', deviceNo: 1 } : { turns: [], ...saved },
  );
  const follow = vi.fn(
    async (_route: string, { body }: { body: unknown }, _how: unknown, hear: (one: Heard) => void) => {
      asked.push(body);
      const answer = answers.shift() ?? new Error('nothing');
      if (answer === 'never') return new Promise<void>(() => {});
      if (answer instanceof Error) throw answer;
      for (const one of answer) hear(one);
      return undefined;
    },
  );
  const enter = vi.fn(async () => ({ demoScenarioId: ID }));
  const parts = { enter, send, follow, show: (view: View) => shown.push(view), ...more } as unknown as Parts;
  const talk = createTalk(parts);
  const say = async (given: Parameters<typeof talk.say>[0]) => {
    const said = talk.say(given);
    await vi.runAllTimersAsync();
    return said;
  };
  return { talk, say, enter, send, follow, asked, shown, now: () => shown.at(-1) as View };
}

test('a visit on the server: his body first, then the saved words, and one line fewer', async () => {
  const { say, now, shown, asked } = talkWith([[cue(4), reply('Sit.')]]);
  expect(await say({ text: 'आप कैसे हैं?' })).toBe(false);
  expect(shown.findIndex(({ now }) => now)).toBeLessThan(shown.findIndex(({ line }) => line));
  expect(now()).toMatchObject({ language: 'hi', left: 5, line: { text: 'Sit.', language: 'hi' }, now: { mood: 4 } });
  expect(asked[0]).toMatchObject({ n: 0, text: 'आप कैसे हैं?', input: 'text' });
});

const FAILURES: [string, () => ReturnType<typeof talkWith>][] = [
  ['the server is asleep', () => talkWith([], { enter: () => new Promise(() => {}) })],
  ['the demo is full', () => talkWith([], { enter: () => Promise.reject(new Error('DEMO_LIMIT')) })],
  ['the free AI is used up', () => talkWith([new Error('AI_BUSY')])],
  ['his answer never comes', () => talkWith(['never'])],
  ['only his body answers', () => talkWith([[cue(1)]])],
];
test.each(FAILURES)(
  'INV-22 %s: the same scene goes on in the page, and nothing speaks of an error',
  async (_, start) => {
    const { say, now, talk, send } = start();
    await say({ text: 'Hello' });
    // Whatever he had begun to do counts for nothing.
    expect(now()).toMatchObject({
      at: 'talking',
      left: 5,
      now: { mood: 3 },
      line: { text: 'No, no. I don’t want a bath.' },
    });
    for (const name of ['unhappy', 'why', 'frightened'] as const) await say({ reply: name, text: name });
    expect(await say({ reply: 'together', text: 'x' })).toBe(true);
    await talk.finish();
    expect(now().end).toMatchObject({ hasTold: true, asked: true, kind: 'good' });
    expect(send).not.toHaveBeenCalledWith('attempts.get', expect.anything(), expect.anything());
  },
);

test('the AI is used up in the middle: he goes on as he was, and nobody goes back to the server', async () => {
  const { say, now, follow } = talkWith([[cue(4), reply('Hm.')], new Error('AI_BUSY')]);
  await say({ reply: 'unhappy', text: 'You don’t look happy.' });
  await say({ reply: 'why', text: 'What worries you?' });
  expect(now()).toMatchObject({ left: 4, now: { cue: 'looks_up' }, line: { text: 'I fell. Right there.' } });
  await say({ text: 'Oh.' });
  expect(follow).toHaveBeenCalledTimes(2);
});

test('without the server a question in one’s own words is known as one, and a guess is not', async () => {
  for (const [text, asked] of [
    ['What worries you?', true],
    ['The weather is nice', false],
  ] as const) {
    const { say, talk, now } = talkWith([[cue(4), reply('Hm.')], new Error('AI_BUSY')]);
    await say({ text: 'Hello' });
    await say({ text });
    if (!asked) await say({ reply: 'unhappy', text: 'x' });
    await talk.finish();
    expect(now().end).toMatchObject({ hasTold: asked, asked });
  }
});

test('nothing is shown to somebody who has left', async () => {
  const { say, talk, shown } = talkWith([[cue(4), reply('Sit.')]]);
  const said = say({ text: 'Hello' });
  talk.leave();
  const before = shown.length;
  await said;
  expect(shown).toHaveLength(before);
});

test('sitting down is a movement and not a line', async () => {
  const { say, asked, now } = talkWith([[cue(4), { event: 'reply', data: { turn: {}, closed: false } }]]);
  await say({ reply: 'sit' });
  expect(asked[0]).toMatchObject({ body: [{ event: 'came_to_level', source: 'button' }] });
  expect(now()).toMatchObject({ left: 6, isBeside: true });
  expect(now().line).toBeUndefined();
});

test('somebody in danger sees 112 at once, and their words go nowhere', async () => {
  const { say, now, send, follow } = talkWith([]);
  await say({ text: 'I am having a heart attack' });
  expect(now().at).toBe('emergency');
  expect([send.mock.calls.length, follow.mock.calls.length]).toEqual([0, 0]);
});

test('words that hurt end the talk, as on every visit', async () => {
  const { say, now } = talkWith([[cue(3), reply('', { closed: true, safetyStop: { kind: 'abuse' } })]]);
  expect(await say({ text: 'x' })).toBe(false);
  expect(now().at).toBe('abuse');
});

test('the end is told by the saved visit: its flowers, its ending, and whether they asked', async () => {
  const saved = {
    ...{ garland: ['bud'], ending: 'He agreed.', endedAs: 'good' },
    turns: [{ events: [{ event: 'commanded' }] }],
  };
  const { say, talk, now } = talkWith([[cue(4, 'looks_up'), reply('I fell.', { closed: true })]], {}, saved);
  expect(await say({ text: 'x' })).toBe(true);
  await talk.finish();
  expect(now()).toMatchObject({
    at: 'ended',
    end: { hasTold: true, asked: false, kind: 'good', line: 'He agreed.', turns: [{ flower: 'bud' }] },
  });
});

test('after the sixth line it is over', async () => {
  const { say } = talkWith([]);
  const ends = [];
  for (let i = 0; i < 6; i += 1) ends.push(await say({ text: 'x' }));
  expect(ends).toEqual([false, false, false, false, false, true]);
});
