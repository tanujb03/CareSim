import { type AiSettings, readAiSettings } from '@caresim/ai';
import { afterAll, expect, test } from 'vitest';
import { z } from 'zod';
import { startAi } from './ai.ts';
import { setNow } from './clock.ts';
import { system } from './data/repository.ts';
import { savedCounts } from './http/limits.ts';
import { createLog } from './http/log.ts';
import { testDatabase } from './test/server.ts';

const { db, close } = await testDatabase();
afterAll(close);
const counts = savedCounts(system(db, 'limits'));

const settingsOf = (patient: string, limit = 100): AiSettings =>
  readAiSettings({
    ...{ AI_CHAIN_PATIENT: patient, AI_KEY_GROQ: 'the-key', AI_LIMIT_GROQ: String(limit) },
    ...{ AI_KEY_GEMINI: 'other-key', AI_LIMIT_GEMINI: '9' },
  }).settings;
/** What the server writes, line by line. */
function listening() {
  const lines: string[] = [];
  return { lines, log: createLog('info', { write: (line: string) => void lines.push(line) }) };
}
const hello = () => Response.json({ choices: [{ message: { content: '{"reply":"Come in."}' } }] });
const SHAPE = z.strictObject({ reply: z.string() });
const ask = (ai: ReturnType<typeof startAi>) =>
  ai.complete('patient', [{ role: 'user', content: 'My mother is Sunita' }], SHAPE, {
    ...{ words: 'of a person', prompt: 'patient/1' },
  });

test('the first is unplugged, the second answers. The log has the job, whom and how long, and no words', async () => {
  const { lines, log } = listening();
  let n = 0;
  const send = async () => {
    if (n++ === 0) throw new TypeError('unplugged: Sunita');
    return hello();
  };
  const ai = startAi({ settings: settingsOf('groq:a, groq:b'), counts, log, send });
  expect(await ask(ai)).toMatchObject({ ok: true, by: { model: 'b' } });
  expect(lines.map((line) => JSON.parse(line))).toMatchObject([
    { job: 'patient', provider: 'groq', model: 'a', outcome: 'unreachable', ms: expect.any(Number) },
    { job: 'patient', provider: 'groq', model: 'b', outcome: 'answered', prompt: 'patient/1' },
  ]);
  expect(lines.join()).not.toMatch(/Sunita|Come in|the-key/);
});

test('INV-18 a restart does not forget what was used today. A day later it begins anew', async () => {
  const settings = settingsOf('groq:counted', 2);
  const fresh = () => startAi({ settings, counts, log: listening().log, send: async () => hello() });
  expect([(await ask(fresh())).ok, (await ask(fresh())).ok]).toEqual([true, true]);
  expect(await ask(fresh())).toEqual({ ok: false, why: 'used_up' });
  setNow(new Date(Date.now() + 26 * 3_600_000));
  expect((await ask(fresh())).ok).toBe(true);
  setNow();
});

test('INV-18 no 24 hours ever have more calls than the limit, whenever the first one was', async () => {
  let sent = 0;
  const send = async () => {
    sent += 1;
    return hello();
  };
  const ai = startAi({ settings: settingsOf('groq:rolling', 6), counts, log: listening().log, send });
  const start = Date.now();
  const at = (hours: number) => setNow(new Date(start + hours * 3_600_000));
  await ask(ai);
  at(23.8);
  for (let i = 0; i < 8; i++) await ask(ai);
  expect(sent).toBe(6);
  // The first call is a day old. The five others are not.
  at(26);
  for (let i = 0; i < 8; i++) await ask(ai);
  expect(sent).toBe(7);
  setNow();
});

test('says at the start that somebody in the chain gets nothing of a visit', () => {
  const { lines, log } = listening();
  startAi({ settings: settingsOf('groq:a'), counts, log });
  expect(lines).toEqual([]);
  startAi({ settings: settingsOf('groq:a, gemini:b'), counts, log });
  expect(lines.join()).toContain('AI_FOR_PEOPLE');
});

test('says the same of the Copilot, whose requests are typed by people', () => {
  const { lines, log } = listening();
  const env = { AI_CHAIN_COPILOT: 'gemini:b', AI_KEY_GEMINI: 'key', AI_LIMIT_GEMINI: '9' };
  startAi({ settings: readAiSettings(env).settings, counts, log });
  expect(lines.join()).toContain('AI_CHAIN_COPILOT');
});

test('a model that no longer exists is said clearly, and the next one answers', async () => {
  const { lines, log } = listening();
  let n = 0;
  const send = async () => (n++ === 0 ? new Response('gone', { status: 404 }) : hello());
  expect(await ask(startAi({ settings: settingsOf('groq:gone, groq:here'), counts, log, send }))).toMatchObject({
    ...{ ok: true, by: { model: 'here' } },
  });
  expect(JSON.parse(lines[0] ?? '')).toMatchObject({ model: 'gone', outcome: 404 });
  expect(lines[1]).toContain('does not exist any more');
});
