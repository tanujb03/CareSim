import { type AuditEntry, type CentreRole, dayInIndia, ROUTES } from '@caresim/contracts';
import { loadMessages } from '@caresim/lang';
import { afterAll, afterEach, expect, test } from 'vitest';
import { setNow } from '../../clock.ts';
import { migrate } from '../../data/migrations.ts';
import { createHandlers } from '../../handlers.ts';
import { newId } from '../../ids.ts';
import { centreTools, email, result, trainee } from '../../test/centre.ts';
import { PASSWORD, type Phone, signInServer } from '../../test/people.ts';
import { testDatabase } from '../../test/server.ts';
import { NOT_SHOWN } from './activity.ts';

const database = await testDatabase();
const { db } = database;
await migrate(db);
const { server, person, joins, identity } = await signInServer(database);
const { staff, newVisitor, invite, remove, raw } = centreTools({ db, server, person });
afterEach(() => setNow());
afterAll(async () => {
  await server.close();
  await database.close();
});

const activity = async (phone: Phone, query = {}): Promise<AuditEntry[]> =>
  (await phone.get(`/audit?${new URLSearchParams(query)}`)).answer.items;
const goal = (phone: Phone, headers = {}) =>
  phone.post('/goals', { id: newId(), text: { en: 'Asks before acting' }, criterionIds: [] }, headers);

test('every built route that writes to the log has its words on the page, and none is only "Changed something"', async () => {
  const built = createHandlers({ ...database, identity });
  const { did } = (await loadMessages('en')).activity;
  const wordsFor = (id: string) => id.split('.').reduce<unknown>((at, part) => Reflect.get(Object(at), part), did);
  // What the operator does for all centres belongs to none, so no manager's page shows it.
  const logged = Object.values(ROUTES).filter(
    ({ id, audit, scope }) => audit && scope !== 'platform' && id in built && !NOT_SHOWN.includes(id),
  );
  expect(logged.length).toBeGreaterThan(20);
  expect(logged.map(({ id }) => id).filter((id) => wordsFor(id) === undefined)).toEqual([]);
});

test('who, what, when, and whether the Copilot did it, newest first and in pages', async () => {
  const manager = await staff(['manager'], { name: 'Sameer Patil' });
  const { centreId } = manager;
  const kavita = await staff(['trainer'], { centreId, name: 'Kavita Deshmukh' });
  const { id, rev } = (await goal(kavita.phone, { 'x-acting': 'copilot' })).answer;
  await manager.phone.call('PATCH', `/goals/${id}`, { rev, active: false });
  const all = await activity(manager.phone);
  expect(all.map(({ action, actor, byCopilot }) => [action, actor.name, byCopilot])).toEqual([
    ['goals.update', 'Sameer Patil', false],
    ['goals.create', 'Kavita Deshmukh', true],
  ]);
  expect(all[0]).toMatchObject({ target: { kind: 'goal', id }, before: { active: true }, after: { active: false } });
  const { items, next } = (await manager.phone.get('/audit?limit=1')).answer;
  const rest = (await manager.phone.get(`/audit?limit=1&cursor=${next}`)).answer;
  expect([...items, ...rest.items]).toEqual(all);
});

test('INV-09: the ID and the name are this centre’s, and never those of the login', async () => {
  const [here, there] = [await staff(['manager']), await staff(['manager'])];
  // One person works in both, under two names.
  const both = await person({
    login: email(),
    secret: PASSWORD,
    roles: ['trainer'],
    centreId: here.centreId,
    name: 'Asha',
  });
  const second = { userId: both.userId, centreId: there.centreId, membershipId: newId() };
  await joins({ ...second, roles: ['trainer'] }, 'Usha');
  const phone = newVisitor();
  await phone.signIn(both.login, PASSWORD);
  await phone.post('/me/secret', { current: PASSWORD, next: 'another long password' });
  await goal(phone);
  await phone.post('/me/membership', { membershipId: second.membershipId });
  await goal(phone);
  const [ours, theirs] = [await activity(here.phone), await activity(there.phone)];
  const of = (entries: AuditEntry[], name: string) => entries.filter(({ actor }) => actor.name === name);
  expect(of(ours, 'Asha').map(({ action, actor }) => [action, actor.id])).toEqual([
    ['goals.create', both.membershipId],
    ['me.changeSecret', both.membershipId],
  ]);
  expect(of(ours, 'Asha')[1]?.target).toEqual({ kind: 'person', id: both.membershipId });
  expect(of(theirs, 'Usha').map(({ action, actor }) => [action, actor.id])).toEqual([
    ['goals.create', second.membershipId],
  ]);
  for (const entries of [ours, theirs]) {
    const text = JSON.stringify(entries);
    for (const { _id } of await raw('users').find().toArray()) expect(text).not.toContain(_id);
  }
  expect(JSON.stringify(theirs)).not.toContain(both.membershipId);
  // Asking for somebody of the other centre is asking for nobody.
  expect(await activity(there.phone, { actorId: both.membershipId })).toEqual([]);
});

test('by person, by action and by day in India', async () => {
  const manager = await staff(['manager']);
  const { phone, centreId, membershipId } = manager;
  const other = await staff(['trainer'], { centreId });
  const DAY = 86_400_000;
  // Tomorrow, so that nothing else happened on that day.
  const day = dayInIndia(new Date(Date.now() + DAY));
  const start = Date.parse(`${day}T00:00:00.000+05:30`);
  const at = async (ms: number) => {
    const moment = new Date(start + ms);
    setNow(moment);
    // Signed in just now: a session of staff lasts 12 hours.
    const fresh = { createdAt: moment, expiresAt: new Date(start + 9 * DAY) };
    await db.collection('sessions').updateMany({}, { $set: fresh });
    return (await goal(phone)).answer.id as string;
  };
  const before = await at(-1);
  const first = await at(0);
  const last = await at(DAY - 1);
  const after = await at(DAY);
  const goals = async (query: object) =>
    (await activity(phone, { action: 'goals.create', ...query })).map(({ target }) => target.id);
  const [from, to] = [{ from: day }, { to: day }];
  expect(await goals({ ...from, ...to })).toEqual([last, first]);
  expect(await goals(from)).toEqual([after, last, first]);
  expect(await goals(to)).toEqual([last, first, before]);
  expect(await goals({ actorId: other.membershipId })).toEqual([]);
  expect(await goals({ actorId: membershipId, ...from, ...to })).toEqual([last, first]);
  expect(await activity(phone, { actorId: other.membershipId })).toEqual([]);
  expect(await activity(phone, { action: 'goals' })).toEqual([]);
  for (const wrong of ['from=yesterday', 'actorId=1', 'who=me'])
    expect(result(await phone.get(`/audit?${wrong}`))).toEqual([400, 'VALIDATION_FAILED']);
});

test('somebody who was removed keeps their name on what they did, also after coming back', async () => {
  const { phone, centreId } = await staff(['manager']);
  const gone = await staff(['trainer'], { centreId, name: 'Rohit More' });
  await goal(gone.phone);
  await remove(phone, gone.membershipId);
  const did = async () => (await activity(phone, { action: 'goals.create' }))[0]?.actor;
  expect(await did()).toEqual({ id: gone.membershipId, name: 'Rohit More' });
  const back = trainee({ name: 'Rohit M.', email: gone.login, roles: ['trainer'] });
  expect((await invite(phone, [back])).status).toBe(201);
  expect(await did()).toEqual({ id: back.id, name: 'Rohit M.' });
});

test('signing in is no change: a manager is not shown it, also when asking for it, though the log has it', async () => {
  const { phone, centreId, userId } = await staff(['manager']);
  const other = await staff(['trainer'], { centreId });
  const signIns = { action: 'auth.signIn', actorId: { $in: [userId, other.userId] } };
  expect(await raw('audit').countDocuments(signIns)).toBe(2);
  await goal(other.phone);
  expect((await activity(phone)).map(({ action }) => action)).toEqual(['goals.create']);
  expect(await activity(phone, { action: 'auth.signIn' })).toEqual([]);
  expect(await activity(phone, { action: 'auth.signIn', actorId: other.membershipId })).toEqual([]);
});

test('a manager is not shown who gave or took back a consent, though the log has it', async () => {
  const { phone, centreId } = await staff(['manager']);
  const { phone: own, userId, membershipId } = await staff(['trainee'], { centreId });
  const body = { purpose: 'start_photo', wordingVersion: 1, language: 'en' };
  expect((await own.confirmed('me.giveConsent', '', body)).status).toBe(201);
  expect((await own.confirmed('me.withdrawConsent', 'start_photo')).status).toBe(200);
  expect(await raw('audit').countDocuments({ actorId: userId, 'target.kind': 'consent' })).toBe(2);
  expect(await activity(phone, { actorId: membershipId })).toEqual([]);
  for (const action of ['me.giveConsent', 'me.withdrawConsent']) expect(await activity(phone, { action })).toEqual([]);
});

test('only a manager sees it (SDD 17.2)', async () => {
  const roles: CentreRole[] = ['trainee', 'trainer', 'reviewer', 'assessor', 'supervisor'];
  for (const role of roles) {
    const { phone } = await staff([role]);
    expect(result(await phone.get('/audit')), role).toEqual([403, 'FORBIDDEN']);
  }
});
