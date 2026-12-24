import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { migrate } from './data/migrations.ts';
import { scoped } from './data/repository.ts';
import { createScopes } from './data/scope.ts';
import { createHandlers } from './handlers.ts';
import type { Handlers } from './http/router.ts';
import { leaksOf, ROUTES_WITH_ID } from './test/isolation.ts';
import { type TestServer, testDatabase, testServer } from './test/server.ts';

const { db, close } = await testDatabase();
const built = createHandlers(db);
const ready = ROUTES_WITH_ID.filter((id) => id in built);
const waiting = ROUTES_WITH_ID.filter((id) => !(id in built));

beforeAll(() => migrate(db));
afterAll(() => close());

const leaksWith = async (handlers: Handlers, id: (typeof ROUTES_WITH_ID)[number]) => {
  const server: TestServer = await testServer({ handlers });
  try {
    return await leaksOf(id, server, db);
  } finally {
    await server.close();
  }
};

test('INV-09: every route that takes an ID is tested or waiting', () => {
  console.log(`Isolation: ${ready.length} routes tested, ${waiting.length} waiting to be built.\n${waiting.join(' ')}`);
  // 72 paths of the list hold a ":". Three are left out: a purpose, and two for things all centres share.
  expect(ROUTES_WITH_ID).toHaveLength(69);
  expect(ready.length + waiting.length).toBe(69);
});

for (const id of ready) {
  test(`INV-09: ${id} says nothing about another centre`, async () => expect(await leaksWith(built, id)).toEqual([]));
}

// The test must be able to fail. These small routes stand in for real ones, until every kind is built.
describe('INV-09: the isolation test itself', () => {
  const scopes = createScopes(db);
  const [goals, batches, attempts] = [scoped(db, 'goals'), scoped(db, 'batches'), scoped(db, 'attempts')];
  const goalView = { text: { en: 'Goal' }, criterionIds: [], active: true, addedByCentre: true as const };
  const batchView = (id: string) => {
    const framework = { id, code: 'Q6002', version: '1' };
    return {
      id,
      rev: 0,
      name: 'Batch',
      framework,
      trainers: [],
      memberCount: 0,
      status: 'active' as const,
      members: [],
    };
  };
  const sound = {
    'goals.update': async ({ session, params, body, audit }) => {
      const { _id, rev } = await goals.edit(scopes.centre(session), params.id, body.rev, { active: false });
      audit.nothingChanged();
      return { ...goalView, id: _id, rev };
    },
    'batches.get': async ({ session, params }) => {
      return batchView((await batches.get(await scopes.batch(session), params.id))._id);
    },
    'signals.get': async ({ session, params }) => {
      await attempts.get(await scopes.attempt(session, params.id), params.id);
      return { items: [] };
    },
  } satisfies Handlers;

  test.each(['goals.update', 'batches.get', 'signals.get'] as const)('%s passes when it is limited', async (id) =>
    expect(await leaksWith(sound, id)).toEqual([]),
  );

  test('a centre check that is gone is caught', async () => {
    const open: Handlers = {
      'goals.update': async ({ params, audit }) => {
        audit.nothingChanged();
        await db.collection<{ _id: string }>('goals').updateOne({ _id: params.id }, { $set: { active: false } });
        return { ...goalView, id: params.id, rev: 1 };
      },
      'batches.get': async ({ params }) => batchView(params.id),
    };
    const leaks = await leaksWith(open, 'goals.update');
    expect(leaks).toContain('goals.update as trainer: 200 , not NOT_FOUND');
    expect(leaks).toContain('goals.update: something of the other centre changed');
    expect(await leaksWith(open, 'batches.get')).toContain('batches.get as manager: 200 , not NOT_FOUND');
  });

  test('"forbidden" in place of "not found" is caught, and so is a route that finds nothing', async () => {
    const { ApiError } = await import('./http/errors.ts');
    const refuse = (code: 'FORBIDDEN' | 'NOT_FOUND') => async () => {
      throw new ApiError(code);
    };
    expect(await leaksWith({ 'batches.get': refuse('FORBIDDEN') }, 'batches.get')).toContain(
      'batches.get as trainer: 403 FORBIDDEN, not NOT_FOUND',
    );
    expect(await leaksWith({ 'batches.get': refuse('NOT_FOUND') }, 'batches.get')).toEqual([
      'batches.get: does not work for its own centre either, so this proves nothing',
    ]);
  });

  test('a new kind of route cannot pass without an item to try', async () => {
    const [problem] = await leaksWith({ 'people.get': async () => ({}) as never }, 'people.get');
    expect(problem).toBe('people.get: add an item for "people" to ITEMS');
  });
});
