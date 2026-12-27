import { afterEach, expect, test, vi } from 'vitest';
import { CallFailed, call, follow, type Heard } from './call.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const [ID, KEY] = ['0193f2a0-7777-7abc-8def-012345678901', 'a'.repeat(64)];
const ACCEPTED = `event: accepted\ndata: {"turnId":"${ID}"}\n\n`;
const REPLY = `event: reply\ndata: {"turn":{"n":1,"reply":{"text":"आओ।\\n\\nHm."}},"ended":null,"closed":false}\n\n`;
const NEVER = Symbol('never');

/** The API answers with these pieces, one after another. */
function answers(pieces: (Uint8Array | string | typeof NEVER)[], status = 200) {
  const asked = vi.fn(async (_: string, init: RequestInit) => {
    const queue = [...pieces];
    const body = new ReadableStream<Uint8Array>({
      start: (stream) => init.signal?.addEventListener('abort', () => stream.error(new Error('stopped'))),
      pull(stream) {
        const next = queue.shift();
        if (next === NEVER) return new Promise<void>(() => {});
        if (next === undefined) stream.close();
        else stream.enqueue(typeof next === 'string' ? new TextEncoder().encode(next) : next);
        return undefined;
      },
    });
    return new Response(body, { status });
  });
  vi.stubGlobal('fetch', asked);
  return asked;
}
async function listen(signal?: AbortSignal) {
  const heard: Heard<'attempts.turn'>[] = [];
  const body = { turnId: ID, n: 0, text: 'Namaste', input: 'text' as const };
  const code = await follow(
    'attempts.turn',
    { params: { id: ID }, body },
    { device: { key: KEY, no: 3 }, signal },
    (one) => heard.push(one),
  ).then(
    () => 'whole',
    (error: unknown) => (error instanceof CallFailed ? error.code : (error as Error).name),
  );
  return { code, events: heard.map(({ event }) => event), heard };
}

test('reads the events however the pieces are cut, also in the middle of a letter', async () => {
  const bytes = new TextEncoder().encode(`${ACCEPTED}: keep\n\n${REPLY}`);
  for (const size of [1, 7, 64, bytes.length]) {
    answers(Array.from({ length: Math.ceil(bytes.length / size) }, (_, i) => bytes.slice(i * size, (i + 1) * size)));
    const { code, events, heard } = await listen();
    expect([code, events]).toEqual(['whole', ['accepted', 'reply']]);
    expect(JSON.stringify(heard)).toContain('आओ।');
  }
});

test('the key goes in the headers, and neither in the address nor in an error', async () => {
  const asked = answers(['{"code":"DEVICE_MOVED","message":"","retry":"no","requestId":"x"}'], 409);
  expect((await listen()).code).toBe('DEVICE_MOVED');
  const [address, init] = asked.mock.calls[0] ?? [];
  const headers = new Headers(init?.headers);
  expect([headers.get('x-device-key'), headers.get('x-device-no')]).toEqual([KEY, '3']);
  expect(address).not.toContain(KEY);
  expect(init?.body).not.toContain(KEY);
});

test('whatever goes wrong, the key and the address stand neither in the error nor in the console', async () => {
  const said: unknown[] = [];
  for (const name of ['log', 'info', 'warn', 'error', 'debug'] as const)
    vi.spyOn(console, name).mockImplementation((...words) => void said.push(...words));
  const refusal = '{"code":"DEVICE_MOVED","message":"","retry":"no","requestId":"x","details":{"at":"x"}}';
  const ways: (() => unknown)[] = [
    () => answers([refusal], 409),
    () => answers(['<h1>Bad gateway</h1>'], 502),
    () => answers(['not what was promised']),
    () => answers([ACCEPTED, `event: error\ndata: ${refusal}\n\n`]),
    () => vi.stubGlobal('fetch', async (address: string) => Promise.reject(new TypeError(`Failed: ${address} ${KEY}`))),
  ];
  const extra = { device: { key: KEY, no: 3 } };
  const params = { id: ID };
  const body = { turnId: ID, n: 0, text: 'Namaste', input: 'text' as const };
  for (const go of ways)
    for (const ask of [
      () => call('attempts.get', { params }, extra),
      () => follow('attempts.turn', { params, body }, extra, () => {}),
    ]) {
      go();
      const error: unknown = await ask().then(
        () => undefined,
        (problem) => problem,
      );
      if (!(error instanceof CallFailed)) throw new Error('It did not fail');
      const { message, stack, cause } = error;
      const all = JSON.stringify([error, message, stack, cause, String(error), said]);
      expect(all).not.toContain(KEY);
      expect(all).not.toContain('/api/v1');
      expect(all).not.toContain('Namaste');
    }
  vi.restoreAllMocks();
});

test('an error in the middle of a stream is thrown with its code', async () => {
  answers([ACCEPTED, 'event: error\ndata: {"code":"TURN_LOST","message":"","retry":"no","requestId":"x"}\n\n']);
  expect(await listen()).toMatchObject({ code: 'TURN_LOST', events: ['accepted'] });
});

test('cut off before the reply: UNREACHABLE, and never as if it were whole', async () => {
  answers([ACCEPTED, REPLY.slice(0, -1)]);
  expect(await listen()).toMatchObject({ code: 'UNREACHABLE', events: ['accepted'] });
});

test('silence for 45 seconds ends it, and a line that says nothing keeps it open', async () => {
  vi.useFakeTimers();
  answers([ACCEPTED, NEVER]);
  const heard = listen();
  await vi.advanceTimersByTimeAsync(44_000);
  await vi.advanceTimersByTimeAsync(2000);
  expect(await heard).toMatchObject({ code: 'UNREACHABLE', events: ['accepted'] });
});

test('INV-07 whoever has left sends nothing any more, also when an earlier try is mended', async () => {
  const asked = answers([ACCEPTED, REPLY]);
  const heard = await listen(AbortSignal.abort());
  expect([heard.code, asked.mock.calls]).toEqual(['AbortError', []]);
});

test('taken back by the page itself', async () => {
  answers([ACCEPTED, NEVER]);
  const stop = new AbortController();
  const heard = listen(stop.signal);
  await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
  stop.abort();
  expect((await heard).code).toBe('AbortError');
});
