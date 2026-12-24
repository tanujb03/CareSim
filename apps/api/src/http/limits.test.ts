import { type LimitGroup, RATE_LIMITS, ROUTES } from '@caresim/contracts';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { setNow } from '../clock.ts';
import { newId } from '../ids.ts';
import { EDGE, testDatabase, testServer } from '../test/server.ts';
import { ApiError } from './errors.ts';
import { createLimiter, type LimitDoc, memoryCounts, savedCounts } from './limits.ts';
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

const groups = (Object.keys(RATE_LIMITS) as LimitGroup[]).filter((group) => group !== 'none');

describe.each(groups)('the rate group %s', (group) => {
  test('stops at its number, says how long to wait, and opens again after that', async () => {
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
  await limiter.wasWrong('signin', 'NOT_FOUND', { address: '1.1.1.1' });
  for (let n = 0; n < 60; n++) await limiter.wasWrong('signin', 'BAD_CREDENTIALS', { address: '1.1.1.1' });
  expect(await go(200)).toBe('RATE_LIMITED 600');
  expect(await code(limiter.count('signin', ['address'], { address: '2.2.2.2' }))).toBe('ok');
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

  test('ten tries a minute for one login, and an address is believed only with the secret of the web app', async () => {
    const server = await testServer({ handlers });
    const send = (n: number, visitor: string, edge: string) =>
      server.call(ROUTES['auth.signIn'].path, {
        method: 'POST',
        body: JSON.stringify({ login: `SHAKTI-${String(n).padStart(4, '0')}`, secret: '123456' }),
        headers: { 'x-caresim-visitor': visitor, 'x-caresim-edge': edge },
      });
    for (let i = 0; i < 10; i++) expect((await send(1, '9.9.9.9', EDGE)).status).toBe(401);
    expect((await send(1, '9.9.9.9', EDGE)).status).toBe(429);
    // A new made-up address each time changes nothing without the secret: all count as one.
    for (let i = 0; i < 60; i++) expect((await send(100 + i, `5.5.5.${i}`, 'forged')).status).toBe(401);
    expect((await send(999, '5.5.5.99', 'forged')).status).toBe(429);
    expect((await send(999, '8.8.8.8', EDGE)).status).toBe(401);
    await server.close();
  });
});
