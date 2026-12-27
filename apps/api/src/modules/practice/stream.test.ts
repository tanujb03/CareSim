import type { TurnInput } from '@caresim/contracts';
import { afterAll, afterEach, describe, expect, test, vi } from 'vitest';
import type { AttemptDoc, TurnDoc, VersionDoc } from '../../data/collections.ts';
import { migrate } from '../../data/migrations.ts';
import { createHandlers } from '../../handlers.ts';
import { memoryCounts } from '../../http/limits.ts';
import type { Handlers } from '../../http/router.ts';
import type { Session } from '../../http/session.ts';
import { newId } from '../../ids.ts';
import { attemptOf, BATH, FROM_DEVICE, saveVersion } from '../../test/practice.ts';
import { TEST_KEYS, type TestServer, testDatabase, testServer } from '../../test/server.ts';
import { createIdentity } from '../identity/service.ts';
import { type Minds, standIn } from './minds.ts';

const database = await testDatabase();
const { db } = database;
await migrate(db);
const identity = createIdentity({
  ...database,
  keys: TEST_KEYS,
  counts: { short: memoryCounts(), long: memoryCounts() },
});
const servers: TestServer[] = [];
afterEach(async () => {
  for (const server of servers.splice(0)) await server.close();
});
afterAll(() => database.close());

const LIMIT = { timeout: 20_000 };

/** Someone in the middle of a visit, over the real server. */
async function visit(
  minds: Minds = standIn(),
  more: Partial<AttemptDoc> = {},
  own: { keepAlive?: number; handlers?: Handlers } = {},
) {
  const handlers = { ...createHandlers({ ...database, identity, minds }), ...own.handlers };
  const server = await testServer({ handlers, ...(own.keepAlive ? { keepAlive: own.keepAlive } : {}) });
  servers.push(server);
  const session: Session = { userId: newId(), centreId: newId(), roles: ['trainee'] };
  const version: VersionDoc = await saveVersion(db, session.centreId ?? '');
  const doc = attemptOf(version, { centreId: session.centreId ?? '', traineeId: session.userId, ...more });
  await db.collection<AttemptDoc>('attempts').insertOne(doc);
  const path = `/api/v1/attempts/${doc._id}/turns`;
  const turn = (text: string, n = 0): TurnInput => ({ turnId: newId(), n, text, input: 'text' });
  const send = (body: TurnInput, signal?: AbortSignal) =>
    server.open(path, {
      ...{ method: 'POST', as: session, headers: FROM_DEVICE, body: JSON.stringify(body) },
      ...(signal ? { signal } : {}),
    });
  const saved = (turnId: string) => server.call(`${path}/${turnId}`, { as: session, headers: FROM_DEVICE });
  const history = () => db.collection<TurnDoc>('turns').find({ attemptId: doc._id }).toArray();
  return { server, turn, send, saved, history, session, path };
}

type Event = { event: string; data: ReturnType<typeof JSON.parse> };
/** Every event of a finished stream, with nothing left over that is neither an event nor a line that keeps it open. */
function eventsOf(text: string): Event[] {
  const parts = text.split('\n\n');
  expect(parts.pop()).toBe('');
  return parts.flatMap((part) => {
    if (part === ': keep') return [];
    const found = /^event: (\w+)\ndata: (.*)$/.exec(part);
    if (!found) throw new Error(`Not an event: ${part}`);
    return [{ event: found[1] ?? '', data: JSON.parse(found[2] ?? '') }];
  });
}
/** Reads a stream while it comes: until something was said, and then the rest. */
function follow(res: Response) {
  const reader = res.body?.getReader();
  const decoder = new TextDecoder();
  async function until(isEnough: (text: string) => boolean): Promise<string> {
    let text = '';
    while (reader && !isEnough(text)) {
      const { value, done } = await reader.read();
      if (done) break;
      text += decoder.decode(value, { stream: true });
    }
    return text;
  }
  return { until: (word: string) => until((text) => text.includes(word)), rest: () => until(() => false) };
}
/** A Patient who waits for us before he answers. */
function thinking(says = 'Hmm. Sit.') {
  let go = () => {};
  const waits = new Promise<void>((resolve) => {
    go = resolve;
  });
  const minds: Minds = {
    ...standIn(),
    async reply() {
      await waits;
      return says;
    },
  };
  return { minds, go };
}

describe('the stream of a turn (API 5.1)', () => {
  test(
    'sends "accepted", "cue" and "reply", each when it is so, and the reply only once it is saved',
    LIMIT,
    async () => {
      const { minds, go } = thinking('दादाजी\nसुनते हैं।');
      const { send, turn, history } = await visit(minds);
      const asked = turn('asked permission');
      const res = await send(asked);
      expect([res.status, res.headers.get('content-type')]).toEqual([200, 'text/event-stream; charset=utf-8']);
      expect(res.headers.get('cache-control')).toBe('no-store, no-transform');
      const read = follow(res);
      const early = await read.until('event: cue');
      // His body answers while he still thinks.
      expect(eventsOf(early)).toEqual([
        { event: 'accepted', data: { turnId: asked.turnId } },
        { event: 'cue', data: { cue: 'wary', description: BATH.text.en?.stages?.refusing?.cue, mood: 3 } },
      ]);
      expect(await history()).toEqual([]);
      go();
      const late = await read.rest();
      expect(eventsOf(late)).toEqual([
        {
          event: 'reply',
          data: {
            ended: null,
            closed: false,
            turn: expect.objectContaining({ n: 1, reply: { text: 'दादाजी\nसुनते हैं।', language: 'en' } }),
          },
        },
      ]);
      expect(await history()).toHaveLength(1);
    },
  );

  test('INV-01 an independent visit: nothing about events, numbers or scores is in the raw stream', LIMIT, async () => {
    const { send, turn, history } = await visit(standIn(), { kind: 'assigned', mode: 'independent' });
    const texts: string[] = [];
    for (const [n, text] of ['asked permission', 'acknowledged feeling', 'used force'].entries()) {
      const res = await send(turn(text, n));
      texts.push(await res.text());
    }
    // They did happen.
    const events = (await history()).flatMap((one) => one.events.map(({ event }) => event));
    expect(events).toEqual(['asked_permission', 'acknowledged_feeling', 'used_force']);
    const raw = texts.join('');
    expect(raw).not.toMatch(
      /asked_permission|acknowledged_feeling|used_force|events|moodChange|because|trust|distress|flower|garland|bloom|knot|criticalUnsafe|prepared|state|stage|fear/,
    );
    const names = eventsOf(raw).flatMap(({ data }) => Object.keys(data.turn ?? {}));
    expect(new Set(names)).toEqual(new Set(['turnId', 'n', 'at', 'cue', 'text', 'reply', 'nudge']));
  });

  test('cut after "cue": the page asks for the turn by its ID, and gets the saved reply once', LIMIT, async () => {
    const { minds, go } = thinking();
    const { send, turn, saved, history, server } = await visit(minds);
    const asked = turn('asked permission');
    const cut = new AbortController();
    const res = await send(asked, cut.signal);
    expect(await follow(res).until('event: cue')).toContain('event: accepted');
    cut.abort();
    expect([(await saved(asked.turnId)).status, (await saved(asked.turnId)).json().code]).toEqual([
      409,
      'TURN_IN_PROGRESS',
    ]);
    go();
    await expect.poll(async () => (await saved(asked.turnId)).status, { timeout: 5000 }).toBe(200);
    const answer = (await saved(asked.turnId)).json();
    expect(answer).toMatchObject({ turnId: asked.turnId, n: 1, reply: { text: 'Hmm. Sit.' } });
    // Sent again after all, it is told and not played again.
    const again = eventsOf(await (await send(asked)).text());
    expect(again.map(({ event }) => event)).toEqual(['accepted', 'cue', 'reply']);
    expect(again.at(-1)?.data.turn).toEqual(answer);
    expect(await history()).toHaveLength(1);
    // Nobody was there to hear it, and that is no fault of the server's.
    expect(server.lines.filter((line) => line.includes('"error"'))).toEqual([]);
  });

  test('he notices you sitting down within half a second, however slow the AI is', LIMIT, async () => {
    const { server, saved, history, session, path } = await visit(standIn({ delay: 60_000 }));
    const body = { turnId: newId(), n: 0, body: [{ event: 'came_to_level', source: 'button' }] };
    const from = performance.now();
    const res = await server.open(path, {
      ...{ method: 'POST', as: session, headers: FROM_DEVICE, body: JSON.stringify(body) },
    });
    const read = follow(res);
    const early = await read.until('event: cue');
    const took = performance.now() - from;
    const events = eventsOf(early + (await read.rest()));
    expect(took).toBeLessThan(500);
    expect(events.map(({ event }) => event)).toEqual(['accepted', 'cue', 'reply']);
    expect(events[2]?.data.turn).not.toHaveProperty('reply');
    expect((await saved(body.turnId)).status).toBe(200);
    expect(await history()).toHaveLength(1);
  });

  test('a line now and then keeps it open while he thinks, and none comes after the end', LIMIT, async () => {
    const { minds, go } = thinking();
    const { send, turn } = await visit(minds, {}, { keepAlive: 20 });
    const res = await send(turn('Hello'));
    const read = follow(res);
    const early = await read.until(': keep\n\n: keep\n\n');
    expect(early.match(/^: keep$/gm)?.length).toBeGreaterThanOrEqual(2);
    go();
    const late = await read.rest();
    expect(late.trimEnd().split('\n\n').at(-1)).toMatch(/^event: reply/);
  });
});

describe('errors of a stream', () => {
  const handlers: { -readonly [K in keyof Handlers]: Handlers[K] } = {};
  test('before the first event they are ordinary answers', LIMIT, async () => {
    const { send, turn } = await visit();
    const res = await send(turn('Hello', 4));
    expect([res.status, res.headers.get('content-type')]).toEqual([409, 'application/json; charset=utf-8']);
    expect(await res.json()).toMatchObject({ code: 'TURN_OUT_OF_ORDER', details: { n: 0 } });
  });

  test('after it they are its last event, in the one error format', LIMIT, async () => {
    const deaf: Minds = {
      ...standIn(),
      listen: async () => {
        throw new Error('429');
      },
    };
    const { send, turn, server } = await visit(deaf);
    const res = await send(turn('Hello'));
    const events = eventsOf(await res.text());
    expect(events.map(({ event }) => event)).toEqual(['accepted', 'error']);
    expect(events[1]?.data).toEqual({
      ...{ code: 'AI_BUSY', message: expect.any(String), retry: 'later' },
      requestId: res.headers.get('x-request-id'),
    });
    expect(server.lines.some((line) => line.includes('"code":"AI_BUSY"'))).toBe(true);
  });

  test(
    'the line that keeps it open stops for good: at the end, after an error, and when the browser goes away',
    LIMIT,
    async () => {
      const started = vi.spyOn(globalThis, 'setInterval');
      const stopped = vi.spyOn(globalThis, 'clearInterval');
      const deaf: Minds = { ...standIn(), listen: async () => Promise.reject(new Error('429')) };
      const { minds, go } = thinking();
      const KEEP = 4321; // Told apart from any other timer.
      const [good, bad, gone] = [
        await visit(standIn(), {}, { keepAlive: KEEP }),
        await visit(deaf, {}, { keepAlive: KEEP }),
        await visit(minds, {}, { keepAlive: KEEP }),
      ];
      expect(await (await good.send(good.turn('Hello'))).text()).toContain('event: reply');
      expect(await (await bad.send(bad.turn('Hello'))).text()).toContain('event: error');
      const cut = new AbortController();
      await follow(await gone.send(gone.turn('Hello'), cut.signal)).until('event: cue');
      cut.abort();
      const timers = started.mock.results
        .filter((_, i) => started.mock.calls[i]?.[1] === KEEP)
        .map(({ value }) => value);
      expect(timers).toHaveLength(3);
      const isStopped = (timer: unknown) => stopped.mock.calls.some(([one]) => one === timer);
      await expect.poll(() => timers.every(isStopped), { timeout: 5000 }).toBe(true);
      go();
      vi.restoreAllMocks();
    },
  );

  test('no line is kept going for a browser that left before the first event', LIMIT, async () => {
    const started = vi.spyOn(globalThis, 'setInterval');
    let done: Promise<void> | undefined;
    const arrived = new Promise<void>((resolve) => {
      done = new Promise<void>((finished) => {
        handlers['attempts.turn'] = async ({ body, stream }) => {
          resolve();
          await new Promise((later) => setTimeout(later, 150));
          stream.send('accepted', { turnId: body.turnId });
          finished();
        };
      });
    });
    const KEEP = 4322;
    const { send, turn, server } = await visit(standIn(), {}, { handlers, keepAlive: KEEP });
    const cut = new AbortController();
    const res = send(turn('Hello'), cut.signal).catch(() => undefined);
    await arrived;
    cut.abort();
    await res;
    await done;
    expect(started.mock.calls.filter(([, time]) => time === KEEP)).toEqual([]);
    expect(server.lines.filter((line) => line.includes('"error"'))).toEqual([]);
    vi.restoreAllMocks();
  });

  test('a field that the contract does not name reaches no browser', LIMIT, async () => {
    const handlers: Handlers = {
      'attempts.turn': async ({ body, stream }) => {
        stream.send('accepted', { turnId: body.turnId });
        stream.send('cue', { cue: 'wary', description: 'x', mood: 3, trust: 7 } as never);
      },
    };
    const { send, turn } = await visit(standIn(), {}, { handlers });
    const text = await (await send(turn('Hello'))).text();
    expect(eventsOf(text).map(({ event, data }) => [event, data.code])).toEqual([
      ['accepted', undefined],
      ['error', 'INTERNAL'],
    ]);
    expect(text).not.toContain('trust');
  });
});
