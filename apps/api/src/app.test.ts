import { request } from 'node:http';
import { ROUTE_IDS, ROUTES } from '@caresim/contracts';
import { MongoClient, MongoServerError } from 'mongodb';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { Handlers } from './http/router.ts';
import type { Session } from './http/session.ts';
import { newId } from './ids.ts';
import { platformRoutes } from './modules/platform/routes.ts';
import { EDGE, testDatabase, testServer } from './test/server.ts';

const SECRET_WORDS = 'dadaji-ne-dawai-nahi-li';
const trainer: Session = { userId: newId(), roles: ['trainer'], centreId: newId() };
const goal = { id: newId(), rev: 0, text: { en: 'x' }, criterionIds: [], active: true, addedByCentre: true as const };

const handlers: Handlers = {
  'goals.create': async ({ body, audit }) => {
    audit.nothingChanged();
    return { ...goal, id: body.id, text: body.text };
  },
  'goals.list': async () => {
    // As the database does: its message repeats the value.
    throw new MongoServerError({ message: `E11000 duplicate key { text: "${SECRET_WORDS}\n    at ${SECRET_WORDS}" }` });
  },
  'me.get': async () => ({ ...goal, hidden: SECRET_WORDS }) as never,
  'auth.signOut': async () => undefined,
};
let server: Awaited<ReturnType<typeof testServer>>;
beforeAll(async () => {
  server = await testServer({ handlers });
});
afterAll(() => server.close());

const GOALS = '/api/v1/goals';
const post = (body: string, extra = {}) => server.call(GOALS, { method: 'POST', body, as: trainer, ...extra });
const newGoal = (more = {}) =>
  JSON.stringify({ id: newId(), text: { en: SECRET_WORDS }, criterionIds: [newId()], ...more });

describe('answers', () => {
  test('a checked request reaches its handler', async () => {
    const res = await post(newGoal());
    expect(res.status).toBe(201);
    expect(res.json().text.en).toBe(SECRET_WORDS);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.has('x-powered-by')).toBe(false);
  });

  test('204 has no body', async () => {
    const res = await server.call('/api/v1/auth/sign-out', { method: 'POST', as: trainer });
    expect([res.status, res.text]).toEqual([204, '']);
  });

  test('wrong input names each field, in the one error format', async () => {
    const res = await post(JSON.stringify({ id: 'x', text: { en: 'a' }, criterionIds: [], extra: 1 }));
    const answer = res.json();
    expect(res.status).toBe(400);
    expect(Object.keys(answer).sort()).toEqual(['code', 'details', 'message', 'requestId', 'retry']);
    expect(answer.requestId).toBe(res.headers.get('x-request-id'));
    expect(answer.details.fields.map((f: { field: string }) => f.field)).toContain('id');
  });

  test.each([['{'], [''], ['"\\ud800'], ['[]']])('a body that is not right is refused: %s', async (body) =>
    expect((await post(body)).json().code).toBe('VALIDATION_FAILED'),
  );

  test('a body or a query that the route does not take is refused', async () => {
    const out = await server.call('/api/v1/auth/sign-out', { method: 'POST', body: '{"a":1}', as: trainer });
    expect(out.status).toBe(400);
    expect((await server.call(`${GOALS}?x=1`, { as: trainer })).status).toBe(400);
  });

  test('too large is refused', async () => {
    const res = await post(newGoal({ text: { en: 'a'.repeat(100 * 1024) } }));
    expect([res.status, res.json().code]).toEqual([413, 'PAYLOAD_TOO_LARGE']);
  });

  test('a field that the contract does not name never leaves the server', async () => {
    const res = await server.call('/api/v1/me', { as: trainer });
    expect([res.status, res.json().code]).toEqual([500, 'INTERNAL']);
    expect(res.text).not.toContain(SECRET_WORDS);
  });

  test("another service's refusal is our fault, not the caller's", async () => {
    const own = await testServer({
      handlers: { 'me.get': () => Promise.reject(Object.assign(new Error('no key'), { status: 401 })) },
    });
    expect((await own.call('/api/v1/me', { as: trainer })).json().code).toBe('INTERNAL');
    expect(own.lines.join('')).toContain('"error":');
    await own.close();
    expect((await server.call('/api/v1/people/%zz', { as: trainer })).status).toBe(404);
    const zipped = await post(newGoal(), { headers: { 'content-encoding': 'gzip' } });
    expect(zipped.json().code).toBe('VALIDATION_FAILED');
  });

  test('nobody, the wrong role, and a guest on a closed route', async () => {
    expect((await post(newGoal(), { as: undefined })).json().code).toBe('UNAUTHENTICATED');
    expect((await post(newGoal(), { as: { ...trainer, roles: ['trainee'] } })).json().code).toBe('FORBIDDEN');
    const guests = await testServer({
      handlers: { 'me.changeSecret': async ({ audit }) => audit.nothingChanged() as undefined },
    });
    const change = { method: 'POST', body: JSON.stringify({ current: '123456', next: '654321' }) };
    const path = ROUTES['me.changeSecret'].path;
    expect((await guests.call(path, { ...change, as: { ...trainer, guestVisit: newId() } })).status).toBe(403);
    expect((await guests.call(path, { ...change, as: { userId: newId(), roles: [] } })).status).toBe(204);
    await guests.close();
  });
});

describe('calls that skip the web app', () => {
  test('without its secret nothing is told, except that the server is alive', async () => {
    const own = await testServer({ handlers: { ...handlers, 'health.live': async () => ({ ok: true }) } });
    for (const edge of ['', 'wrong', EDGE.toUpperCase(), `${EDGE}x`]) {
      const headers = { 'x-caresim-edge': edge, 'x-caresim-visitor': '1.2.3.4' };
      for (const path of [GOALS, '/api/v1/me', '/api/v1/auth/sign-in', '/api/v1/nowhere', '/', '/health/x']) {
        const res = await own.call(path, { as: trainer, headers });
        expect([path, res.status, res.json().code]).toEqual([path, 403, 'EDGE_REQUIRED']);
      }
      expect((await own.call('/health', { headers })).status).toBe(200);
    }
    await own.close();
  });
});

describe('request IDs', () => {
  test('one that a program made is kept, anything else is replaced', async () => {
    const mine = newId();
    expect((await post(newGoal(), { headers: { 'x-request-id': mine } })).headers.get('x-request-id')).toBe(mine);
    const replaced = await post(newGoal(), { headers: { 'x-request-id': SECRET_WORDS } });
    expect(replaced.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('the log', () => {
  test('nothing a person sent is ever in it', async () => {
    const own = await testServer({ handlers });
    const send = (path: string, init = {}) => own.call(path, { as: trainer, ...init });
    await send(GOALS, { method: 'POST', body: newGoal() });
    await send(GOALS, { method: 'POST', body: newGoal({ [SECRET_WORDS]: SECRET_WORDS }) });
    await send(GOALS, { method: 'POST', body: `{"${SECRET_WORDS}` });
    await send(GOALS, { method: 'POST', body: SECRET_WORDS.repeat(10_000) });
    await send(GOALS);
    await send('/api/v1/me');
    await send(`${GOALS}?q=${SECRET_WORDS}`);
    await send(`/${SECRET_WORDS}`, { headers: { 'x-request-id': SECRET_WORDS, cookie: SECRET_WORDS } });
    await send(`/api/v1/goals/%${SECRET_WORDS}`);
    await own.close();
    const log = own.lines.join('');
    expect(own.lines.filter((l) => l.includes('"route"'))).toHaveLength(9);
    expect(log).toContain('"route":"goals.create","roles":["trainer"]');
    expect(log).toContain('MongoServerError');
    expect(log).toContain('app.test.ts'); // Where it broke is still there.
    expect(log).not.toContain('dadaji');
  });
});

describe('the route list', () => {
  const statuses = async (showMissing: boolean) => {
    const own = await testServer({ handlers: {}, showMissing });
    const found = new Set<number>();
    for (const id of ROUTE_IDS) found.add((await own.call(ROUTES[id].path, { method: ROUTES[id].method })).status);
    const nowhere = await own.call('/api/v1/nowhere');
    const missing = await own.call('/api/v1/goals');
    await own.close();
    return { found: [...found], nowhere, missing };
  };

  test('in development, a route that is not built says so', async () => {
    const { found, missing } = await statuses(true);
    expect(found).toEqual([501]);
    expect(missing.json()).toEqual({ notBuilt: 'goals.list' });
  });

  test('when live, it looks like an address that does not exist', async () => {
    const { found, nowhere, missing } = await statuses(false);
    expect(found).toEqual([404]);
    expect({ ...missing.json(), requestId: '' }).toEqual({ ...nowhere.json(), requestId: '' });
  });
});

describe('health', () => {
  test('alive and ready', async () => {
    const { db, close } = await testDatabase();
    const own = await testServer({ handlers: platformRoutes(db) });
    for (const path of ['/health', '/ready']) {
      const res = await own.call(path);
      expect([res.status, res.json()]).toEqual([200, { ok: true }]);
    }
    await own.close();
    await close();
  });

  test('without a database: alive, but not ready', async () => {
    const client = new MongoClient('mongodb://127.0.0.1:1', { serverSelectionTimeoutMS: 200 });
    const own = await testServer({ handlers: platformRoutes(client.db('x')) });
    expect((await own.call('/health')).status).toBe(200);
    const res = await own.call('/ready');
    expect([res.status, res.json().code, res.json().retry]).toEqual([503, 'DB_UNAVAILABLE', 'later']);
    await own.close();
    await client.close();
  });
});

test('a caller who hangs up in the middle does not hurt the server', async () => {
  const own = await testServer({ handlers });
  const { port } = new URL(own.address);
  await new Promise<void>((resolve) => {
    const req = request({ port, path: GOALS, method: 'POST', headers: { 'content-length': 100 } });
    req.on('error', () => undefined).on('close', () => resolve());
    req.write('{');
    setTimeout(() => req.destroy(), 50);
  });
  expect((await own.call('/nowhere')).status).toBe(404);
  await own.close();
});

test('an error speaks the language of whoever is signed in, with a mark until that language is translated', async () => {
  const findSession = async () => ({
    session: { userId: newId(), roles: ['trainee' as const] },
    signIn: { id: newId(), antiForgery: 'x', language: 'mr' as const },
  });
  const said = async (options: object) => {
    const server = await testServer({ handlers: {}, ...options });
    const { message } = (await server.call('/api/v1/no-such-place')).json();
    const { message: refused } = (await server.call('/api/v1/people')).json();
    await server.close();
    return [message, refused];
  };
  const people = async () => ({ items: [] });
  expect(await said({ handlers: { 'people.list': people } })).toEqual([
    'We could not find this. It may have been removed.',
    'Your sign-in has ended. Sign in again.',
  ]);
  const [, refused] = await said({ handlers: { 'people.list': people }, findSession });
  expect(refused).toBe('[EN] Your role does not include this.');
});
