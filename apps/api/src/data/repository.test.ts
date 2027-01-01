import { readdirSync, readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { setNow } from '../clock.ts';
import { ApiError } from '../http/errors.ts';
import type { Session } from '../http/session.ts';
import { newId } from '../ids.ts';
import { testDatabase } from '../test/server.ts';
import type { AttemptDoc, ScopedDocs } from './collections.ts';
import { COLLECTION_NAMES, migrate, SCOPED_NAMES } from './migrations.ts';
import { type Repository, scoped, system, together } from './repository.ts';
import { createScopes, type Scope, type Scopes } from './scope.ts';

let database: Awaited<ReturnType<typeof testDatabase>>;
let scopes: Scopes;
let goals: Repository<'goals'>;
let batches: Repository<'batches'>;
let assignments: Repository<'assignments'>;
let attempts: Repository<'attempts'>;
let turns: Repository<'turns'>;
beforeAll(async () => {
  database = await testDatabase();
  const { db } = database;
  await migrate(db);
  scopes = createScopes(db);
  goals = scoped(db, 'goals');
  batches = scoped(db, 'batches');
  assignments = scoped(db, 'assignments');
  attempts = scoped(db, 'attempts');
  turns = scoped(db, 'turns');
});
afterAll(() => database.close());
afterEach(() => setNow());

const person = (centreId: string, ...roles: Session['roles'][number][]): Session => ({
  userId: newId(),
  centreId,
  roles,
});
const code = (promise: Promise<unknown>) =>
  promise.then(
    () => 'ok',
    (error: unknown) => (error instanceof ApiError ? error.code : String(error)),
  );
const goal = (text: string) => ({ _id: newId(), text: { en: text }, criterionIds: [], active: true });

describe('INV-09: two centres with the same names', () => {
  test('each sees, finds and changes only its own', async () => {
    const [a, b] = [scopes.centre(person(newId(), 'manager')), scopes.centre(person(newId(), 'manager'))];
    const [inA, inB] = [goal('Same name'), goal('Same name')];
    await goals.create(a, inA);
    await goals.create(b, inB);
    const same = { 'text.en': 'Same name' };
    expect((await goals.page(a, same, { limit: 25 })).items.map((g) => g._id)).toEqual([inA._id]);
    expect((await goals.page(b, {}, { limit: 25 })).items.map((g) => g._id)).toEqual([inB._id]);
    expect(await goals.find(a, { _id: inB._id })).toBeUndefined();
    expect(await code(goals.get(a, inB._id))).toBe('NOT_FOUND');
    expect(await code(goals.edit(a, inB._id, 0, { active: false }))).toBe('NOT_FOUND');
    expect((await goals.get(b, inB._id)).active).toBe(true);
  });

  test('no question can widen the limit', async () => {
    const [a, b] = [person(newId(), 'manager'), person(newId(), 'manager')];
    await goals.create(scopes.centre(b), goal('Theirs'));
    for (const ask of [
      { centreId: b.centreId },
      { $or: [{ centreId: b.centreId }, {}] },
      { centreId: { $exists: true } },
    ])
      expect((await goals.page(scopes.centre(a), ask as object, { limit: 25 })).items).toEqual([]);
  });

  test('nothing can be moved to another centre', async () => {
    const a = scopes.centre(person(newId(), 'manager'));
    const mine = goal('Mine');
    const smuggled = { ...mine, centreId: 'other' };
    const { doc } = await goals.create(a, smuggled);
    expect(doc.centreId).toBe(a.centreId);
    const change = { active: false, centreId: 'other' };
    await expect(goals.edit(a, mine._id, 0, change)).rejects.toThrow('set by the repository only');
  });

  test('a query without a scope does not compile, and does not run', async () => {
    const session = person(newId(), 'manager');
    const byHand = { kind: 'centre', centreId: 'x', userId: 'x', ids: 'all', mayChange: true } as const;
    // @ts-expect-error the scope is missing
    await expect(goals.find()).rejects.toThrow('without a scope');
    // @ts-expect-error a question is not a scope
    await expect(goals.find({ active: true })).rejects.toThrow('without a scope');
    // @ts-expect-error a session is not a scope
    await expect(goals.get(session, 'x')).rejects.toThrow('without a scope');
    // @ts-expect-error a scope is made only from a session
    await expect(goals.get(byHand, 'x')).rejects.toThrow('without a scope');
    // @ts-expect-error goals are the centre's, so "self" does not reach them
    await expect(goals.get(scopes.self(session), 'x')).rejects.toThrow('does not reach goals');
    // @ts-expect-error the platform's operator does not reach a centre's data
    await expect(goals.get(scopes.platform(session), 'x')).rejects.toThrow('does not reach goals');
    // @ts-expect-error the public reaches nothing here
    await expect(goals.get(scopes.public(), 'x')).rejects.toThrow('does not reach goals');
  });

  test('someone without a centre reaches no centre', async () => {
    const nobody: Session = { userId: newId(), roles: [] };
    expect(() => scopes.centre(nobody)).toThrow('FORBIDDEN');
    expect(await code(scopes.batch(nobody))).toBe('FORBIDDEN');
    expect(await code(attempts.page(scopes.self(nobody), {}, { limit: 1 }))).toBe('FORBIDDEN');
  });

  test('only the data layer opens a collection', () => {
    const files = readdirSync(new URL('..', import.meta.url), { recursive: true, encoding: 'utf8' });
    const open = files
      .map((file) => file.replaceAll('\\', '/'))
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts') && !/^(data|test)\//.test(file))
      .filter((file) => /\.collections?\s*[<(]/.test(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')));
    expect(open).toEqual([]);
  });
});

describe('the scope of a batch', () => {
  test('a trainer and a trainee reach their own batches, a manager every one of the centre', async () => {
    const centreId = newId();
    const manager = person(centreId, 'manager');
    const [trainer, trainee] = [person(centreId, 'trainer'), person(centreId, 'trainee')];
    const make = async (more: object, by = manager) => {
      const batch = { _id: newId(), name: 'Same', trainerIds: [], memberIds: [], status: 'active' as const, ...more };
      await batches.create(scopes.centre(by), batch);
      return batch._id;
    };
    const trained = await make({ trainerIds: [trainer.userId] });
    const joined = await make({ memberIds: [trainee.userId] });
    // The same trainer's ID in another centre's batch gives nothing.
    const elsewhere = await make({ trainerIds: [trainer.userId] }, person(newId(), 'manager'));
    const seenBy = async (session: Session) =>
      (await batches.page(await scopes.batch(session), {}, { limit: 25 })).items.map((b) => b._id).sort();
    expect(await seenBy(trainer)).toEqual([trained]);
    expect(await seenBy(trainee)).toEqual([joined]);
    expect(await seenBy(manager)).toEqual([trained, joined].sort());
    expect(await seenBy({ ...trainer, roles: ['reviewer'] })).toEqual([]);

    const work = (batchId: string) => ({ _id: newId(), batchId, status: 'draft', due: '2026-12-25' }) as const;
    const scope = await scopes.batch(trainer);
    expect((await assignments.create(scope, work(trained))).isNew).toBe(true);
    expect(await code(assignments.create(scope, work(joined)))).toBe('NOT_FOUND');

    // Editing cannot do what creating may not, for a manager either.
    const mine = work(trained);
    await assignments.create(scope, mine);
    expect(await code(assignments.edit(scope, mine._id, 0, { batchId: joined }))).toBe('NOT_FOUND');
    expect(await code(assignments.edit(await scopes.batch(manager), mine._id, 0, { batchId: elsewhere }))).toBe(
      'NOT_FOUND',
    );
    expect(await code(assignments.create(await scopes.batch(manager), work(elsewhere)))).toBe('NOT_FOUND');
    expect((await assignments.edit(await scopes.batch(manager), mine._id, 0, { batchId: joined })).batchId).toBe(
      joined,
    );
  });
});

describe('the scope of an attempt', () => {
  const centreId = newId();
  const [trainee, trainer, assessor] = [
    person(centreId, 'trainee'),
    person(centreId, 'trainer'),
    person(centreId, 'assessor'),
  ];
  const batchId = newId();
  const attempt = async (more: Partial<AttemptDoc> = {}) => {
    const _id = newId();
    const own = { traineeId: trainee.userId, batchId, kind: 'assigned', shared: false, status: 'completed' } as const;
    await attempts.create(scopes.self(trainee), { _id, ...own, ...more });
    return _id;
  };
  const reach = async (who: Session, id: string) => code(scopes.attempt(who, id));
  beforeAll(async () => {
    const batch = { _id: batchId, name: 'B', trainerIds: [trainer.userId], memberIds: [], status: 'active' as const };
    await batches.create(scopes.centre(person(centreId, 'manager')), batch);
  });

  test('yours, or you train its batch', async () => {
    const id = await attempt();
    expect(await reach(trainee, id)).toBe('ok');
    expect(await reach(trainer, id)).toBe('ok');
    expect(await reach(person(centreId, 'trainer'), id)).toBe('NOT_FOUND');
    expect(await reach(person(centreId, 'trainee'), id)).toBe('NOT_FOUND');
    expect(await reach(person(centreId, 'manager'), id)).toBe('NOT_FOUND');
    expect(await reach({ ...trainee, centreId: newId() }, id)).toBe('NOT_FOUND');
    expect(await reach({ ...trainer, centreId: newId() }, id)).toBe('NOT_FOUND');
  });

  test('free practice only once it is shared', async () => {
    expect(await reach(trainer, await attempt({ kind: 'free' }))).toBe('NOT_FOUND');
    expect(await reach(trainer, await attempt({ kind: 'free', shared: true }))).toBe('ok');
  });

  test('a grant covers the chosen attempts, until its time or its end', async () => {
    const [chosen, other] = [await attempt(), await attempt()];
    setNow(new Date('2026-12-24T10:00:00Z'));
    const grant = { _id: newId(), kind: 'assessor', personId: assessor.userId, attemptIds: [chosen] } as const;
    await scoped(database.db, 'grants').create(scopes.centre(person(centreId, 'manager')), {
      ...grant,
      attemptIds: [chosen],
      until: new Date('2026-12-25T10:00:00Z'),
    });
    expect(await reach(assessor, chosen)).toBe('ok');
    expect(await reach(assessor, other)).toBe('NOT_FOUND');
    setNow(new Date('2026-12-25T10:00:00Z'));
    expect(await reach(assessor, chosen)).toBe('NOT_FOUND');
    setNow(new Date('2026-12-24T11:00:00Z'));
    await database.db
      .collection<{ _id: string }>('grants')
      .updateOne({ _id: grant._id }, { $set: { endedAt: new Date() } });
    expect(await reach(assessor, chosen)).toBe('NOT_FOUND');
  });

  test('turns are reached through their attempt, and through no other', async () => {
    const [one, two] = [await attempt(), await attempt()];
    const [first, second] = [await scopes.attempt(trainee, one), await scopes.attempt(trainee, two)];
    await turns.create(first, { _id: newId(), attemptId: one, n: 1, turnId: newId() });
    expect((await turns.page(first, {}, { limit: 25 })).items).toHaveLength(1);
    expect((await turns.page(second, { attemptId: one }, { limit: 25 })).items).toHaveLength(0);
    expect(await code(turns.create(second, { _id: newId(), attemptId: one, n: 2, turnId: newId() }))).toBe('NOT_FOUND');
  });
});

test('INV-05 a saved turn is never changed or taken over, by no function of the shared layer', async () => {
  const trainee = person(newId(), 'trainee');
  const id = newId();
  await attempts.create(scopes.self(trainee), { _id: id, traineeId: trainee.userId, kind: 'free', status: 'active' });
  const scope = await scopes.attempt(trainee, id);
  const turns = scoped(database.db, 'turns');
  const turn = { _id: newId(), attemptId: id, turnId: newId(), n: 1, text: 'Namaste' };
  await turns.create(scope, turn);
  const change = { text: 'Something else' };
  const never = 'A saved turn never changes';
  await expect(turns.note(scope, turn._id, change)).rejects.toThrow(never);
  await expect(turns.noteIf(scope, turn._id, {}, change)).rejects.toThrow(never);
  await expect(turns.noteIf(scope, turn._id, {}, {}, { without: ['text'] })).rejects.toThrow(never);
  await expect(turns.noteAll(scope, {}, change)).rejects.toThrow(never);
  const replacing = together(database.client, (session) => turns.replaced(scope, turn._id, { session }));
  await expect(replacing).rejects.toThrow(never);
  // @ts-expect-error A turn has no "rev", so editing it does not even compile.
  await expect(turns.edit(scope, turn._id, 0, change)).rejects.toThrow(never);
  // Creating it again gives the first one.
  expect(await code(turns.create(scope, { ...turn, ...change }))).toBe('ID_IN_USE');
  expect((await turns.get(scope, turn._id)).text).toBe('Namaste');
});

test('INV-12 a saved step of a review is never changed or taken over either', async () => {
  const trainee = person(newId(), 'trainee');
  const id = newId();
  await attempts.create(scopes.self(trainee), { _id: id, traineeId: trainee.userId, kind: 'free', status: 'active' });
  const scope = await scopes.attempt(trainee, id);
  const reviews = scoped(database.db, 'reviews');
  const step = { _id: newId(), attemptId: id, by: trainee.userId, did: { kind: 'comment' as const, text: 'Good' } };
  await reviews.create(scope, step, { createdAt: new Date() });
  const change = { did: { kind: 'comment' as const, text: 'Bad' } };
  const never = 'A saved step of a review never changes';
  await expect(reviews.note(scope, step._id, change)).rejects.toThrow(never);
  await expect(reviews.noteIf(scope, step._id, {}, change)).rejects.toThrow(never);
  await expect(reviews.noteAll(scope, {}, change)).rejects.toThrow(never);
  const replacing = together(database.client, (session) => reviews.replaced(scope, step._id, { session }));
  await expect(replacing).rejects.toThrow(never);
  expect(await code(reviews.create(scope, { ...step, ...change }, { createdAt: new Date() }))).toBe('ID_IN_USE');
  expect((await reviews.get(scope, step._id)).did).toEqual(step.did);
});

describe('INV-22: guests share one centre', () => {
  test('a visit sees the prepared demo and its own work, and changes only its own', async () => {
    const centreId = newId();
    const staff = scopes.centre(person(centreId, 'manager'));
    const visit = () => scopes.centre({ ...person(centreId, 'trainer'), guestVisit: newId() });
    const [one, two] = [visit(), visit()];
    const [prepared, mine] = [goal('Prepared'), goal('Mine')];
    await goals.create(staff, prepared);
    await goals.create(one, mine);
    const seen = async (scope: Scope<'centre'>) => (await goals.page(scope, {}, { limit: 9 })).items.map((g) => g._id);
    expect((await seen(one)).sort()).toEqual([prepared._id, mine._id].sort());
    expect(await seen(two)).toEqual([prepared._id]);
    expect(await seen(staff)).toEqual([prepared._id]);
    expect(await code(goals.edit(one, prepared._id, 0, { active: false }))).toBe('FORBIDDEN');
    expect(await code(goals.edit(two, mine._id, 0, { active: false }))).toBe('NOT_FOUND');
    expect((await goals.edit(one, mine._id, 0, { active: false })).active).toBe(false);
  });
});

describe('INV-22: what belongs to no centre', () => {
  test('a guest cannot change the demo centre, and what they make carries their visit', async () => {
    const guest = { ...person(newId(), 'manager'), guestVisit: newId() };
    const centres = scoped(database.db, 'centres');
    const made = { _id: guest.centreId ?? '', name: 'Demo' };
    await centres.create(scopes.platform({ userId: newId(), roles: ['operator'] }), made);
    expect((await centres.get(scopes.centre(guest), made._id)).name).toBe('Demo');
    expect(await code(centres.edit(scopes.centre(guest), made._id, 0, { name: 'Mine now' }))).toBe('FORBIDDEN');
    const runs = scoped(database.db, 'copilotRuns');
    const run = { _id: newId(), userId: guest.userId };
    await runs.create(scopes.self(guest), run);
    expect((await runs.get(scopes.self(guest), run._id)).guestVisit).toBe(guest.guestVisit);
    expect(await code(runs.get(scopes.self({ ...guest, guestVisit: newId() }), run._id))).toBe('NOT_FOUND');
  });
});

describe('creating and editing', () => {
  const me = person(newId(), 'trainer');

  test('the same create twice gives the first, even after an edit', async () => {
    const scope = scopes.centre(me);
    const mine = goal('Once');
    expect(await goals.create(scope, mine)).toMatchObject({ isNew: true, doc: { rev: 0 } });
    await goals.edit(scope, mine._id, 0, { active: false });
    const again = await goals.create(scope, { criterionIds: [], active: true, text: { en: 'Once' }, _id: mine._id });
    expect(again).toMatchObject({ isNew: false, doc: { rev: 1, active: false } });
  });

  test('ten at once make one', async () => {
    const mine = goal('Ten');
    const all = await Promise.all(Array.from({ length: 10 }, () => goals.create(scopes.centre(me), mine)));
    expect(all.filter((r) => r.isNew)).toHaveLength(1);
  });

  test('the same ID with other contents, another person or another centre is refused', async () => {
    const mine = goal('First');
    await goals.create(scopes.centre(me), mine);
    expect(await code(goals.create(scopes.centre(me), { ...mine, active: false }))).toBe('ID_IN_USE');
    expect(await code(goals.create(scopes.centre({ ...me, userId: newId() }), mine))).toBe('ID_IN_USE');
    expect(await code(goals.create(scopes.centre({ ...me, centreId: newId() }), mine))).toBe('ID_IN_USE');
  });

  test('two saves of one version: the second is told who, by name, when and the current rev', async () => {
    const scope = scopes.centre(me);
    const colleague = { _id: newId(), centreId: me.centreId, userId: me.userId, name: 'Kavita Deshmukh' };
    // The same person has another name in another centre. That one is not told here.
    const elsewhere = { ...colleague, _id: '0', centreId: '0', name: 'K. D.' }; // First in every order.
    await database.db.collection<{ _id: string }>('memberships').insertMany([elsewhere, colleague]);
    const mine = goal('Edited');
    await goals.create(scope, mine);
    setNow(new Date('2026-12-24T10:00:00Z'));
    const saves = await Promise.allSettled([
      goals.edit(scope, mine._id, 0, { active: false }),
      goals.edit(scope, mine._id, 0, { active: true }),
    ]);
    const [lost] = saves.flatMap((s) => (s.status === 'rejected' ? [s.reason as ApiError] : []));
    expect(lost?.code).toBe('EDIT_CONFLICT');
    const by = { id: colleague._id, name: 'Kavita Deshmukh' };
    expect(lost?.details).toEqual({ by, at: '2026-12-24T10:00:00.000Z', rev: 1 });
  });

  test('pages follow each other, newest first', async () => {
    const scope = scopes.centre(person(newId(), 'trainer'));
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) {
      setNow(new Date(Date.UTC(2026, 11, 24, 10, i)));
      const one = goal(String(i));
      ids.unshift(one._id);
      await goals.create(scope, one);
    }
    const first = await goals.page(scope, {}, { limit: 3 });
    const second = await goals.page(scope, {}, { limit: 3, ...(first.next ? { cursor: first.next } : {}) });
    expect([...first.items, ...second.items].map((g) => g._id)).toEqual(ids);
    expect(second.next).toBeUndefined();
  });

  test('many at once: only the new ones are made, and one that is taken stops all of them', async () => {
    const scope = scopes.centre(me);
    const [one, two, three, four] = [goal('1'), goal('2'), goal('3'), goal('4')];
    const heard: string[][] = [];
    const make = (all: ReturnType<typeof goal>[], as = scope) =>
      together(database.client, (session) => {
        const finish = async (fresh: readonly { _id: string }[]) => {
          heard.push(fresh.map(({ _id }) => _id));
          return fresh.map(() => ({}));
        };
        return goals.createMany(as, all, finish, { session });
      });
    expect((await make([one, two])).map(({ isNew }) => isNew)).toEqual([true, true]);
    const again = await make([two, three, one]);
    expect(again.map(({ doc, isNew }) => [doc._id, isNew])).toEqual([
      [two._id, false],
      [three._id, true],
      [one._id, false],
    ]);
    expect(heard).toEqual([[one._id, two._id], [three._id]]);
    expect(await code(make([four, { ...one, active: false }]))).toBe('ID_IN_USE');
    expect(await code(make([four, four]))).toBe('ID_IN_USE');
    // Another centre's ID is taken too, and nothing more is said about it.
    expect(await code(make([four, one], scopes.centre({ ...me, centreId: newId() })))).toBe('ID_IN_USE');
    expect(await code(goals.get(scope, four._id))).toBe('NOT_FOUND');
  });

  test('a note changes neither the rev nor who saved last, and reaches no other centre', async () => {
    const scope = scopes.centre(me);
    const mine = goal('Noted');
    await goals.create(scope, mine);
    expect(await goals.note(scope, mine._id, { active: false })).toMatchObject({ rev: 0, active: false });
    const other = scopes.centre({ ...me, centreId: newId() });
    expect(await code(goals.note(other, mine._id, { active: true }))).toBe('NOT_FOUND');
    await expect(goals.note(scope, mine._id, { centreId: 'x' } as object)).rejects.toThrow('by the repository only');
    const replaced = (as: typeof scope) =>
      together(database.client, (session) => goals.replaced(as, mine._id, { session }));
    expect(await code(replaced(other))).toBe('NOT_FOUND');
    expect(await code(replaced(scope))).toBe('ok');
  });

  test('in a transaction, all is saved or nothing', async () => {
    const scope = scopes.centre(me);
    const [one, taken] = [goal('One'), goal('Taken')];
    await goals.create(scope, taken);
    const both = together(database.client, async (session) => {
      await goals.create(scope, one, {}, { session });
      await goals.create(scope, { ...taken, active: false }, {}, { session });
    });
    expect(await code(both)).toBe('ID_IN_USE');
    expect(await code(goals.get(scope, one._id))).toBe('NOT_FOUND');
  });

  test('shared things are read by anyone signed in and changed by the operator', async () => {
    const frameworks = scoped(database.db, 'frameworks');
    const course = { _id: newId(), code: 'Q6002', version: '1' };
    expect(await code(frameworks.create(scopes.platform(me), course))).toBe('FORBIDDEN');
    await frameworks.create(scopes.platform({ userId: newId(), roles: ['operator'] }), course);
    expect((await frameworks.get(scopes.platform(me), course._id)).code).toBe('Q6002');
  });
});

describe('the table of SDD 16.2', () => {
  const doc = readFileSync(new URL('../../../../docs/02-system-design.md', import.meta.url), 'utf8');
  const table = doc.slice(doc.indexOf('### 16.2'), doc.indexOf('**`openKey`** exists'));
  const rows = [...table.matchAll(/^\| `(\w+)` \| .*\| (.+) \|$/gm)].map(([, name = '', indexes = '']) => ({
    name,
    indexes,
  }));
  // The table's words, and the fields they stand for here.
  const FIELDS: Record<string, string> = {
    ...{ user: 'userId', centre: 'centreId', scenario: 'scenarioId', number: 'n', attempt: 'attemptId' },
    ...{ 'turn ID': 'turnId', updated: 'updatedAt', created: 'createdAt', person: 'personId', 'run at': 'runAt' },
    ...{ 'login ID': 'login', 'token hash': 'tokenHash' },
  };
  const EXPIRY: Record<string, string> = { photos: 'deleteBy', copilotRuns: 'deleteBy', limits: 'until' };
  const inWords = (text: string, name: string) => {
    if (text === '–') return [];
    return text.split('; ').map((part) => {
      if (part.startsWith('automatic')) return `expires ${EXPIRY[name] ?? 'expiresAt'}`;
      const words = part
        .replace(/^unique /, '')
        .replace(', only where it exists', '')
        .replace(/[`()]/g, '');
      const fields = words.split(', ').map((w) => FIELDS[w] ?? w);
      return `${part.startsWith('unique') ? 'unique ' : ''}${fields.join(' ')}`;
    });
  };

  test('every collection is there, and no other', () => {
    expect(rows).toHaveLength(25);
    expect([...COLLECTION_NAMES].sort()).toEqual(rows.map((r) => r.name).sort());
    // Each is either behind a scope, or one of the server's own.
    const own = ['users', 'sessions', 'confirmations', 'jobs', 'usage', 'limits'];
    expect([...SCOPED_NAMES, ...own].sort()).toEqual([...COLLECTION_NAMES].sort());
  });

  test('every index of the table exists, also after running the scripts again', async () => {
    await Promise.all([migrate(database.db), migrate(database.db)]);
    for (const { name, indexes } of rows) {
      const found = (await database.db.collection(name).indexes())
        .filter((i) => i.name !== '_id_')
        .map((i) => {
          const kind = i.expireAfterSeconds === 0 ? 'expires ' : i.unique ? 'unique ' : '';
          return kind + Object.keys(i.key).join(' ');
        });
      expect(found.sort(), name).toEqual(inWords(indexes, name).sort());
    }
  });

  test('one open attempt for each key, and any number of closed ones', async () => {
    const trainee = person(newId(), 'trainee');
    const open = (openKey?: string) =>
      attempts.create(scopes.self(trainee), {
        _id: newId(),
        traineeId: trainee.userId,
        ...(openKey ? { openKey } : {}),
      });
    await open('f:bath:T');
    await expect(open('f:bath:T')).rejects.toThrow('E11000');
    await open('f:fall:T');
    await open();
    await open();
  });
});

test('the server has its own collections, without a scope', async () => {
  await system(database.db, 'usage').insertOne({ _id: newId(), provider: 'x', day: '2026-12-24', count: 1 });
  expect(await system(database.db, 'usage').countDocuments()).toBe(1);
  // @ts-expect-error a centre's collection is not one of them
  type _Refused = Parameters<typeof system<'goals'>>;
  const _names: keyof ScopedDocs = 'goals';
  expect(_names).toBe('goals');
});
