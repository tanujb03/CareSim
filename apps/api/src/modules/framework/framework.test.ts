import { type CentreRole, type Framework, type Goal, LIMITS } from '@caresim/contracts';
import { afterAll, expect, test } from 'vitest';
import { createAudit } from '../../data/audit.ts';
import { addCourse, asFramework, readCourse } from '../../data/course.ts';
import { migrate } from '../../data/migrations.ts';
import { createHandlers } from '../../handlers.ts';
import type { Session } from '../../http/session.ts';
import { newId } from '../../ids.ts';
import { centreTools, result } from '../../test/centre.ts';
import { PASSWORD, signInServer } from '../../test/people.ts';
import { testDatabase, testServer } from '../../test/server.ts';

const database = await testDatabase();
const { db } = database;
await migrate(db);
await addCourse(db);
const { server, person, identity } = await signInServer(database);
const { newVisitor, staff, saved } = centreTools({ db, server, person });
afterAll(async () => {
  await server.close();
  await database.close();
});

const official = asFramework(readCourse());
const [one, two] = official.units[0]?.criteria.map(({ id }) => id) ?? [];
if (!one || !two) throw new Error('two criteria');
const goal = (more = {}) => ({ id: newId(), text: { en: 'Asks before acting' }, criterionIds: [one], ...more });
const entriesOf = (id: string) => db.collection('audit').find({ 'target.id': id }).sort({ _id: 1 }).toArray();

async function operator() {
  const { login } = await person({ login: `${newId()}@example.org`, secret: PASSWORD, operator: true });
  const phone = newVisitor();
  await phone.signIn(login, PASSWORD);
  return phone;
}
/** The next version, as the operator would send it. */
const nextVersion = (version: string): Framework => ({
  ...{ ...official, id: newId(), version },
  units: [{ id: newId(), title: 'HSS/N6006: A unit', criteria: [{ id: newId(), text: 'PC1. words of the PDF' }] }],
});

test('everyone signed in reads the course, word for word, with its source', async () => {
  const { phone } = await staff(['trainee']);
  const list = (await phone.get('/frameworks')).answer.items;
  const { units: _, ...summary } = official;
  expect(list).toContainEqual(summary);
  const read = await phone.get(`/frameworks/${official.id}`);
  expect(read.answer).toEqual(official);
  // Only a course may be kept by the browser (API 1).
  expect(read.headers.get('cache-control')).toBe('private, max-age=86400');
  const missing = await phone.get(`/frameworks/${newId()}`);
  expect([...result(missing), missing.headers.get('cache-control')]).toEqual([404, 'NOT_FOUND', 'no-store']);
  expect((await phone.get('/frameworks')).headers.get('cache-control')).toBe('no-store');
  expect(result(await newVisitor().get('/frameworks'))).toEqual([401, 'UNAUTHENTICATED']);
});

test('the operator adds a version. It stands beside the older one, which stays as it was', async () => {
  const phone = await operator();
  const next = nextVersion('3.0');
  const made = await phone.post('/frameworks', next);
  expect([made.status, made.answer]).toEqual([201, next]);
  expect((await phone.post('/frameworks', next)).answer).toEqual(next);
  expect(await entriesOf(next.id)).toMatchObject([
    { action: 'frameworks.create', after: { course: 'HSS/Q6002', version: '3.0' } },
  ]);
  expect((await phone.get(`/frameworks/${official.id}`)).answer).toEqual(official);

  expect(result(await phone.post('/frameworks', { ...next, version: '3.1' }))).toEqual([409, 'ID_IN_USE']);
  const field = async (body: Framework) => (await phone.post('/frameworks', body)).answer.details?.fields;
  // The same version under another ID, and a criterion that would then belong to two versions.
  expect(await field(nextVersion('3.0'))).toEqual([{ field: 'version', problem: 'in_use' }]);
  const inUse = [{ field: 'units', problem: 'id_in_use' }];
  expect(await field({ ...nextVersion('4.0'), units: official.units })).toEqual(inUse);
  const [unit] = next.units;
  if (!unit) throw new Error('a unit');
  expect(await field({ ...nextVersion('4.0'), units: [{ ...unit, id: unit.criteria[0]?.id ?? '' }] })).toEqual(inUse);
  expect(await db.collection('frameworks').countDocuments()).toBe(2);
});

test('a goal of the centre always says so, and is recorded', async () => {
  const { phone, centreId } = await staff(['trainer']);
  const given = goal({ text: { en: 'Asks before acting', mr: 'आधी विचारते' }, criterionIds: [one, one, two] });
  const made = await phone.post('/goals', given);
  const shown: Goal = { ...given, criterionIds: [one, two], rev: 0, active: true, addedByCentre: true };
  expect([made.status, made.answer]).toEqual([201, shown]);
  expect((await phone.post('/goals', given)).answer).toEqual(shown);
  expect(await entriesOf(given.id)).toMatchObject([{ centreId, after: { wording: given.text, active: true } }]);

  expect(result(await phone.post('/goals', { ...given, criterionIds: [] }))).toEqual([409, 'ID_IN_USE']);
  // Nobody can call it official, or link it to something the course does not say.
  expect(result(await phone.post('/goals', { ...goal(), addedByCentre: false }))).toEqual([400, 'VALIDATION_FAILED']);
  expect(result(await phone.post('/goals', goal({ criterionIds: [one, newId()] })))).toEqual([404, 'NOT_FOUND']);
  const long = 'क्षि'.repeat(LIMITS.goal);
  expect((await phone.post('/goals', goal({ text: { en: long }, criterionIds: [] }))).status).toBe(201);
  expect(result(await phone.post('/goals', goal({ text: { en: `${long}क` } })))).toEqual([400, 'VALIDATION_FAILED']);
  expect(result(await phone.post('/goals', goal({ text: { mr: 'आधी विचारते' } })))).toEqual([400, 'VALIDATION_FAILED']);
});

test('a goal is changed by one person at a time, and can be put aside', async () => {
  const manager = await staff(['manager'], { name: 'Sameer Patil' });
  const { centreId } = manager;
  const trainer = await staff(['trainer'], { centreId, name: 'Kavita Deshmukh' });
  const { id } = goal();
  await trainer.phone.post('/goals', goal({ id }));
  const change = (phone: typeof trainer.phone, body: object) => phone.call('PATCH', `/goals/${id}`, body);
  const both = await Promise.all([
    change(manager.phone, { rev: 0, text: { en: 'By the manager' } }),
    change(trainer.phone, { rev: 0, text: { en: 'By the trainer' } }),
  ]);
  expect(both.map(({ status }) => status).sort()).toEqual([200, 409]);
  const late = both.find(({ status }) => status === 409)?.answer;
  const first = both[0]?.status === 200 ? 'Sameer Patil' : 'Kavita Deshmukh';
  expect(late).toMatchObject({ code: 'EDIT_CONFLICT', details: { rev: 1, by: { name: first } } });

  expect((await change(trainer.phone, { rev: 1, active: false, criterionIds: [] })).answer).toMatchObject({
    ...{ rev: 2, active: false, criterionIds: [], addedByCentre: true },
  });
  expect((await entriesOf(id)).at(-1)).toMatchObject({
    before: { active: true, criterionIds: [one] },
    after: { active: false, criterionIds: [] },
  });
  expect(result(await change(trainer.phone, { rev: 2, criterionIds: [newId()] }))).toEqual([404, 'NOT_FOUND']);
  expect(await saved('goals', id)).toMatchObject({ rev: 2 });
  const newer = goal();
  await trainer.phone.post('/goals', newer);
  const list: Goal[] = (await manager.phone.get('/goals')).answer.items;
  expect(list.map((one) => [one.id, one.active])).toEqual([
    [newer.id, true],
    [id, false],
  ]);
  const elsewhere = await staff(['manager']);
  expect((await elsewhere.phone.get('/goals')).answer.items).toEqual([]);
});

test('who may do what (SDD 17.2)', async () => {
  const roles: CentreRole[] = ['trainee', 'trainer', 'reviewer', 'manager', 'assessor', 'supervisor'];
  const may = {
    list: roles,
    addCourse: [],
    goals: ['trainer', 'reviewer', 'manager'],
    addGoal: ['trainer', 'manager'],
    changeGoal: ['trainer', 'manager'],
  } as const satisfies Record<string, readonly CentreRole[]>;
  for (const role of roles) {
    const { phone } = await staff([role]);
    const { status } = await phone.post('/frameworks', nextVersion('9.0'));
    const calls: Record<keyof typeof may, number> = {
      list: (await phone.get('/frameworks')).status,
      addCourse: status,
      goals: (await phone.get('/goals')).status,
      addGoal: (await phone.post('/goals', goal())).status,
      changeGoal: (await phone.call('PATCH', `/goals/${newId()}`, { rev: 0 })).status,
    };
    for (const [name, got] of Object.entries(calls) as [keyof typeof may, number][])
      expect(got !== 403, `${role}, ${name}`).toBe((may[name] as readonly CentreRole[]).includes(role));
  }
  // An operator belongs to no centre, and so to no centre's goals.
  expect(result(await (await operator()).get('/goals'))).toEqual([403, 'FORBIDDEN']);
});

test("a guest changes only what their own visit made, and never the prepared centre's goals (INV-22)", async () => {
  const { centreId, phone } = await staff(['trainer']);
  const prepared = goal();
  await phone.post('/goals', prepared);
  const plain = await testServer({
    handlers: createHandlers({ client: database.client, db, identity }),
    audit: createAudit(db),
  });
  const guest = (): Session => ({ userId: newId(), centreId, roles: ['trainer'], guestVisit: newId() });
  const [me, other] = [guest(), guest()];
  const call = async (as: Session, method: string, path: string, body?: object) => {
    const res = await plain.call(`/api/v1${path}`, { method, as, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: res.status, answer: res.json() };
  };
  const own = goal();
  expect((await call(me, 'POST', '/goals', own)).status).toBe(201);
  const seen = async (as: Session) => (await call(as, 'GET', '/goals')).answer.items.map(({ id }: Goal) => id);
  expect([await seen(me), await seen(other)]).toEqual([[own.id, prepared.id], [prepared.id]]);
  const off = { rev: 0, active: false };
  expect(result(await call(me, 'PATCH', `/goals/${prepared.id}`, off))).toEqual([403, 'FORBIDDEN']);
  expect(result(await call(other, 'PATCH', `/goals/${own.id}`, off))).toEqual([404, 'NOT_FOUND']);
  expect((await call(me, 'PATCH', `/goals/${own.id}`, off)).status).toBe(200);
  // Nor does the centre itself see it.
  expect((await phone.get('/goals')).answer.items.map(({ id }: Goal) => id)).toEqual([prepared.id]);
  await plain.close();
});

test('an answer that fails is never kept by the browser', async () => {
  const { phone } = await staff(['trainee']);
  const broken = { _id: newId(), code: 'OLD', version: '1' };
  await db.collection<{ _id: string }>('frameworks').insertOne(broken);
  const { status, headers } = await phone.get(`/frameworks/${broken._id}`);
  await db.collection<{ _id: string }>('frameworks').deleteOne({ _id: broken._id });
  expect([status, headers.get('cache-control')]).toEqual([500, 'no-store']);
});
