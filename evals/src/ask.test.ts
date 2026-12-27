import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { z } from 'zod';
import { createAsk } from './ask.ts';

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'caresim-ask-'));
});
afterEach(() => rmSync(folder, { recursive: true }));

const question = (line: string) => ({
  ...{ job: 'listener' as const, link: { provider: 'groq' as const, model: 'm' }, prompt: 'listener/1' },
  ...{ messages: [{ role: 'user' as const, content: line }], shape: z.strictObject({ n: z.number() }) },
});
function asking(limit = 100) {
  const sent: string[] = [];
  const send = async (_: unknown, init?: RequestInit) => {
    sent.push(String(init?.body));
    return Response.json({ choices: [{ message: { content: '{"n":3}' } }] });
  };
  const made = createAsk({ folder, limits: { groq: limit }, keyOf: () => 'the-key', send: send as typeof fetch });
  return { ...made, sent };
}

test('the same question is asked once, also in a later run, and again when the prompt has changed', async () => {
  const first = asking();
  expect(await first.ask(question('Hello'))).toMatchObject({ ok: true, data: { n: 3 }, saved: false });
  const later = asking();
  expect(await later.ask(question('Hello'))).toMatchObject({ ok: true, data: { n: 3 }, saved: true });
  expect(later.sent).toEqual([]);
  await later.ask({ ...question('Hello'), prompt: 'listener/2' });
  expect([later.sent.length, later.calls.length]).toEqual([1, 1]);
});

test('INV-18 the calls of the day are counted over several runs, and no key is written down', async () => {
  await asking(2).ask(question('1'));
  await asking(2).ask(question('2'));
  const third = asking(2);
  expect(await third.ask(question('3'))).toMatchObject({ ok: false, why: 'used_up' });
  expect(third.sent).toEqual([]);
  const written = readdirSync(folder).map((file) => readFileSync(join(folder, file), 'utf8'));
  expect(written).toHaveLength(3);
  expect(written.join()).not.toContain('the-key');
});
