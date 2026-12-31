import { readFileSync } from 'node:fs';
import { dayInIndia } from '@caresim/contracts';
import { afterAll, afterEach, describe, expect, test } from 'vitest';
import { now, setNow } from '../../clock.ts';
import type { AssignmentDoc, AttemptDoc, AuditDoc, NotificationDoc, VersionDoc } from '../../data/collections.ts';
import { migrate } from '../../data/migrations.ts';
import { newId } from '../../ids.ts';
import { centreTools } from '../../test/centre.ts';
import { PASSWORD, type Phone, signInServer } from '../../test/people.ts';
import { attemptOf, BATH } from '../../test/practice.ts';
import { testDatabase } from '../../test/server.ts';
import { saveScenario } from '../../test/studio.ts';
import { ACTS, type Act, LIFE, type Status } from './life.ts';
import { createAssignments } from './service.ts';

const database = await testDatabase();
const { db } = database;
await migrate(db);
const { server, person } = await signInServer(database);
const { staff, batch, newVisitor, archive, raw } = centreTools({ db, server, person });
afterEach(() => setNow());
afterAll(async () => {
  await server.close();
  await database.close();
});

const DAY = 86_400_000;
/** A day in India, so many days from today. */
const day = (from: number) => dayInIndia(new Date(now().getTime() + from * DAY));
const docOf = (_id: string) => db.collection<AssignmentDoc>('assignments').findOne({ _id });
const set = (name: string, _id: string, to: Record<string, unknown>) => raw(name).updateOne({ _id }, { $set: to });

/** A trainer, a batch of trainees who can sign in, and a published scenario in English and Marathi. */
async function classroom(trainees = 2) {
  const trainer = await staff(['trainer'], { name: 'Kavita Deshmukh' });
  const { centreId } = trainer;
  const people = [];
  for (let i = 0; i < trainees; i++) {
    const who = await person({ centreId, name: `Trainee ${i + 1}` });
    const phone = newVisitor();
    await phone.signIn(who.login);
    people.push({ ...who, phone });
  }
  const batchId = await batch(centreId, [trainer], people);
  const version = await saveScenario(db, { centreId, authorId: trainer.userId });
  return { trainer, centreId, people, batchId, version };
}
type Room = Awaited<ReturnType<typeof classroom>>;
const guided = ({ batchId, version }: Room, more = {}) => ({
  ...{
    id: newId(),
    scenarioId: version.scenarioId,
    version: version.n,
    batchId,
    mode: 'guided',
    languages: ['en', 'mr'],
  },
  ...{ inputs: 'both', due: day(7), camera: 'off', supervised: false, hints: true },
  ...more,
});
const independent = (room: Room, more = {}) => guided(room, { mode: 'independent', hints: false, ...more });
const make = async (phone: Phone, body: object) => (await phone.post('/assignments', body)).answer;
async function opened(room: Room, body: object = guided(room)): Promise<string> {
  const { id } = await make(room.trainer.phone, body);
  const { status, answer } = await room.trainer.phone.post(`/assignments/${id}/open`);
  if (status !== 200) throw new Error(`Not opened: ${JSON.stringify(answer)}`);
  return id;
}
const tried = async (
  room: Room,
  assignmentId: string,
  who: number,
  more: Partial<AttemptDoc> = {},
): Promise<string> => {
  const traineeId = room.people[who]?.userId ?? '';
  const { centreId, batchId, version } = room;
  const doc = attemptOf(version, {
    centreId,
    traineeId,
    batchId,
    assignmentId,
    kind: 'assigned',
    spokenTurns: 1,
    n: 1,
    ...more,
  });
  await raw('attempts').insertOne({ ...doc });
  return doc._id;
};
const wrong = (field: string, problem: string) => ({
  code: 'VALIDATION_FAILED',
  details: { fields: [{ field, problem }] },
});

describe('the table of SDD 5.2', () => {
  test('is the one of the design', () => {
    const design = readFileSync(new URL('../../../../../docs/02-system-design.md', import.meta.url), 'utf8');
    const section = design.split('### 5.2 Assignment')[1]?.split('### 5.3')[0] ?? '';
    const rows = [...section.matchAll(/^\| (draft|open|closed) \| (\w+) \|/gm)].map(([, from, to]) => ({ from, to }));
    expect(ACTS.map((act) => LIFE[act])).toEqual(rows);
  });

  test('every act in every state, by everybody', { timeout: 30_000 }, async () => {
    const room = await classroom(1);
    const { centreId, trainer } = room;
    const callers: readonly [string, Phone, string | undefined][] = [
      ['the trainer', trainer.phone, undefined],
      // Another trainer's batch does not exist for them.
      ['another trainer', (await staff(['trainer'], { centreId })).phone, 'NOT_FOUND'],
      ['a manager', (await staff(['manager'], { centreId })).phone, 'FORBIDDEN'],
      // A manager reads every batch, and sets nothing in one that they do not train.
      ['a manager who trains others', (await staff(['manager', 'trainer'], { centreId })).phone, 'NOT_FOUND'],
      ['a reviewer', (await staff(['reviewer'], { centreId })).phone, 'FORBIDDEN'],
      ['a trainee', room.people[0]?.phone ?? trainer.phone, 'FORBIDDEN'],
    ];
    const { id } = await make(trainer.phone, guided(room));
    const does = (phone: Phone, act: Act) =>
      phone.post(`/assignments/${id}/${act}`, act === 'reopen' ? { due: day(9) } : undefined);
    for (const [name, phone, why] of callers) {
      for (const status of ['draft', 'open', 'closed'] satisfies Status[]) {
        for (const act of ACTS) {
          await set('assignments', id, { status });
          const { answer } = await does(phone, act);
          const { from, to } = LIFE[act];
          const code = why ?? (from === status ? undefined : 'INVALID_STATE');
          expect([name, status, act, answer.code]).toEqual([name, status, act, code]);
          expect((await docOf(id))?.status).toBe(code ? status : to);
          if (code === 'INVALID_STATE') expect(answer.details).toEqual({ status });
        }
      }
    }
  });
});

describe('setting a visit', () => {
  test('a draft, seen by the trainer only. Once it is open, everybody in the batch sees it and is told once', async () => {
    const room = await classroom();
    const { trainer, people, version, batchId } = room;
    const body = guided(room);
    const { status, answer } = await trainer.phone.post('/assignments', body);
    expect([status, answer]).toEqual([
      201,
      { ...body, rev: expect.any(Number), status: 'draft', title: BATH.text.en?.title, exceptions: [] },
    ]);
    // The same request again gives the first result. Another one under this ID does not.
    expect(await make(trainer.phone, body)).toEqual(answer);
    expect((await make(trainer.phone, { ...body, due: day(8) })).code).toBe('ID_IN_USE');
    // Also if somebody has left the batch since.
    const forBoth = guided(room, { recipientIds: people.map(({ membershipId }) => membershipId) });
    const made = await make(trainer.phone, forBoth);
    await raw('batches').updateOne({ _id: batchId }, { $pull: { memberIds: people[1]?.userId } } as object);
    expect(await make(trainer.phone, forBoth)).toEqual(made);
    await raw('batches').updateOne({ _id: batchId }, { $push: { memberIds: people[1]?.userId } } as object);
    const [first] = people;
    expect((await first?.phone.get(`/assignments/${body.id}`))?.answer.code).toBe('NOT_FOUND');
    expect((await first?.phone.get('/assignments'))?.answer.items).toEqual([]);

    expect((await trainer.phone.post(`/assignments/${body.id}/open`)).answer.status).toBe('open');
    const told = await db
      .collection<NotificationDoc>('notifications')
      .find({ link: `/visits/${body.id}` })
      .toArray();
    expect(told.map(({ userId }) => userId).sort()).toEqual(people.map(({ userId }) => userId).sort());
    expect(told[0]).toMatchObject({ kind: 'visit_ready', about: { mr: BATH.text.mr?.title } });

    const seen = (await first?.phone.get(`/assignments/${body.id}`))?.answer;
    expect(seen).toMatchObject({ status: 'open', version: version.n, batchId, due: body.due, myStatus: 'not_started' });
    expect(seen.briefing).toBe(BATH.text.en?.briefing);
    // Which scenario it is, is for whoever sets visits.
    expect(seen).not.toHaveProperty('scenarioId');
    expect(seen.recorded).toEqual([
      'What you write or say, as text, and what is answered. Your voice is not kept. Your trainer can read the text',
      'When you go on with the visit on another device',
    ]);
    // Closing and opening again tells nobody a second time.
    await trainer.phone.post(`/assignments/${body.id}/close`);
    await trainer.phone.post(`/assignments/${body.id}/reopen`, { due: day(9) });
    expect(await db.collection('notifications').countDocuments({ link: `/visits/${body.id}` })).toBe(2);
    const log = await db.collection<AuditDoc>('audit').find({ 'target.id': body.id }).sort({ _id: 1 }).toArray();
    expect(log.map(({ action, before, after }) => [action, before?.status, after?.status, after?.due])).toEqual([
      ['assignments.create', undefined, 'draft', body.due],
      ['assignments.open', 'draft', 'open', undefined],
      ['assignments.close', 'open', 'closed', undefined],
      ['assignments.reopen', 'closed', 'open', day(9)],
    ]);
  });

  test('version 3 is published while version 2 is set: the trainees still get version 2', async () => {
    const room = await classroom(1);
    const { trainer, version, people } = room;
    const { scenarioId } = version;
    await set('scenarioVersions', version._id, { n: 2 });
    await set('scenarios', scenarioId, { 'versions.0.n': 2, lastNumber: 2 });
    const id = await opened(room, guided(room, { version: 2 }));
    const content = { ...BATH, text: { ...BATH.text, en: { ...BATH.text.en, title: 'Version 3', briefing: 'New' } } };
    const third = { ...version, _id: newId(), n: 3, content, status: 'approved' as const };
    await db.collection<VersionDoc>('scenarioVersions').insertOne(third);
    await raw('scenarios').updateOne(
      { _id: scenarioId },
      { $push: { versions: { n: 3, status: 'approved', updated: new Date() } } as never },
    );
    expect((await trainer.phone.confirmed('versions.publish', scenarioId, undefined, {}, 3)).answer.status).toBe(
      'published',
    );

    const phone = people[0]?.phone ?? trainer.phone;
    const seen = (await phone.get(`/assignments/${id}`)).answer;
    expect([seen.version, seen.title, seen.briefing]).toEqual([2, BATH.text.en?.title, BATH.text.en?.briefing]);
    const start = await phone.post('/attempts', { id: newId(), kind: 'assigned', assignmentId: id, language: 'en' });
    expect(start.status).toBe(201);
    const attempt = await db.collection<AttemptDoc>('attempts').findOne({ _id: start.answer.id });
    expect(attempt?.versionId).toBe(version._id);
  });

  test('what cannot be set is refused, each with its reason, and nothing is saved', async () => {
    const room = await classroom();
    const { trainer, centreId, version } = room;
    const outsider = await person({ centreId });
    const elsewhere = await classroom(1);
    const refused = async (body: object) => {
      const { code, details } = await make(trainer.phone, body);
      return { code, ...(details ? { details } : {}) };
    };
    expect(await refused(guided(room, { due: day(-1) }))).toEqual(wrong('due', 'passed'));
    expect(await refused(guided(room, { languages: ['en', 'hi'] }))).toEqual({
      ...{ code: 'LANGUAGE_NOT_READY', details: { languages: ['hi'] } },
    });
    expect(await refused(guided(room, { batchId: elsewhere.batchId }))).toEqual({ code: 'NOT_FOUND' });
    expect(await refused(guided(room, { scenarioId: elsewhere.version.scenarioId }))).toEqual({ code: 'NOT_FOUND' });
    expect(await refused(guided(room, { version: 9 }))).toEqual({ code: 'NOT_FOUND' });
    expect(await refused(guided(room, { recipientIds: [elsewhere.people[0]?.membershipId] }))).toEqual({
      code: 'NOT_FOUND',
    });
    expect(await refused(guided(room, { recipientIds: [outsider.membershipId] }))).toEqual(
      wrong('recipientIds.0', 'not_in_batch'),
    );
    expect(await refused(guided(room, { limit: 2 }))).toEqual(wrong('limit', 'only_independent'));
    expect(await refused(guided(room, { camera: 'presence' }))).toEqual(wrong('camera', 'only_independent'));
    expect(await refused(guided(room, { supervised: true }))).toEqual(wrong('supervised', 'only_independent'));
    expect(await refused(independent(room, { hints: true }))).toEqual(wrong('hints', 'only_guided'));
    for (const status of ['draft', 'in_review', 'approved', 'suspended', 'retired']) {
      await set('scenarioVersions', version._id, { status });
      expect(await refused(guided(room))).toEqual({ code: 'INVALID_STATE', details: { status } });
    }
    expect(await db.collection('assignments').countDocuments({ centreId })).toBe(0);
  });

  test('today is still in time, in India and not in London', async () => {
    setNow(new Date('2026-12-27T20:00:00.000Z')); // Half past one at night on the 28th.
    const room = await classroom(1);
    expect((await make(room.trainer.phone, guided(room, { due: '2026-12-27' }))).code).toBe('VALIDATION_FAILED');
    expect((await make(room.trainer.phone, guided(room, { due: '2026-12-28' }))).status).toBe('draft');
  });

  test('a draft waits too long: opening looks at everything again', async () => {
    const room = await classroom(1);
    const { trainer, version, centreId, batchId } = room;
    const manager = await staff(['manager'], { centreId });
    const { id } = await make(trainer.phone, guided(room));
    const open = async () => (await trainer.phone.post(`/assignments/${id}/open`)).answer;
    await set('assignments', id, { due: day(-1) });
    expect(await open()).toMatchObject(wrong('due', 'passed'));
    await set('assignments', id, { due: day(1) });
    await set('scenarioVersions', version._id, { status: 'suspended' });
    expect(await open()).toMatchObject({ code: 'INVALID_STATE', details: { status: 'suspended' } });
    await set('scenarioVersions', version._id, { status: 'published' });
    await set('centres', centreId, { languages: ['en'] });
    expect(await open()).toMatchObject({ code: 'LANGUAGE_NOT_READY', details: { languages: ['mr'] } });
    await set('centres', centreId, { languages: ['en', 'mr'] });
    expect((await archive(manager.phone, batchId)).status).toBe(200);
    expect(await open()).toMatchObject({ code: 'INVALID_STATE', details: { status: 'archived' } });
    expect((await docOf(id))?.status).toBe('draft');
  });

  test('opening a visit and retiring its scenario or archiving its batch never both happen', {
    timeout: 30_000,
  }, async () => {
    for (let i = 0; i < 6; i++) {
      const room = await classroom(1);
      const { trainer, version, centreId, batchId } = room;
      const manager = await staff(['manager'], { centreId });
      const { id } = await make(trainer.phone, guided(room));
      const open = trainer.phone.post(`/assignments/${id}/open`);
      const other =
        i % 2 ? manager.phone.confirmed('versions.retire', version.scenarioId) : archive(manager.phone, batchId);
      const codes = (await Promise.all([open, other])).map(({ answer }) => answer.code).filter(Boolean);
      expect(['INVALID_STATE', 'HAS_OPEN_WORK']).toContain(codes[0]);
      expect(codes).toHaveLength(1);
    }
  });
});

describe('tries (SDD 5.4)', () => {
  test('an independent visit without a number has that of the centre, and so has one changed to null', async () => {
    const room = await classroom(1);
    const { trainer, centreId } = room;
    await set('centres', centreId, { independentLimit: 2 });
    const plain = await opened(room, independent(room));
    const { id, rev, limit } = await make(trainer.phone, independent(room, { limit: 5 }));
    expect(limit).toBe(5);
    const changed = await trainer.phone.call('PATCH', `/assignments/${id}`, { rev, limit: null });
    expect(changed.answer.limit).toBe(2);
    await trainer.phone.post(`/assignments/${id}/open`);
    const phone = room.people[0]?.phone ?? trainer.phone;
    for (const assignmentId of [plain, id]) {
      const start = () => phone.post('/attempts', { id: newId(), kind: 'assigned', assignmentId, language: 'en' });
      await tried(room, assignmentId, 0, { status: 'abandoned' });
      expect((await phone.get(`/assignments/${assignmentId}`)).answer).toMatchObject({ limit: 2, attemptsLeft: 1 });
      await tried(room, assignmentId, 0, { status: 'completed' });
      // A safety stop, and a visit without a word, cost nothing.
      await tried(room, assignmentId, 0, { status: 'stopped' });
      await tried(room, assignmentId, 0, { status: 'abandoned', spokenTurns: 0 });
      expect((await start()).answer.code).toBe('ATTEMPT_LIMIT');
      expect((await phone.get(`/assignments/${assignmentId}`)).answer.attemptsLeft).toBe(0);
    }
  });

  test('trying the scenario out counts nowhere: no try, no progress, no begun visit', async () => {
    const room = await classroom(1);
    const { trainer, centreId } = room;
    const id = await opened(room, independent(room));
    const { userId = '', phone = trainer.phone } = room.people[0] ?? {};
    const set = await docOf(id);
    const ask = { scenarioId: set?.scenarioId ?? '', n: set?.version ?? 0 };
    const version = await db.collection<VersionDoc>('scenarioVersions').findOne(ask);
    if (!version) throw new Error('Nothing is set');
    const of = { centreId, traineeId: userId, kind: 'preview' as const, spokenTurns: 3 };
    for (const status of ['active', 'completed'] as const)
      await db.collection<AttemptDoc>('attempts').insertOne(attemptOf(version, { ...of, status }));
    const { limit, attemptsLeft, myStatus, openAttemptId } = (await phone.get(`/assignments/${id}`)).answer;
    expect([attemptsLeft, myStatus, openAttemptId]).toEqual([limit, 'not_started', undefined]);
    const [where] = (await trainer.phone.get(`/assignments/${id}/progress`)).answer.items;
    expect([where.status, where.attemptIds]).toEqual(['not_started', []]);
  });

  test('a guided visit has no number, and what it had as an independent one is left behind', async () => {
    const room = await classroom(1);
    const { phone } = room.trainer;
    const { id, rev } = await make(phone, independent(room, { limit: 5, camera: 'presence', supervised: true }));
    const { answer } = await phone.call('PATCH', `/assignments/${id}`, { rev, mode: 'guided', hints: true });
    expect(answer).toMatchObject({ mode: 'guided', camera: 'off', supervised: false, hints: true });
    expect(answer.limit).toBeUndefined();
    expect((await docOf(id))?.limit).toBeUndefined();
    const back = await phone.call('PATCH', `/assignments/${id}`, { rev: answer.rev, mode: 'independent' });
    expect(back.answer).toMatchObject({ mode: 'independent', limit: 3, hints: false });
  });
});

describe('more for one person', () => {
  test('stands beside the settings: they alone have it, and only they see that they have it', async () => {
    const room = await classroom();
    const [first, second] = room.people;
    if (!first || !second) throw new Error('Nobody');
    const exceptions = [{ traineeId: first.membershipId, due: day(14), limit: 4 }];
    const id = await opened(room, independent(room, { limit: 2, exceptions }));
    const seen = async ({ phone }: { phone: Phone }) => (await phone.get(`/assignments/${id}`)).answer;
    expect(await seen(room.trainer)).toMatchObject({ due: day(7), limit: 2, exceptions });
    expect(await seen(first)).toMatchObject({ due: day(14), limit: 4, attemptsLeft: 4 });
    const other = await seen(second);
    expect(other).toMatchObject({ due: day(7), limit: 2, attemptsLeft: 2 });
    expect([other.exceptions, other.recipientIds]).toEqual([undefined, undefined]);
    expect((await docOf(id))?.exceptions).toEqual([{ traineeId: first.userId, due: day(14), limit: 4 }]);
  });

  test('is more, for somebody who has the visit, and is gone once everybody has as much', async () => {
    const room = await classroom();
    const { phone } = room.trainer;
    const [first, second] = room.people.map(({ membershipId }) => membershipId);
    const only = independent(room, { limit: 2, recipientIds: [first] });
    expect(await make(phone, { ...only, exceptions: [{ traineeId: second, limit: 4 }] })).toMatchObject(
      wrong('exceptions.0.traineeId', 'not_a_recipient'),
    );
    expect(await make(phone, { ...only, exceptions: [{ traineeId: first, limit: 1 }] })).toMatchObject(
      wrong('exceptions.0.limit', 'less_than_all'),
    );
    expect(await make(phone, { ...only, exceptions: [{ traineeId: first, due: day(6) }] })).toMatchObject(
      wrong('exceptions.0.due', 'less_than_all'),
    );
    const id = await opened(room, { ...only, exceptions: [{ traineeId: first, limit: 4, due: day(9) }] });
    const change = async (body: object) =>
      (await phone.call('PATCH', `/assignments/${id}`, { rev: (await docOf(id))?.rev, ...body })).answer;
    expect((await change({ limit: 4 })).exceptions).toEqual([{ traineeId: first, due: day(9) }]);
    expect((await change({ due: day(9) })).exceptions).toEqual([]);
  });
});

test('a day of one’s own that has passed gives nothing. One that stood there before may stay, and be taken back', async () => {
  const room = await classroom();
  const { phone, login } = room.trainer;
  const [first, second] = room.people.map(({ membershipId }) => membershipId);
  const START = now().getTime();
  const old = { traineeId: first, due: day(3) };
  const id = await opened(room, guided(room, { due: day(1), exceptions: [old] }));
  setNow(new Date(START + 5 * DAY));
  await phone.signIn(login, PASSWORD);
  const change = async (exceptions: object[]) =>
    (await phone.call('PATCH', `/assignments/${id}`, { rev: (await docOf(id))?.rev, exceptions })).answer;
  expect(await change([old, { traineeId: second, due: day(-2) }])).toMatchObject(wrong('exceptions.1.due', 'passed'));
  expect(await change([{ ...old, due: day(-1) }])).toMatchObject(wrong('exceptions.0.due', 'passed'));
  const later = { traineeId: second, due: day(2) };
  expect((await change([old, later])).exceptions).toEqual([old, later]);
  expect((await change([later])).exceptions).toEqual([later]);
});

test('somebody who was moved after they began still reaches that visit, until it is over', async () => {
  const room = await classroom();
  const [first, second] = room.people;
  if (!first || !second) throw new Error('Nobody');
  const [begun, other] = [await opened(room), await opened(room)];
  const attempt = await tried(room, begun, 0, { status: 'paused' });
  await batch(room.centreId, [room.trainer], [first]);
  await set('batches', room.batchId, { memberIds: [second.userId] });
  const see = async (id: string) => (await first.phone.get(`/assignments/${id}`)).answer;
  const listed = async () => (await first.phone.get('/assignments')).answer.items.map((one: { id: string }) => one.id);
  expect(await see(begun)).toMatchObject({ id: begun, myStatus: 'open' });
  expect(await listed()).toEqual([begun]);
  // One not begun is no longer theirs, and somebody else's attempt opens nothing.
  expect((await see(other)).code).toBe('NOT_FOUND');
  await tried(room, other, 1, { status: 'active' });
  expect((await see(other)).code).toBe('NOT_FOUND');
  // Their old trainer still sees where they are.
  const { items } = (await room.trainer.phone.get(`/assignments/${begun}/progress`)).answer;
  expect(items.map((one: { trainee: object; status: string }) => [one.trainee, one.status])).toContainEqual([
    { id: first.membershipId, name: 'Trainee 1' },
    'open',
  ]);
  await set('attempts', attempt, { status: 'completed' });
  expect([(await see(begun)).code, await listed()]).toEqual(['NOT_FOUND', []]);
});

test('a manager who is a trainee in the batch sees their own side of a visit, and of all others everything', async () => {
  const room = await classroom();
  const both = await staff(['manager', 'trainee'], { centreId: room.centreId });
  const batchId = await batch(room.centreId, [room.trainer], [both]);
  const own = await opened(room, guided(room, { batchId }));
  const seen = (await both.phone.get(`/assignments/${own}`)).answer;
  expect(seen).toMatchObject({ myStatus: 'not_started', briefing: BATH.text.en?.briefing });
  expect(seen.recorded.length).toBeGreaterThan(0);
  expect(seen).not.toHaveProperty('exceptions');
  const others = (await both.phone.get(`/assignments/${await opened(room)}`)).answer;
  expect(others).toMatchObject({ exceptions: [], scenarioId: room.version.scenarioId });
  expect(others).not.toHaveProperty('myStatus');
  // Before it is open it is not theirs yet.
  const draft = (await make(room.trainer.phone, guided(room, { batchId }))).id;
  expect((await both.phone.get(`/assignments/${draft}`)).answer).not.toHaveProperty('myStatus');
});

test('INV-09 a message about a visit goes to nobody outside the batch it was set for', async () => {
  const [room, elsewhere] = [await classroom(), await classroom()];
  await batch(room.centreId, [room.trainer], [await person({ centreId: room.centreId })]);
  const id = await opened(room);
  const told = await db
    .collection<NotificationDoc>('notifications')
    .find({ link: `/visits/${id}` })
    .toArray();
  expect(told.map(({ userId }) => userId).sort()).toEqual(room.people.map(({ userId }) => userId).sort());
  expect(told.some(({ userId }) => elsewhere.people.some((one) => one.userId === userId))).toBe(false);
});

test('what stands before the visit comes in a language it was set in, also for somebody whose app speaks another', async () => {
  // Nobody can choose Marathi for the app yet, so this asks the service itself.
  const service = createAssignments(database);
  const room = await classroom(1);
  const caller = { userId: room.people[0]?.userId ?? '', centreId: room.centreId, roles: ['trainee' as const] };
  const reads = async (languages: string[]) => {
    const id = await opened(room, guided(room, { languages }));
    const { title, briefing, contentNote } = await service.get(caller, id, 'mr');
    return { title, briefing, contentNote };
  };
  const wordsOf = (language: string) => {
    const { title, briefing, contentNote } = BATH.text[language] ?? {};
    return { title, briefing, contentNote };
  };
  expect(await reads(['en', 'mr'])).toEqual(wordsOf('mr'));
  expect(await reads(['en'])).toEqual(wordsOf('en'));
});

test('opening again gives time and never takes any', async () => {
  const room = await classroom();
  const { phone } = room.trainer;
  const id = await opened(room);
  await phone.post(`/assignments/${id}/close`);
  const again = async (due: string) => (await phone.post(`/assignments/${id}/reopen`, { due })).answer;
  expect(await again(day(6))).toMatchObject(wrong('due', 'not_later'));
  // A language that the centre has switched off since stops a draft, and an open one that was closed.
  const languages = (to: string[]) => set('centres', room.centreId, { languages: to });
  const { id: draft, rev } = await make(phone, guided(room));
  await languages(['en']);
  const notReady = { code: 'LANGUAGE_NOT_READY', details: { languages: ['mr'] } };
  expect(await again(day(7))).toMatchObject(notReady);
  expect((await phone.post(`/assignments/${draft}/open`)).answer).toMatchObject(notReady);
  const changed = await phone.call('PATCH', `/assignments/${draft}`, { rev, languages: ['mr'] });
  expect(changed.answer).toMatchObject(notReady);
  await languages(['en', 'mr']);
  expect(await again(day(7))).toMatchObject({ status: 'open', due: day(7) });
});

describe('changing one', () => {
  test('a draft may change in everything but its scenario', async () => {
    const room = await classroom();
    const { trainer, centreId, people } = room;
    const other = await batch(centreId, [trainer], people.slice(1));
    const { id, rev } = await make(trainer.phone, guided(room, { recipientIds: [people[1]?.membershipId] }));
    const { answer } = await trainer.phone.call('PATCH', `/assignments/${id}`, {
      ...{ rev, batchId: other, languages: ['mr', 'mr'], inputs: 'voice', due: day(3), recipientIds: null },
    });
    expect(answer).toMatchObject({ batchId: other, languages: ['mr'], inputs: 'voice', due: day(3) });
    expect(answer.recipientIds).toBeUndefined();
    // An old page hears it, whatever else is wrong with what it sends.
    const late = await trainer.phone.call('PATCH', `/assignments/${id}`, { rev, due: day(-3) });
    expect(late.answer.code).toBe('EDIT_CONFLICT');
    // Somebody who is not in the new batch would never see it.
    const back = { rev: answer.rev, recipientIds: [people[1]?.membershipId], batchId: room.batchId };
    const again = await trainer.phone.call('PATCH', `/assignments/${id}`, back);
    expect(again.status).toBe(200);
    await set('batches', other, { memberIds: [] });
    const lost = await trainer.phone.call('PATCH', `/assignments/${id}`, { rev: again.answer.rev, batchId: other });
    expect(lost.answer).toMatchObject(wrong('recipientIds.0', 'not_in_batch'));
  });

  test('more for somebody who no longer gets the draft is gone, and does not stand in the way of others', async () => {
    const room = await classroom();
    const { phone } = room.trainer;
    const [first = '', second = ''] = room.people.map(({ membershipId }) => membershipId);
    const change = async (id: string, body: object) =>
      (await phone.call('PATCH', `/assignments/${id}`, { rev: (await docOf(id))?.rev, ...body })).answer;
    const more = { recipientIds: [first], exceptions: [{ traineeId: first, due: day(9) }] };
    const { id } = await make(phone, guided(room, more));
    expect((await change(id, { recipientIds: [second] })).exceptions).toEqual([]);
    await phone.post(`/assignments/${id}/open`);
    const own = [{ traineeId: second, due: day(9) }];
    expect((await change(id, { exceptions: own })).exceptions).toEqual(own);
    // The same for a draft that goes to another batch.
    const other = await batch(room.centreId, [room.trainer], room.people.slice(1));
    const moved = await make(phone, guided(room, { exceptions: more.exceptions }));
    expect((await change(moved.id, { batchId: other })).exceptions).toEqual([]);
  });

  test('once it is open: only a later day, more tries and more for one person', async () => {
    const room = await classroom();
    const { phone } = room.trainer;
    const id = await opened(room, independent(room, { limit: 3 }));
    const change = async (body: object) =>
      (await phone.call('PATCH', `/assignments/${id}`, { rev: (await docOf(id))?.rev, ...body })).answer;
    for (const body of [
      ...[{ batchId: room.batchId }, { mode: 'guided' }, { languages: ['en'] }, { inputs: 'text' }, { hints: false }],
      ...[{ camera: 'presence' }, { supervised: true }, { recipientIds: null }],
    ])
      expect(await change(body)).toMatchObject({ code: 'INVALID_STATE', details: { status: 'open' } });
    expect(await change({ due: day(6) })).toMatchObject(wrong('due', 'not_later'));
    expect(await change({ limit: 2 })).toMatchObject(wrong('limit', 'not_more'));
    expect(await change({ due: day(8), limit: 4 })).toMatchObject({ due: day(8), limit: 4 });
    await phone.post(`/assignments/${id}/close`);
    expect(await change({ due: day(9) })).toMatchObject({ code: 'INVALID_STATE', details: { status: 'closed' } });
  });

  test('the log names people by their IDs in this centre, and only what was changed', async () => {
    const room = await classroom();
    const [first] = room.people;
    const id = await opened(room);
    const exceptions = [{ traineeId: first?.membershipId, due: day(9) }];
    await room.trainer.phone.call('PATCH', `/assignments/${id}`, { rev: (await docOf(id))?.rev, exceptions });
    const entry = await db.collection<AuditDoc>('audit').findOne({ action: 'assignments.update', 'target.id': id });
    expect([entry?.before, entry?.after]).toEqual([
      { exceptions: [] },
      { exceptions: [`${first?.membershipId} ${day(9)}`] },
    ]);
  });
});

describe('where everybody is', () => {
  test('not started, open, done, late, reviewed. The day closes nothing, and late work is marked', async () => {
    const room = await classroom(6);
    const id = await opened(room, independent(room, { due: day(1), limit: 5 }));
    const START = now().getTime();
    const at = (days: number) => ({ lastTurnAt: new Date(START + days * DAY) });
    setNow(new Date(START + 3 * DAY));
    // Three days later everybody signs in again.
    await room.trainer.phone.signIn(room.trainer.login, PASSWORD);
    for (const { phone, login } of room.people) await phone.signIn(login);
    const ids = [
      [],
      [await tried(room, id, 1, { status: 'active', ...at(3) })],
      // The first one was in time.
      [
        await tried(room, id, 2, { status: 'completed', ...at(0) }),
        await tried(room, id, 2, { status: 'debriefed', ...at(3) }),
      ],
      [await tried(room, id, 3, { status: 'completed', ...at(3) })],
      [await tried(room, id, 4, { status: 'reviewed', ...at(3) })],
      [await tried(room, id, 5, { status: 'abandoned', ...at(0) })],
    ];
    await tried(room, id, 0, { status: 'stopped', ...at(0) });
    const { phone } = room.trainer;
    const { items } = (await phone.get(`/assignments/${id}/progress`)).answer;
    // Two IDs of the same millisecond have no order.
    for (const item of items) item.attemptIds.sort();
    expect(items).toEqual(
      ['not_started', 'open', 'done', 'late', 'reviewed', 'not_started'].map((status, i) => ({
        ...{
          trainee: { id: room.people[i]?.membershipId, name: `Trainee ${i + 1}` },
          status,
          attemptIds: ids[i]?.sort(),
        },
      })),
    );
    expect((await docOf(id))?.status).toBe('open');
    // The day has passed, and whoever comes late still gets in. They see the same as their trainer.
    const late = room.people[0]?.phone ?? phone;
    const start = await late.post('/attempts', { id: newId(), kind: 'assigned', assignmentId: id, language: 'en' });
    expect(start.status).toBe(201);
    expect((await room.people[3]?.phone.get(`/assignments/${id}`))?.answer.myStatus).toBe('late');
  });

  test('a manager sees it too, and nobody else does', async () => {
    const room = await classroom(1);
    const { centreId } = room;
    const id = await opened(room);
    const ask = async (phone: Phone) => (await phone.get(`/assignments/${id}/progress`)).answer;
    expect((await ask((await staff(['manager'], { centreId })).phone)).items).toHaveLength(1);
    expect((await ask((await staff(['trainer'], { centreId })).phone)).code).toBe('NOT_FOUND');
    expect((await ask(room.people[0]?.phone ?? room.trainer.phone)).code).toBe('FORBIDDEN');
    // A trainer who is a trainee of this batch sees their own visit, and not where the others are.
    const both = await staff(['trainer', 'trainee'], { centreId });
    await raw('batches').updateOne({ _id: room.batchId }, { $push: { memberIds: both.userId } as never });
    expect((await both.phone.get(`/assignments/${id}`)).answer.myStatus).toBe('not_started');
    expect((await ask(both.phone)).code).toBe('NOT_FOUND');
  });
});

test('the list: by state and by batch, and only what is one’s own', async () => {
  const room = await classroom();
  const { trainer, centreId, people } = room;
  const [first, second] = people;
  const other = await batch(centreId, [trainer], people.slice(0, 1));
  const all = await opened(room);
  const one = await opened(room, guided(room, { recipientIds: [second?.membershipId] }));
  const { id: draft } = await make(trainer.phone, guided(room, { batchId: other }));
  const ids = async (phone: Phone | undefined, query = {}) =>
    (await phone?.get(`/assignments?${new URLSearchParams(query)}`))?.answer.items.map((x: { id: string }) => x.id);
  expect(await ids(trainer.phone)).toEqual([draft, one, all]);
  expect(await ids(trainer.phone, { status: 'open' })).toEqual([one, all]);
  expect(await ids(trainer.phone, { batchId: other })).toEqual([draft]);
  expect(await ids(first?.phone)).toEqual([all]);
  expect(await ids(second?.phone)).toEqual([one, all]);
  expect(await ids(second?.phone, { status: 'draft' })).toEqual([]);
  expect(await ids((await staff(['manager'], { centreId })).phone)).toEqual([draft, one, all]);
  expect(await ids((await staff(['trainer'], { centreId })).phone)).toEqual([]);
});

describe('what a trainee knows before a visit', () => {
  const WORDING = { '0193f2a0-0000-7010-8000-000000000001': { en: 'Asks before acting', mr: 'आधी विचारणे' } };

  test('INV-01 whom they will meet and what they practise: names, ages and the centre’s own goals, no more', async () => {
    const room = await classroom(1);
    const { phone = room.trainer.phone } = room.people[0] ?? {};
    const official = BATH.criteria.find(({ kind }) => kind === 'official')?.id ?? '';
    await set('scenarioVersions', room.version._id, { goalWording: { ...WORDING, [official]: { en: 'Not ours' } } });
    const id = await opened(room);
    const { answer: one } = await phone.get(`/assignments/${id}`);
    const { answer: list, text } = await phone.get('/assignments');
    const ahead = { people: [{ name: 'Mr. Joshi', age: 78 }], practise: ['Asks before acting'] };
    expect(one).toMatchObject(ahead);
    expect(list.items).toEqual([expect.objectContaining(ahead)]);
    for (const { id: fact, visibility } of BATH.facts) if (visibility === 'hidden') expect(text).not.toContain(fact);
    expect(text).not.toMatch(/persona|teacher|guardTerms|fear_of|rubric|not to be caught/i);
    // Whoever sets visits has the scenario itself.
    const forTrainer = (await room.trainer.phone.get(`/assignments/${id}`)).answer;
    for (const field of ['people', 'practise', 'trainers', 'openAttemptId'])
      expect(forTrainer).not.toHaveProperty(field);
  });

  test('INV-01 a goal that names what he hides is not shown', async () => {
    const room = await classroom(1);
    const { phone = room.trainer.phone } = room.people[0] ?? {};
    const [first = '', second = ''] = BATH.criteria.filter(({ kind }) => kind === 'centre').map(({ id }) => id);
    const term = BATH.facts.find(({ visibility }) => visibility === 'hidden')?.guardTerms.en?.[0] ?? '';
    expect([second, term]).not.toContain('');
    const goalWording = {
      [first]: { en: `Finds out about his ${term.toUpperCase()}.` },
      [second]: { en: 'Greets him' },
    };
    await set('scenarioVersions', room.version._id, { goalWording });
    const { answer } = await phone.get(`/assignments/${await opened(room)}`);
    expect(answer.practise).toEqual(['Greets him']);
  });

  test('INV-09 who can read it: the trainers of that batch now, by name, and nobody else', async () => {
    const room = await classroom(1);
    const { centreId, trainer, people, batchId } = room;
    const [second, gone, other, elsewhere] = [
      await staff(['trainer'], { centreId }),
      await staff(['trainer'], { centreId }),
      await staff(['trainer'], { centreId }),
      await staff(['trainer']),
    ];
    const name = (userId: string, to: string) => raw('memberships').updateOne({ userId }, { $set: { name: to } });
    await name(trainer.userId, 'Kavita');
    await name(second.userId, 'Arun');
    await name(gone.userId, 'Left');
    await name(elsewhere.userId, 'Of another centre');
    await batch(centreId, [other], []);
    await set('batches', batchId, { trainerIds: [trainer, second, gone, elsewhere].map(({ userId }) => userId) });
    await raw('memberships').updateOne({ userId: gone.userId }, { $set: { status: 'removed' } });
    const id = await opened(room);
    expect((await people[0]?.phone.get(`/assignments/${id}`))?.answer.trainers).toEqual(['Kavita', 'Arun']);
  });

  test('the visit they have begun, and never somebody else’s', async () => {
    const room = await classroom();
    const id = await opened(room);
    const see = async (who: number) => (await room.people[who]?.phone.get(`/assignments/${id}`))?.answer;
    await tried(room, id, 0, { status: 'completed' });
    expect(await see(0)).not.toHaveProperty('openAttemptId');
    const begun = await tried(room, id, 0, { status: 'paused' });
    expect((await see(0)).openAttemptId).toBe(begun);
    expect(await see(1)).not.toHaveProperty('openAttemptId');
  });
});
