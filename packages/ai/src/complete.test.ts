import { describe, expect, test, vi } from 'vitest';
import { z } from 'zod';
import { type CallRecord, createAi, type DayCount, type Options } from './complete.ts';
import type { AiSettings, Link } from './settings.ts';

const KEYS = { groq: 'key-of-groq', gemini: 'key-of-gemini', cloudflare: 'key-of-cloudflare' };
const ACCOUNT = '0123456789abcdef0123456789abcdef';
const SAID = 'May I sit beside you, Mr. Joshi?';
const SHAPE = z.strictObject({ reply: z.string() });
const [BIG, SPARE, GOOGLE]: Link[] = [
  { provider: 'groq', model: 'big' },
  { provider: 'groq', model: 'spare' },
  { provider: 'gemini', model: 'flash' },
] as const;
const MADE_UP: Options = { words: 'made up', prompt: 'patient/1' };
const PERSON: Options = { words: 'of a person', prompt: 'patient/1' };

type Sent = { url: string; key: string; body: Record<string, unknown> };
type Reaction = Response | 'unplugged' | 'silent';
const says = (content: unknown) =>
  Response.json({
    choices: [{ message: { content: typeof content === 'string' ? content : JSON.stringify(content) } }],
    usage: { prompt_tokens: 100, completion_tokens: 9, prompt_tokens_details: { cached_tokens: 64 } },
  });
const HELLO = () => says({ reply: 'Come in.' });

function setUp(
  chain: readonly (Link | undefined)[],
  react: (sent: Sent, n: number) => Reaction,
  more: Partial<AiSettings> & { used?: Record<string, number> } = {},
) {
  const { used = {}, ...settings } = more;
  const [sent, records]: [Sent[], CallRecord[]] = [[], []];
  const clock = { now: 1_000_000 };
  const counts = new Map(Object.entries(used));
  const count: DayCount = {
    add: async (model) => {
      counts.set(model, (counts.get(model) ?? 0) + 1);
      return counts.get(model) ?? 0;
    },
    read: async (model) => counts.get(model) ?? 0,
  };
  const send: typeof fetch = async (url, init) => {
    const key = new Headers(init?.headers).get('authorization') ?? '';
    const one = { url: String(url), key, body: JSON.parse(String(init?.body)) };
    sent.push(one);
    const reaction = react(one, sent.length);
    if (reaction === 'unplugged') throw new TypeError(`fetch failed for ${KEYS.groq}: ${SAID}`);
    if (reaction !== 'silent') return reaction;
    return new Promise((_, stop) => init?.signal?.addEventListener('abort', () => stop(init.signal?.reason)));
  };
  const links = chain.flatMap((one) => one ?? []);
  const ai = createAi({
    settings: {
      chains: { listener: links, patient: links, picker: [], debrief: [], copilot: [], drafter: [] },
      ...{ keys: KEYS, limits: { groq: 100, gemini: 100, cloudflare: 100 }, forPeople: ['groq'], ...settings },
    },
    ...{ count, record: (call) => void records.push(call), send, time: () => clock.now },
  });
  const run = (options: Options = MADE_UP) => ai.complete('patient', [{ role: 'user', content: SAID }], SHAPE, options);
  const models = () => sent.map(({ body }) => body['model']);
  const isLow = (words: Options['words']) => ai.isNearlyUsedUp('patient', words);
  return { run, sent, records, counts, clock, models, isLow };
}
test('the first in the chain answers, in the shape that was asked for', async () => {
  const { run, sent, records } = setUp([BIG, SPARE], HELLO);
  expect(await run()).toEqual({ ok: true, data: { reply: 'Come in.' }, by: BIG });
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ url: 'https://api.groq.com/openai/v1/chat/completions', key: 'Bearer key-of-groq' });
  expect(sent[0]?.body).toMatchObject({
    messages: [{ role: 'user', content: SAID }],
    response_format: {
      type: 'json_schema',
      json_schema: {
        ...{ name: 'patient', strict: true },
        schema: { type: 'object', required: ['reply'], additionalProperties: false },
      },
    },
  });
  expect(records).toMatchObject([{ job: 'patient', ...BIG, prompt: 'patient/1', tried: 1, outcome: 'answered' }]);
  expect(records[0]?.tokens).toEqual({ in: 100, out: 9, cached: 64 });
});

test('unplugged, over its limit, broken or silent: the next one is asked', async () => {
  for (const [reaction, outcome] of [
    ['unplugged', 'unreachable'],
    [new Response('no', { status: 429 }), 429],
    [new Response('no', { status: 503 }), 503],
  ] as const) {
    const { run, records } = setUp([BIG, SPARE], (_, n) => (n === 1 ? reaction : HELLO()));
    expect(await run()).toMatchObject({ ok: true, by: SPARE });
    expect(records.map((one) => one.outcome)).toEqual([outcome, 'answered']);
  }
  const { run, records } = setUp([BIG, SPARE], (_, n) => (n === 1 ? 'silent' : HELLO()));
  expect(await run({ ...MADE_UP, timeout: 20 })).toMatchObject({ ok: true, by: SPARE });
  expect(records.map((one) => one.outcome)).toEqual(['timeout', 'answered']);
});

test('an answer of another shape: once more, then the next one', async () => {
  const wrong = [says('no JSON at all'), says({ reply: 7 }), says({ answer: 'x' }), Response.json({})];
  for (const first of wrong) {
    const { run, models, records } = setUp([BIG, SPARE], (_, n) => (n <= 2 ? first.clone() : HELLO()));
    expect(await run()).toMatchObject({ ok: true, by: SPARE });
    expect(models()).toEqual(['big', 'big', 'spare']);
    expect(records.map((one) => [one.tried, one.outcome])).toEqual([
      [1, 'invalid'],
      [2, 'invalid'],
      [1, 'answered'],
    ]);
  }
  // Groq looks at the shape itself and says 400, with what the model wrote. That is no fault of the service either.
  const missed = () =>
    Response.json({ error: { code: 'json_validate_failed', failed_generation: SAID } }, { status: 400 });
  const own = setUp([BIG], (_, n) => (n % 2 === 0 ? HELLO() : missed()), { limits: { groq: 1000 } });
  for (let i = 0; i < 6; i++) expect(await own.run()).toMatchObject({ ok: true });
  expect(own.records.slice(0, 2).map((one) => one.outcome)).toEqual(['invalid', 'answered']);
  expect(JSON.stringify(own.records)).not.toContain('Joshi');
  const { run } = setUp([BIG, SPARE], () => says('never'));
  expect(await run()).toEqual({ ok: false, why: 'failing' });
});

test('a provider that failed five times in a minute rests for two', async () => {
  const { run, sent, clock } = setUp([BIG], () => 'unplugged', { limits: { groq: 1000 } });
  for (let i = 0; i < 4; i++) await run();
  clock.now += 61_000; // These four are too long ago to count.
  for (let i = 0; i < 5; i++) expect(await run()).toEqual({ ok: false, why: 'failing' });
  expect(sent).toHaveLength(9);
  await run();
  clock.now += 119_000;
  await run();
  expect(sent).toHaveLength(9);
  clock.now += 2000;
  await run();
  expect(sent).toHaveLength(10);
});

test('a model over its limit is left alone for as long as it says, and its neighbour is asked', async () => {
  const tooMany = () => new Response('', { status: 429, headers: { 'retry-after': '7' } });
  const { run, models, clock } = setUp([BIG, SPARE], ({ body }) => (body['model'] === 'big' ? tooMany() : HELLO()));
  await run();
  await run();
  expect(models()).toEqual(['big', 'spare', 'spare']);
  clock.now += 7001;
  await run();
  expect(models()).toEqual(['big', 'spare', 'spare', 'big', 'spare']);
});

test('INV-18 no call over the limit of the day, also with many at once. At 90% a model comes last', async () => {
  const near = setUp([BIG, SPARE], HELLO, { used: { 'groq:big': 90 } });
  await near.run();
  expect(near.models()).toEqual(['spare']);

  const { run, models } = setUp([BIG, SPARE], HELLO, {
    limits: { groq: 10 },
    used: { 'groq:big': 7, 'groq:spare': 9 },
  });
  const ends = await Promise.all(Array.from({ length: 12 }, () => run()));
  expect(models().filter((model) => model === 'big')).toHaveLength(3);
  expect(models().filter((model) => model === 'spare')).toHaveLength(1);
  expect(ends.filter(({ ok }) => ok)).toHaveLength(4);
  expect(await run()).toEqual({ ok: false, why: 'used_up' });

  const noLimit = setUp([BIG], HELLO, { limits: {} });
  expect(await noLimit.run()).toEqual({ ok: false, why: 'used_up' });
  expect(noLimit.sent).toEqual([]);
});

test('what a person said goes only to providers named for that, wherever another stands in the chain', async () => {
  const { run, sent } = setUp([GOOGLE, BIG, SPARE], () => 'unplugged');
  expect(await run(PERSON)).toEqual({ ok: false, why: 'failing' });
  expect(sent.map(({ url }) => new URL(url).host)).toEqual(['api.groq.com', 'api.groq.com']);
  const only = setUp([GOOGLE], HELLO);
  expect(await only.run(PERSON)).toEqual({ ok: false, why: 'none' });
  expect(only.sent).toEqual([]);
  // Lines that we made up may go there.
  expect(await only.run()).toMatchObject({ ok: true, by: GOOGLE });
  expect(only.sent[0]?.key).toBe('Bearer key-of-gemini');
});

test('stopped by whoever asked: nobody else is asked, and it is no fault of the provider', async () => {
  const stop = new AbortController();
  const { run, sent, records } = setUp([BIG, SPARE], () => 'silent');
  const asked = run({ ...PERSON, signal: stop.signal });
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  stop.abort();
  expect(await asked).toEqual({ ok: false, why: 'stopped' });
  expect(await run({ ...PERSON, signal: stop.signal })).toEqual({ ok: false, why: 'stopped' });
  expect([sent.length, records.map((one) => one.outcome)]).toEqual([1, ['stopped']]);
});

test('what is written down holds no words, no key and nothing that a service said', async () => {
  const echo = new Response(`Bad request: ${SAID} ${KEYS.groq}`, { status: 400 });
  const { run, records } = setUp([BIG, SPARE, GOOGLE], (_, n) => (n === 1 ? echo : n === 2 ? 'unplugged' : HELLO()));
  await run();
  expect(records.map((one) => one.outcome)).toEqual([400, 'unreachable', 'answered']);
  const written = JSON.stringify(records);
  for (const secret of [SAID, 'Joshi', 'Come in', 'key-of', 'Bad request']) expect(written).not.toContain(secret);
});

test('INV-18: several jobs share a budget. Second tries and the next in the chain count too, and then nobody is asked', async () => {
  const budget = { left: 3 };
  const { run, sent, counts } = setUp([BIG, SPARE], (_, n) => (n === 2 ? says('not that shape') : HELLO()));
  expect(await run({ ...MADE_UP, budget })).toMatchObject({ ok: true, by: BIG });
  expect(await run({ ...MADE_UP, budget })).toMatchObject({ ok: true, by: BIG });
  expect(budget.left).toBe(0);
  expect(await run({ ...MADE_UP, budget })).toEqual({ ok: false, why: 'over_budget' });
  expect([sent.length, counts.get('groq:big')]).toEqual([3, 3]);
});

test('a budget that ends between two tries ends the job, and a call that was never sent costs nothing', async () => {
  const one = { left: 1 };
  const { run, sent } = setUp([BIG, SPARE], () => says('not that shape'));
  expect(await run({ ...MADE_UP, budget: one })).toEqual({ ok: false, why: 'over_budget' });
  expect(sent).toHaveLength(1);

  const two = { left: 2 };
  const nobodyLeft = setUp([BIG], HELLO, { used: { 'groq:big': 100 } });
  expect(await nobodyLeft.run({ ...MADE_UP, budget: two })).toEqual({ ok: false, why: 'used_up' });
  expect(two.left).toBe(2);
});

test('a day is nearly used up only when every model that may be asked is', async () => {
  const chain = [BIG, SPARE, GOOGLE];
  const some = setUp(chain, HELLO, { used: { 'groq:big': 90, 'groq:spare': 89 } });
  expect(await some.isLow('of a person')).toBe(false);
  // Gemini has calls left, but no words of a person go there.
  const groq = setUp(chain, HELLO, { used: { 'groq:big': 90, 'groq:spare': 95 } });
  expect([await groq.isLow('of a person'), await groq.isLow('made up')]).toEqual([true, false]);
});

describe('Cloudflare', () => {
  const [OSS, QWEN]: Link[] = [
    { provider: 'cloudflare', model: '@cf/openai/gpt-oss-120b' },
    { provider: 'cloudflare', model: '@cf/qwen/qwen3.8-27b' },
  ];
  const accounts = { cloudflare: ACCOUNT };

  test('is asked at the address of the account, with what each model needs, and says how many neurons it took', async () => {
    const answer = () =>
      Response.json({
        choices: [{ message: { content: '{"reply":"Come in."}' } }],
        usage: { prompt_tokens: 100, completion_tokens: 9, neurons: 46.5 },
      });
    for (const [link, extras] of [
      [OSS, { reasoning_effort: 'low' }],
      [QWEN, { chat_template_kwargs: { enable_thinking: false } }],
    ] as const) {
      const { run, sent, records } = setUp([link], answer, { accounts });
      expect(await run()).toMatchObject({ ok: true, by: link });
      expect(sent[0]?.url).toBe(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/ai/v1/chat/completions`);
      expect(sent[0]?.key).toBe('Bearer key-of-cloudflare');
      const { model, messages: _, temperature, max_completion_tokens, response_format, ...rest } = sent[0]?.body ?? {};
      expect([model, temperature, max_completion_tokens]).toEqual([link?.model, 0, 1024]);
      expect(response_format).toMatchObject({ type: 'json_schema' });
      expect(rest).toEqual(extras);
      expect(records[0]?.tokens).toEqual({ in: 100, out: 9, cached: 0, neurons: 46.5 });
    }
  });

  test('the account stands in no record and in no answer, whatever fails, and without one nobody is asked', async () => {
    for (const reaction of ['unplugged', new Response('', { status: 500 })] as const) {
      const { run, records } = setUp([OSS], () => reaction, { accounts });
      expect(JSON.stringify([await run(), records])).not.toContain(ACCOUNT);
    }
    for (const none of [{}, { cloudflare: '../../user' }]) {
      const { run, sent } = setUp([OSS], HELLO, { accounts: none });
      expect([await run(), sent]).toEqual([{ ok: false, why: 'failing' }, []]);
    }
  });

  test('no words of a person go there, also when it stands first', async () => {
    const { run, sent } = setUp([OSS, BIG], HELLO, { accounts });
    expect(await run(PERSON)).toMatchObject({ ok: true, by: BIG });
    expect(sent.map(({ url }) => new URL(url).host)).toEqual(['api.groq.com']);
    const alone = setUp([OSS], HELLO, { accounts });
    expect([await alone.run(PERSON), alone.sent]).toEqual([{ ok: false, why: 'none' }, []]);
  });
});

test('people’s words never leave for a service whose terms do not allow it, even if the settings were made by hand', async () => {
  const cloud: Link = { provider: 'cloudflare', model: '@cf/openai/gpt-oss-120b' };
  const byHand = { accounts: { cloudflare: ACCOUNT }, forPeople: ['groq', 'gemini', 'cloudflare'] } as const;
  const some = setUp([GOOGLE, cloud, BIG], HELLO, byHand);
  expect(await some.run(PERSON)).toMatchObject({ ok: true, by: BIG });
  expect(some.sent.map(({ url }) => new URL(url).host)).toEqual(['api.groq.com']);
  const none = setUp([GOOGLE, cloud], HELLO, byHand);
  expect([await none.run(PERSON), none.sent]).toEqual([{ ok: false, why: 'none' }, []]);
  // Our own made-up lines may go there.
  expect(await none.run(MADE_UP)).toMatchObject({ ok: true, by: GOOGLE });
});
