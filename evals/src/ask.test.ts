import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CallRecord } from '@caresim/ai';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { z } from 'zod';
import { createAsk, usedIn } from './ask.ts';

let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'caresim-ask-'));
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(folder, { recursive: true });
});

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

test('a run says how many tokens each prompt took, and why some calls gave nothing', () => {
  const call: CallRecord = {
    ...{ job: 'patient', provider: 'groq', model: 'one', prompt: 'patient/2', ms: 9, tried: 1 },
    ...{ tokens: { in: 900, out: 100, cached: 0 }, outcome: 'answered' },
  };
  const failed = { ...call, tokens: { in: 0, out: 0, cached: 0 }, outcome: 429 };
  const other = { ...call, prompt: 'debrief/2', tokens: { in: 2000, out: 1, cached: 500 } };
  expect(usedIn([call, call, failed, other])).toEqual([
    { of: 'groq:one, patient/2', calls: 3, answered: 2, tokens: 2000, average: 1000, others: [429] },
    { of: 'groq:one, debrief/2', calls: 1, answered: 1, tokens: 2001, average: 2001 },
  ]);
  // The same model at another service is another one. Their numbers are never added up.
  const elsewhere = { ...call, provider: 'cloudflare' as const, tokens: { ...call.tokens, neurons: 46.4 } };
  expect(usedIn([call, elsewhere, elsewhere]).map(({ of, calls, neurons }) => [of, calls, neurons])).toEqual([
    ['groq:one, patient/2', 1, undefined],
    ['cloudflare:one, patient/2', 2, 93],
  ]);
});

test('INV-18 Cloudflare’s neurons are counted over several runs of a day, and at the limit nobody is asked', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-02T22:00:00Z') });
  const account = '0123456789abcdef0123456789abcdef';
  const reply = { choices: [{ message: { content: '{"n":3}' } }], usage: { neurons: 60 } };
  const run = (react = () => Response.json(reply)) => {
    let sent = 0;
    const send = (async () => {
      sent += 1;
      return react();
    }) as typeof fetch;
    const settings = {
      folder,
      limits: { cloudflare: 1000 },
      neurons: 100,
      keyOf: () => 'the-key',
      accountOf: () => account,
    };
    const made = createAsk({ ...settings, send });
    const link = { provider: 'cloudflare', model: '@cf/m' } as const;
    return { ask: (line: string) => made.ask({ ...question(line), link }), sent: () => sent };
  };
  const first = run();
  expect(await first.ask('1')).toMatchObject({ ok: true, by: { provider: 'cloudflare' } });
  // 60 are fewer than 100. Then 120 are used.
  expect(await run().ask('2')).toMatchObject({ ok: true });
  const third = run();
  expect(await third.ask('3')).toMatchObject({ ok: false, why: 'used_up' });
  expect(third.sent()).toBe(0);
  // The service begins a new day at 00:00 UTC.
  vi.setSystemTime(new Date('2027-01-03T00:01:00Z'));
  // A call that fails may have taken some too, and nobody says how many.
  expect(await run(() => new Response('', { status: 500 })).ask('3')).toMatchObject({ ok: false, why: 'failing' });
  expect(await run().ask('3')).toMatchObject({ ok: false, why: 'used_up' });
  const written = readdirSync(folder).map((file) => readFileSync(join(folder, file), 'utf8'));
  expect(written.join()).not.toMatch(/the-key|0123456789abcdef/);
  expect(written.join()).toContain('"provider": "cloudflare"');
});
