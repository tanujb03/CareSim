import { type ClientSession, type Db, type MongoClient, MongoError, type ServerSessionId } from 'mongodb';
import { afterAll, afterEach, beforeAll, describe, expect, inject, test } from 'vitest';
import { toApiError } from '../http/errors.ts';
import type { Handlers } from '../http/router.ts';
import type { Session } from '../http/session.ts';
import { newId } from '../ids.ts';
import { platformRoutes } from '../modules/platform/routes.ts';
import { type TestServer, testServer } from '../test/server.ts';
import { silentDatabase } from '../test/silent.ts';
import { connectTo, PATIENCE } from './connect.ts';
import { together } from './repository.ts';

/** In place of the real five seconds. */
const SHORT = 400;
const LIMIT = { timeout: 20_000 };

let door: Awaited<ReturnType<typeof silentDatabase>>;
let client: MongoClient;
let db: Db;
let server: TestServer;
/** Shuts the door in the middle of a transaction, once. */
let inTheMiddle: 'before a write' | 'before the commit' | undefined;
let runs = 0;
let cutOff: ServerSessionId | undefined;
/** Not through the door. */
let direct: MongoClient;

type Thing = { _id: string };
const things = () => db.collection<Thing>('things');
const trainer: Session = { userId: newId(), roles: ['trainer'], centreId: newId() };
const save = (_id: string, session?: ClientSession) =>
  things().updateOne({ _id }, { $setOnInsert: { _id } }, { upsert: true, ...(session ? { session } : {}) });

beforeAll(async () => {
  door = await silentDatabase();
  direct = connectTo(inject('mongoUri'));
  client = connectTo(door.uri, SHORT);
  db = client.db(`test-${newId()}`);
  const handlers: Handlers = {
    ...platformRoutes(db),
    'goals.list': async () => ({ items: await things().find({ _id: 'nothing' }).toArray() }) as never,
    'goals.create': async ({ body, audit }) => {
      audit.nothingChanged();
      await together(client, async (session) => {
        runs += 1;
        const now = inTheMiddle;
        inTheMiddle = undefined;
        if (now) cutOff = session.id;
        await save(`${body.id}-1`, session);
        if (now === 'before a write') door.shut();
        await save(`${body.id}-2`, session);
        if (now === 'before the commit') door.shut();
      });
      return { ...body, rev: 0, active: true, addedByCentre: true };
    },
  };
  server = await testServer({ handlers });
}, 20_000);
afterEach(async () => {
  door.open({ hearing: true });
  inTheMiddle = undefined;
  runs = 0;
});
afterAll(async () => {
  await server.close();
  await client.close();
  await door.close();
  await direct.db(db.databaseName).dropDatabase();
  await direct.close();
}, 20_000);

async function timed(path: string, body?: string) {
  const from = performance.now();
  const sent = body === undefined ? {} : { method: 'POST', body };
  const res = await server.call(path, { as: trainer, ...sent });
  return { said: res.status < 400 ? res.status : res.json(), ms: performance.now() - from };
}
const ready = () => timed('/ready');
const read = () => timed('/api/v1/goals');
const write = (id: string) =>
  timed('/api/v1/goals', JSON.stringify({ id, text: { en: 'x' }, criterionIds: [newId()] }));
const AWAY = expect.objectContaining({ code: 'DB_UNAVAILABLE', retry: 'later' });
const savedOf = async (id: string) =>
  (
    await things()
      .find({ _id: { $regex: `^${id}` } })
      .toArray()
  ).length;
/** Nobody restarts anything: only time passes. */
async function wellAgain() {
  await expect.poll(async () => (await ready()).said, { timeout: 8000, interval: 100 }).toBe(200);
  await expect.poll(async () => (await read()).said, { timeout: 8000, interval: 100 }).toBe(200);
}

describe('a database that takes every call and never answers', () => {
  test.for([
    ['and then hears what was said meanwhile', true],
    ['and then hears only new calls', false],
  ] as const)('"/ready" says so within 3 seconds, %s, and is well by itself', LIMIT, async ([, hearing]) => {
    await wellAgain();
    door.shut();
    // The first finds an open connection, the next ones do not.
    for (let i = 0; i < 3; i++) {
      const { said, ms } = await ready();
      expect(said).toEqual(AWAY);
      expect(ms).toBeLessThan(3000);
    }
    door.open({ hearing });
    await wellAgain();
  });

  test('"/ready" keeps its 3 seconds also with the patience of the live server', LIMIT, async () => {
    const own = connectTo(door.uri);
    expect(own.options.socketTimeoutMS).toBe(PATIENCE);
    const live = await testServer({ handlers: platformRoutes(own.db('x')) });
    expect((await live.call('/ready')).status).toBe(200);
    door.shut();
    const from = performance.now();
    const all = await Promise.all(Array.from({ length: 5 }, () => live.call('/ready')));
    expect(performance.now() - from).toBeLessThan(3000);
    expect(all.map((res) => res.json().code)).toEqual(Array(5).fill('DB_UNAVAILABLE'));
    door.open({ hearing: true });
    expect((await live.call('/ready')).status).toBe(200);
    await live.close();
    await own.close();
  });

  test('a page and a change get the answer of section 19, not an endless wait', LIMIT, async () => {
    await wellAgain();
    door.shut();
    const id = newId();
    for (const { said, ms } of await Promise.all([read(), read(), write(id)])) {
      expect(said).toEqual(AWAY);
      expect(ms).toBeLessThan(8 * SHORT);
    }
    door.open({ hearing: false });
    await wellAgain();
    expect(await savedOf(id)).toBe(0);
  });

  test.for([
    ['before a write', true],
    ['before a write', false],
    ['before the commit', true],
    ['before the commit', false],
  ] as const)(
    'silent %s (heard later: %s): the change ends in time, and the same one sent again is saved once and whole',
    LIMIT,
    async ([when, hearing]) => {
      await wellAgain();
      const id = newId();
      // A connection that died in silence may be used once more, so somebody may have to press twice.
      const again = () => expect.poll(async () => (await write(id)).said, { timeout: 8000, interval: 100 }).toBe(201);
      inTheMiddle = when;
      const { said, ms } = await write(id);
      expect(said).toEqual(AWAY);
      expect(ms).toBeLessThan(8 * SHORT);
      expect(runs).toBe(1);
      door.open({ hearing });
      // MongoDB may never hear that this change was given up, and then holds what it touched. It lets go by itself
      // after 60 to 90 seconds (78 were measured). A test cannot wait for that, so here it is told to.
      await direct.db('admin').command({ killSessions: [cutOff] });
      await again();
      await again();
      expect(await savedOf(id)).toBe(2);
    },
  );
});

test('nobody waits for ever for a free connection', LIMIT, async () => {
  const narrow = connectTo(inject('mongoUri'), SHORT, { maxPoolSize: 1 });
  const slow = narrow.db(db.databaseName).collection<Thing>('slow');
  await slow.insertOne({ _id: 'one' });
  const ask = () =>
    slow.findOne({ $where: 'sleep(250) || true' }).then(
      () => 'answered',
      (error: unknown) => toApiError(error).code,
    );
  const said = await Promise.all(Array.from({ length: 6 }, ask));
  expect([...new Set(said)].sort()).toEqual(['DB_UNAVAILABLE', 'answered']);
  await narrow.close();
});

describe('a commit whose answer never came', () => {
  /** Nothing but the end of a transaction, which fails as often as we say. */
  const failing = (times: number) => {
    let asked = 0;
    const session = {
      withTransaction: (work: () => Promise<unknown>) => work(),
      commitTransaction: async () => {
        asked += 1;
        await new Promise((later) => setTimeout(later, 10));
        if (asked > times) return;
        const error = new MongoError('no answer');
        error.addErrorLabel('UnknownTransactionCommitResult');
        throw error;
      },
    };
    const fake = {
      options: { socketTimeoutMS: SHORT },
      withSession: (work: (one: unknown) => Promise<unknown>) => work(session),
    };
    return { client: fake as unknown as MongoClient, asked: () => asked };
  };

  test('is asked for again, without doing the work again', LIMIT, async () => {
    const { client: fake, asked } = failing(2);
    let worked = 0;
    expect(await together(fake, async () => ++worked)).toBe(1);
    expect([worked, asked()]).toEqual([1, 3]);
  });

  test('but not for ever', LIMIT, async () => {
    const from = performance.now();
    await expect(together(failing(Number.POSITIVE_INFINITY).client, async () => 1)).rejects.toThrow('no answer');
    expect(performance.now() - from).toBeLessThan(4 * SHORT);
  });
});
