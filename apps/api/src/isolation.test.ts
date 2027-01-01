import type { RouteId } from '@caresim/contracts';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { migrate } from './data/migrations.ts';
import { scoped } from './data/repository.ts';
import { createScopes } from './data/scope.ts';
import { createHandlers } from './handlers.ts';
import { ApiError } from './http/errors.ts';
import { memoryCounts } from './http/limits.ts';
import type { Handlers } from './http/router.ts';
import type { Session } from './http/session.ts';
import { createIdentity } from './modules/identity/service.ts';
import {
  guestFields,
  type Inside,
  isForGuests,
  leaksInside,
  leaksOf,
  ROUTES_WITH_ID,
  ROUTES_WITH_ID_INSIDE,
} from './test/isolation.ts';
import { TEST_KEYS, type TestServer, testDatabase, testServer } from './test/server.ts';

const { db, client, close } = await testDatabase();
const built = createHandlers({
  client,
  db,
  identity: {
    ...createIdentity({ client, db, keys: TEST_KEYS, counts: { short: memoryCounts(), long: memoryCounts() } }),
    countVisit: async () => undefined, // These guests have no sign-in to count on. guests.test.ts has.
  },
});
const ready = ROUTES_WITH_ID.filter((id) => id in built);
const waiting = ROUTES_WITH_ID.filter((id) => !(id in built));

beforeAll(() => migrate(db));
afterAll(() => close());

type Attack = (id: RouteId, server: TestServer) => Promise<string[]>;
const byPath: Attack = (id, server) => leaksOf(id, server, db);
const byBody: Attack = (id, server) => leaksInside(id, server, db);

const leaksWith = async (handlers: Handlers, id: RouteId, attack = byPath) => {
  const server: TestServer = await testServer({ handlers });
  try {
    return await attack(id, server);
  } finally {
    await server.close();
  }
};

test('INV-09: every route that takes an ID is tested or waiting', () => {
  console.log(`Isolation: ${ready.length} routes tested, ${waiting.length} waiting to be built.\n${waiting.join(' ')}`);
  // 72 paths of the list hold a ":". Three are left out: a purpose, and two for things all centres share.
  expect(ROUTES_WITH_ID).toHaveLength(70);
  expect(ready.length + waiting.length).toBe(70);
});

test('INV-09: every route that takes a centre’s ID in its body or query is tested or waiting', () => {
  const later = ROUTES_WITH_ID_INSIDE.filter((id) => !(id in built));
  console.log(
    `Isolation, IDs inside: ${ROUTES_WITH_ID_INSIDE.length - later.length} tested, ${later.length} waiting.\n${later.join(' ')}`,
  );
  for (const id of [
    'grants.create',
    'batches.create',
    'assignments.create',
    'attempts.start',
    'export.records',
    'people.remove', // The person who takes over
    'debrief.disagree', // Deep inside
  ] as const)
    expect(ROUTES_WITH_ID_INSIDE).toContain(id);
  // The official course belongs to no centre.
  for (const id of ['coverage.get', 'goals.create', 'library.list'] as const)
    expect(ROUTES_WITH_ID_INSIDE).not.toContain(id);
});

/** Each asks a route many times, once for every role. Alone that takes a second, beside other work more than five. */
const NOT_ABOUT_SPEED = { timeout: 20_000 };

for (const id of ROUTES_WITH_ID_INSIDE.filter((id) => id in built)) {
  test(`INV-09: ${id} refuses another centre's ID inside`, NOT_ABOUT_SPEED, async () =>
    expect(await leaksWith(built, id, byBody)).toEqual([]),
  );
}

for (const id of ready) {
  test(`INV-09: ${id} says nothing about another centre`, NOT_ABOUT_SPEED, async () =>
    expect(await leaksWith(built, id)).toEqual([]),
  );
}

// Two guests are the same person in the same centre. Only their visits tell them apart.
const ofGuests: Attack = (id, server) => leaksOf(id, server, db, 'guests');
const insideOfGuests: Attack = (id, server) => leaksInside(id, server, db, undefined, 'guests');

for (const id of ready.filter(isForGuests)) {
  test(`INV-22: ${id} says nothing about another guest`, NOT_ABOUT_SPEED, async () =>
    expect(await leaksWith(built, id, ofGuests)).toEqual([]),
  );
}
for (const id of ROUTES_WITH_ID_INSIDE.filter((id) => id in built && isForGuests(id) && guestFields(id).length > 0)) {
  test(`INV-22: ${id} refuses another guest's ID inside`, NOT_ABOUT_SPEED, async () =>
    expect(await leaksWith(built, id, insideOfGuests)).toEqual([]),
  );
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

  test('a check of the person without the centre is caught, for someone who works in both', async () => {
    const personOnly: Handlers = {
      'batches.get': async ({ session, params }) => {
        const { userId } = session;
        const mine = { _id: params.id, $or: [{ trainerIds: userId }, { memberIds: userId }] };
        if (!(await db.collection<{ _id: string }>('batches').findOne(mine))) throw new ApiError('NOT_FOUND');
        return batchView(params.id);
      },
    };
    expect(await leaksWith(personOnly, 'batches.get')).toContain('batches.get as trainer: 200 , not NOT_FOUND');
  });

  test('a change in any collection of the other centre is caught', async () => {
    const writes: Handlers = {
      'batches.get': async ({ params }) => {
        const batch = await db.collection<{ _id: string; centreId: string }>('batches').findOne({ _id: params.id });
        if (batch) await db.collection('audit').insertOne({ centreId: batch.centreId });
        throw new ApiError('NOT_FOUND');
      },
    };
    expect(await leaksWith(writes, 'batches.get')).toContain('batches.get: something of the other centre changed');
  });

  test("another centre's ID in the query is caught, and a route without a try cannot pass", async () => {
    const inside: Inside = {
      'people.list': async (_, centre) => {
        const { batchId, centreId } = centre;
        await db.collection<{ _id: string }>('batches').replaceOne({ _id: batchId }, { centreId }, { upsert: true });
        return { query: { batchId } };
      },
      'people.remove': async (_, { batchId }) => ({ body: { handOverTo: batchId } }),
    };
    const attack: Attack = (id, server) => leaksInside(id, server, db, inside);
    const roles = ['trainee' as const];
    const someone = (id: string) => ({ id, rev: 0, name: 'आशा', login: 'SHAKTI-0417', roles, batches: [] });
    const list = (find: (session: Session, id: string) => Promise<unknown>): Handlers => ({
      'people.list': async ({ session, query: { batchId = '' } }) =>
        (await find(session, batchId)) ? { items: [{ ...someone(batchId), status: 'active' }] } : { items: [] },
    });
    // An empty page tells nothing, if an ID that does not exist gives one too.
    const sound = list((session, _id) => batches.find(scopes.centre(session), { _id }));
    expect(await leaksWith(sound, 'people.list', attack)).toEqual([]);
    const open = list((_, _id) => db.collection<{ _id: string }>('batches').findOne({ _id }));
    expect(await leaksWith(open, 'people.list', attack)).toContain(
      'people.list as manager, batchId: 200, differs from an ID that does not exist',
    );
    const blind = list(async () => undefined);
    expect(await leaksWith(blind, 'people.list', attack)).toContain(
      'people.list, batchId: does not work for its own centre either',
    );
    expect(await leaksWith(open, 'grants.create', byBody)).toEqual(['grants.create: add what to send to INSIDE']);
    // Whatever saves something may not answer as if it had.
    const quiet: Handlers = {
      'people.remove': async ({ params, audit }) => {
        audit.nothingChanged();
        return { ...someone(params.id), status: 'removed' };
      },
    };
    expect(await leaksWith(quiet, 'people.remove', attack)).toContain(
      'people.remove as manager, handOverTo: 200 , not NOT_FOUND',
    );
  });

  test('"forbidden" in place of "not found" is caught, and so is a route that finds nothing', async () => {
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
    const [problem] = await leaksWith({ 'grants.end': async () => ({}) as never }, 'grants.end');
    expect(problem).toBe('grants.end: add an item for "grants" to ITEMS');
  });
});
