import { type LimitGroup, RATE_LIMITS, ROUTES } from '@caresim/contracts';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { setNow } from '../clock.ts';
import { newId } from '../ids.ts';
import { testDatabase, testServer } from '../test/server.ts';
import { ApiError } from './errors.ts';
import {
  type Count,
  createLimiter,
  createWatch,
  type LimitDoc,
  memoryCounts,
  networkOf,
  savedCounts,
} from './limits.ts';
import type { Handlers } from './router.ts';
import type { Session } from './session.ts';

let database: Awaited<ReturnType<typeof testDatabase>>;
beforeAll(async () => {
  database = await testDatabase();
});
afterAll(() => database.close());
afterEach(() => setNow());

const START = new Date('2026-12-24T10:00:00Z');
const later = (seconds: number) => setNow(new Date(START.getTime() + seconds * 1000));
const saved = () => savedCounts(database.db.collection<LimitDoc>(`limits-${newId()}`));
const code = (promise: Promise<unknown>) =>
  promise.then(
    () => 'ok',
    (error: unknown) => (error instanceof ApiError ? `${error.code} ${error.retryAfter}` : 'broken'),
  );

test('a wrong try that ends while the next one reads the count is not forgotten', async () => {
  const watch = createWatch(['BAD_CREDENTIALS']);
  const until = new Date(START.getTime() + 60_000);
  let count = 0;
  let looked = 0;
  const one = (read: () => Promise<Count>) => ({
    ...{ key: 'login', max: 1, read, refusal: () => new ApiError('SIGN_IN_LOCKED') },
    add: async () => void count++,
  });
  const guess = (wait: Promise<void>) => async () => {
    looked++;
    await wait;
    throw new ApiError('BAD_CREDENTIALS');
  };
  const [firstMayEnd, readMayEnd] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  const first = code(watch([one(async () => ({ count, until }))], guess(firstMayEnd.promise)));
  const slowRead = async () => {
    const seen = count; // Before the first one is counted, and answered only after it has ended.
    await readMayEnd.promise;
    return { count: seen, until };
  };
  const second = code(watch([one(slowRead)], guess(Promise.resolve())));
  firstMayEnd.resolve();
  expect(await first).toBe('BAD_CREDENTIALS undefined');
  readMayEnd.resolve();
  expect(await second).toBe('RATE_LIMITED 1');
  expect([count, looked]).toEqual([1, 1]);
});

const groups = (Object.keys(RATE_LIMITS) as LimitGroup[]).filter((group) => group !== 'none');

describe.each(groups)('the rate group %s', (group) => {
  // The largest groups take some seconds when all tests run at once.
  test('stops at its number, says how long to wait, and opens again after that', { timeout: 15_000 }, async () => {
    const counts = saved();
    const limiter = createLimiter(memoryCounts(), counts, 'k');
    const [window] = RATE_LIMITS[group];
    if (!window) throw new Error('no window');
    const who = { address: '1.1.1.1', userId: 'me', login: 'SHAKTI-0417' };
    const go = () => code(limiter.count(group, ['caller', 'address', 'login'], who));
    later(0);
    // One after another: the number must be exact.
    for (let i = 0; i < window.max; i++) expect(await go()).toBe('ok');
    later(window.seconds - 10);
    const refused = group === 'demo' ? 'DEMO_LIMIT' : 'RATE_LIMITED';
    expect(await go()).toBe(`${refused} 10`);
    later(window.seconds);
    expect(await go()).toBe('ok');
  });
});

test('wrong tries are counted for the address, right ones are not', async () => {
  const limiter = createLimiter(memoryCounts(), saved(), 'k');
  const go = (n: number) =>
    code(limiter.count('signin', ['caller', 'address', 'login'], { address: '1.1.1.1', login: `A-${n}` }));
  later(0);
  for (let n = 0; n < 100; n++) expect(await go(n)).toBe('ok');
  const answer = (address: string, error?: 'NOT_FOUND' | 'BAD_CREDENTIALS') =>
    code(
      limiter.tryOut('signin', { address }, async () => {
        if (error) throw new ApiError(error);
      }),
    );
  await answer('1.1.1.1', 'NOT_FOUND');
  for (let n = 0; n < 60; n++) expect(await answer('1.1.1.1', 'BAD_CREDENTIALS')).toContain('BAD_CREDENTIALS');
  expect(await answer('1.1.1.1')).toBe('RATE_LIMITED 600');
  expect(await answer('2.2.2.2')).toBe('ok');
});

test('150 wrong tries at once: only 60 are looked at, and a class signing in together gets in', async () => {
  const limiter = createLimiter(memoryCounts(), saved(), 'k');
  const slowly = () => new Promise((resolve) => setTimeout(resolve, 20));
  let looked = 0;
  const guess = async () => {
    looked++;
    await slowly();
    throw new ApiError('BAD_CREDENTIALS');
  };
  const all = await Promise.all(
    Array.from({ length: 150 }, () => code(limiter.tryOut('signin', { address: 'thief' }, guess))),
  );
  expect(looked).toBe(60);
  expect(all.filter((c) => c.startsWith('RATE_LIMITED'))).toHaveLength(90);
  for (let round = 0; round < 5; round++) {
    const entered = Array.from({ length: 25 }, () => code(limiter.tryOut('signin', { address: 'class' }, slowly)));
    expect(new Set(await Promise.all(entered))).toEqual(new Set(['ok']));
  }
});

test('a day limit survives a restart, and fifty requests at once are all counted', async () => {
  const counts = saved();
  later(0);
  await Promise.all(Array.from({ length: 50 }, () => counts.add('export/caller', 'me', 86_400)));
  later(3600);
  expect((await counts.read('export/caller', 'me'))?.count).toBe(50);
  const afterRestart = createLimiter(memoryCounts(), counts, 'k');
  expect(await code(afterRestart.count('export', ['caller'], { address: 'x', userId: 'me' }))).toBe('ok');
});

test('the counts hold no address, person or login', async () => {
  const limits = database.db.collection<LimitDoc>('plain');
  const limiter = createLimiter(memoryCounts(), savedCounts(limits), 'k');
  await limiter.count('demo', ['address'], { address: '203.0.113.9' });
  await limiter.count('export', ['caller'], { address: '203.0.113.9', userId: 'user-77' });
  const all = JSON.stringify(await limits.find().toArray());
  expect(all).toContain('demo/address');
  expect(all).not.toMatch(/203\.0\.113\.9|user-77/);
});

test.each([
  ['203.0.113.9', '203.0.113.9'],
  ['::ffff:203.0.113.9', '203.0.113.9'],
  ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2'],
  ['2001:0DB8:1:2::9', '2001:db8:1:2'],
  ['2001:db8::9', '2001:db8:0:0'],
  ['::1', '0:0:0:0'],
  ['unknown', 'unknown'],
])('%s counts as %s', (address, network) => expect(networkOf(address)).toBe(network));

test('one line with many IPv6 addresses has one count', async () => {
  const limiter = createLimiter(memoryCounts(), saved(), 'k');
  const go = (n: number, half = '2001:db8:1:2') =>
    code(limiter.count('demo', ['address'], { address: `${half}::${n}` }));
  for (let n = 1; n <= 30; n++) expect(await go(n)).toBe('ok');
  expect(await go(31)).toContain('DEMO_LIMIT');
  expect(await go(31, '2001:db8:1:3')).toBe('ok');
});

describe('over HTTP', () => {
  const me: Session = { userId: newId(), roles: ['trainee'], centreId: newId() };
  const handlers: Handlers = {
    'notifications.read': async () => ({ unread: 0 }),
    'auth.signIn': async () => {
      throw new ApiError('BAD_CREDENTIALS');
    },
  };

  test('the limit named in the route list applies, for each person apart', async () => {
    const server = await testServer({ handlers });
    const send = (as: Session) =>
      server.call(ROUTES['notifications.read'].path, { method: 'POST', body: '{"all":true}', as });
    for (let i = 0; i < 60; i++) expect((await send(me)).status).toBe(200);
    const refused = await send(me);
    expect([refused.status, refused.json().code, refused.json().retry]).toEqual([429, 'RATE_LIMITED', 'later']);
    expect(Number(refused.headers.get('retry-after'))).toBeGreaterThan(0);
    expect((await send({ ...me, userId: newId() })).status).toBe(200);
    await server.close();
  });

  test('ten tries a minute for one login, and 60 wrong ones for the address the web app reports', async () => {
    const server = await testServer({ handlers });
    const send = (n: number, visitor: string) =>
      server.call(ROUTES['auth.signIn'].path, {
        method: 'POST',
        body: JSON.stringify({ login: `SHAKTI-${String(n).padStart(4, '0')}`, secret: '123456' }),
        headers: { 'x-caresim-visitor': visitor },
      });
    for (let i = 0; i < 10; i++) expect((await send(1, '9.9.9.9')).status).toBe(401);
    expect((await send(1, '9.9.9.9')).status).toBe(429);
    for (let i = 0; i < 50; i++) expect((await send(100 + i, '9.9.9.9')).status).toBe(401);
    expect((await send(999, '9.9.9.9')).status).toBe(429);
    expect((await send(999, '8.8.8.8')).status).toBe(401);
    await server.close();
  });
});
