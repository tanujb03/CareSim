import { createHash } from 'node:crypto';
import type { CentreRole } from '@caresim/contracts';
import { afterAll, describe, expect, test } from 'vitest';
import { migrate } from '../../data/migrations.ts';
import { together } from '../../data/repository.ts';
import { createHandlers } from '../../handlers.ts';
import { newId } from '../../ids.ts';
import { COURSE, centreTools, email, result, trainee, type Who } from '../../test/centre.ts';
import { type Phone, signInServer } from '../../test/people.ts';
import { testDatabase, testServer } from '../../test/server.ts';

const database = await testDatabase();
const { db } = database;
await migrate(db);
const { server, person, identity } = await signInServer(database);
const { newVisitor, raw, saved, staff, batch, archive, remove, reset, invitedBy } = centreTools({ db, server, person });
afterAll(async () => {
  await server.close();
  await database.close();
});

const ids = (people: Pick<Who, 'membershipId'>[]) => people.map(({ membershipId }) => membershipId);
const make = (phone: Phone, more = {}) =>
  phone.post('/batches', { id: newId(), name: 'Batch 3', frameworkId: COURSE, trainerIds: [], memberIds: [], ...more });
const update = (phone: Phone, id: string, changes: object) => phone.call('PATCH', `/batches/${id}`, changes);
const fields = ({ answer }: { answer?: { code?: string; details?: { fields?: unknown } } }) => [
  answer?.code,
  answer?.details?.fields,
];
const wrong = (field: string, problem: string) => ['VALIDATION_FAILED', [{ field, problem }]];

/** A centre with a manager, a trainer and two trainees, and the course. */
async function centre() {
  const manager = await staff(['manager'], { name: 'Sameer Patil' });
  const { centreId } = manager;
  const trainer = await staff(['trainer'], { centreId, name: 'Kavita Deshmukh' });
  const trainees = [await person({ centreId, name: 'आशा पवार' }), await person({ centreId, name: 'Farhan Ali' })];
  const old = await batch(centreId, [trainer], [], { name: 'Batch 1' });
  return { ...manager, trainer, trainees, old };
}

describe('batches', () => {
  test('are made, read and listed, with names and the course', async () => {
    const { phone, trainer, trainees, old, centreId } = await centre();
    const sent = { id: newId(), trainerIds: ids([trainer]), memberIds: ids(trainees) };
    const { status, answer } = await make(phone, sent);
    const expected = {
      ...{ id: sent.id, rev: 0, name: 'Batch 3', memberCount: 2, status: 'active' },
      framework: { id: COURSE, code: 'HSS/Q6002', version: '2.0' },
      trainers: [{ id: trainer.membershipId, name: 'Kavita Deshmukh' }],
    };
    expect([status, answer]).toEqual([201, expected]);
    const members = trainees.map(({ membershipId }, i) => ({ id: membershipId, name: ['आशा पवार', 'Farhan Ali'][i] }));
    for (const who of [phone, trainer.phone])
      expect((await who.get(`/batches/${sent.id}`)).answer).toEqual({ ...expected, members });
    const listed = (await phone.get('/batches')).answer.items;
    expect(listed.map((b: { id: string }) => b.id).sort()).toEqual([old, sent.id].sort());
    expect(listed).toContainEqual(expected);
    // The same again gives the first, also after a change. Other contents are refused.
    await update(phone, sent.id, { rev: 0, name: 'Batch 4' });
    const again = await make(phone, sent);
    expect([again.status, again.answer.name, again.answer.rev]).toEqual([201, 'Batch 4', 1]);
    expect(result(await make(phone, { ...sent, name: 'Other' }))).toEqual([409, 'ID_IN_USE']);
    expect(await raw('audit').countDocuments({ centreId, action: 'batches.create' })).toBe(1);
  });

  test('two managers save one batch at once: the second hears who was first, and nothing is lost silently', async () => {
    const { phone, centreId, trainees, old } = await centre();
    const second = await staff(['manager'], { centreId, name: 'रेखा जाधव' });
    const answers = await Promise.all([
      update(phone, old, { rev: 0, name: 'One' }),
      update(second.phone, old, { rev: 0, memberIds: ids(trainees) }),
    ]);
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
    const first = answers[0].status === 200;
    const [lost] = answers.filter(({ status }) => status === 409);
    const by = first
      ? expect.objectContaining({ name: 'Sameer Patil' })
      : { id: second.membershipId, name: 'रेखा जाधव' };
    expect(lost?.answer).toMatchObject({ code: 'EDIT_CONFLICT', details: { by, rev: 1, at: expect.any(String) } });
    expect(await saved('batches', old)).toMatchObject({ rev: 1, name: first ? 'One' : 'Batch 1' });
  });

  test('an old page that would drop someone who was just invited is refused', async () => {
    const { phone, trainees, old } = await centre();
    await invitedBy(phone, trainee({ batchId: old }));
    expect(result(await update(phone, old, { rev: 0, memberIds: ids(trainees) }))).toEqual([409, 'EDIT_CONFLICT']);
    expect((await saved('batches', old))?.memberIds).toHaveLength(1);
  });

  test('only people who fit: the right role, still here, and not trainer and trainee at once', async () => {
    const { phone, centreId, trainer, trainees, old } = await centre();
    const [gone, helper, both] = [
      await person({ centreId }),
      await person({ login: email(), centreId, roles: ['trainer'] }),
      await person({ login: email(), centreId, roles: ['trainee', 'trainer'] }),
    ];
    await remove(phone, gone.membershipId);
    const cases: [object, unknown[]][] = [
      [{ trainerIds: ids(trainees) }, wrong('trainerIds.0', 'not_a_trainer')],
      [{ memberIds: ids([...trainees, helper]) }, wrong('memberIds.2', 'not_a_trainee')],
      [{ memberIds: ids([gone]) }, wrong('memberIds.0', 'removed')],
      [{ trainerIds: ids([trainer, both]), memberIds: ids([both]) }, wrong('trainerIds.1', 'trainer_and_trainee')],
      [{ memberIds: [newId()] }, ['NOT_FOUND', undefined]],
      [{ frameworkId: newId() }, ['NOT_FOUND', undefined]],
    ];
    const before = await raw('batches').countDocuments({ centreId });
    for (const [more, says] of cases) {
      expect(fields(await make(phone, more))).toEqual(says);
      expect(fields(await update(phone, old, { rev: 0, ...more }))).toEqual(says);
    }
    expect(fields(await update(phone, old, { rev: 0, trainerIds: [] }))).toEqual(
      wrong('trainerIds', 'needs_a_trainer'),
    );
    expect(await raw('batches').countDocuments({ centreId })).toBe(before);
    expect(await saved('batches', old)).toMatchObject({ rev: 0, trainerIds: [trainer.userId], memberIds: [] });
  });

  test('a trainer who is removed at that moment is not left in a batch', async () => {
    const { phone, centreId, trainees } = await centre();
    // Six at once, so that some of them really meet.
    const six = Array.from({ length: 6 }, () => person({ login: email(), centreId, roles: ['trainer'] }));
    await Promise.all(
      (await Promise.all(six)).map(async (leaving) => {
        const [made] = await Promise.all([
          make(phone, { trainerIds: ids([leaving]), memberIds: ids(trainees) }),
          remove(phone, leaving.membershipId),
        ]);
        const inBatches = await raw('batches').countDocuments({ centreId, trainerIds: leaving.userId });
        const status = (await saved('memberships', leaving.membershipId))?.status;
        // Whichever came first, the other was refused.
        expect([inBatches, status]).toEqual(made.status === 201 ? [1, 'active'] : [0, 'removed']);
      }),
    );
  });

  test('archiving waits for open assignments, and everything can still be read', async () => {
    const { phone, centreId, trainer, trainees } = await centre();
    const id = await batch(centreId, [trainer], trainees);
    const work = { centreId, batchId: id, rev: 0, due: '2026-12-25' };
    const [open, draft] = [
      { _id: newId(), ...work, status: 'open' },
      { _id: newId(), ...work, status: 'draft' },
    ];
    await raw('assignments').insertMany([open, draft]);
    const refused = await archive(phone, id);
    expect([refused.status, refused.answer.code, refused.answer.details]).toEqual([
      ...[409, 'HAS_OPEN_WORK'],
      { assignments: [{ id: open._id, batchId: id }] },
    ]);
    await raw('assignments').updateOne({ _id: open._id }, { $set: { status: 'closed' } });
    const done = await archive(phone, id);
    expect([done.status, done.answer.status, done.answer.rev]).toEqual([200, 'archived', 1]);
    expect((await archive(phone, id)).answer).toEqual(done.answer);
    expect(await raw('audit').countDocuments({ action: 'batches.archive', 'target.id': id })).toBe(1);
    expect((await trainer.phone.get(`/batches/${id}`)).answer).toMatchObject({ status: 'archived', memberCount: 2 });
    expect((await trainer.phone.get(`/people/${trainees[0]?.membershipId}`)).status).toBe(200);
    expect(await raw('assignments').countDocuments({ batchId: id })).toBe(2);
    const listed = async (status: string) =>
      (await phone.get(`/batches?status=${status}`)).answer.items.map((b: { id: string }) => b.id);
    expect(await listed('archived')).toEqual([id]);
    expect(await listed('active')).not.toContain(id);
  });

  test('INV-10: archiving needs a code for this batch, which works once, and never comes from the Copilot', async () => {
    const { phone, centreId, trainer } = await centre();
    const [id, other] = [await batch(centreId, [trainer]), await batch(centreId, [trainer])];
    const send = (to: string, headers = {}) => phone.post(`/batches/${to}/archive`, undefined, headers);
    const code = async () => {
      const about = { route: 'batches.archive', path: `/api/v1/batches/${id}/archive` };
      const bodyHash = createHash('sha256').update('').digest('hex');
      return { 'x-confirm': (await phone.post('/confirmations', { ...about, bodyHash })).answer.code as string };
    };
    const statuses = async () => [(await saved('batches', id))?.status, (await saved('batches', other))?.status];
    expect(result(await send(id))).toEqual([428, 'CONFIRMATION_REQUIRED']);
    expect(result(await send(other, await code()))).toEqual([403, 'CONFIRMATION_INVALID']);
    expect(result(await send(id, { ...(await code()), 'x-acting': 'copilot' }))).toEqual([403, 'COPILOT_FORBIDDEN']);
    expect(await statuses()).toEqual(['active', 'active']);
    const once = await code();
    expect((await send(id, once)).status).toBe(200);
    expect(result(await send(id, once))).toEqual([403, 'CONFIRMATION_INVALID']);
    expect(await statuses()).toEqual(['archived', 'active']);
  });

  test('a trainer sees only the batches they train, also when they learn in another', async () => {
    const { centreId, old, trainer } = await centre();
    const both = await staff(['trainer', 'trainee'], { centreId });
    const own = await batch(centreId, [both]);
    const learns = await batch(centreId, [trainer], [both]);
    expect((await both.phone.get('/batches')).answer.items.map((b: { id: string }) => b.id)).toEqual([own]);
    for (const id of [old, learns]) expect(result(await both.phone.get(`/batches/${id}`))).toEqual([404, 'NOT_FOUND']);
  });

  test('INV-22: a guest makes a batch of their own, and cannot change the prepared ones', async () => {
    const { centreId, old, userId } = await centre();
    const guests = await testServer({ handlers: createHandlers({ ...database, identity }) });
    const visit = () => ({ userId, centreId, roles: ['manager' as const], guestVisit: newId() });
    const [one, two] = [visit(), visit()];
    const send = async (as: typeof one, method: string, path: string, body?: object) => {
      const sent = body ? { body: JSON.stringify(body) } : {};
      const { status, text } = await guests.call(`/api/v1${path}`, { method, as, ...sent });
      return [status, JSON.parse(text)];
    };
    const mine = { id: newId(), name: 'Mine', frameworkId: COURSE, trainerIds: [], memberIds: [] };
    expect((await send(one, 'POST', '/batches', mine))[0]).toBe(201);
    expect((await send(one, 'PATCH', `/batches/${mine.id}`, { rev: 0, name: 'Still mine' }))[0]).toBe(200);
    expect((await send(two, 'GET', `/batches/${mine.id}`))[0]).toBe(404);
    expect((await send(one, 'PATCH', `/batches/${old}`, { rev: 0, name: 'Theirs' }))[1].code).toBe('FORBIDDEN');
    expect((await send(one, 'POST', `/batches/${old}/archive`))[1].code).toBe('FORBIDDEN');
    await guests.close();
  });
});

describe('the settings of a centre', () => {
  const settings = {
    name: 'Shakti Training Centre',
    languages: ['en', 'mr', 'mr'],
    keepMonths: 6,
    independentLimit: 2,
  };

  test('are read by staff, changed by a manager, and recorded', async () => {
    const { phone, centreId, trainer } = await centre();
    const { answer } = await phone.call('PATCH', '/centre', { rev: 0, ...settings });
    expect(answer).toMatchObject({ ...settings, languages: ['en', 'mr'], id: centreId, rev: 1 });
    expect(answer.trainersPublishDirectly).toBe(false);
    expect((await trainer.phone.get('/centre')).answer).toEqual(answer);
    const entry = await raw('audit').findOne({ centreId, action: 'centre.update' });
    expect(entry).toMatchObject({ before: { keepMonths: 12 }, after: { keepMonths: 6 } });
    expect(entry?.after).not.toHaveProperty('trainersPublishDirectly');
    // The code stays, because people's IDs start with it.
    expect((await phone.call('PATCH', '/centre', { rev: 1, code: 'OTHER' })).answer.code).toBe('VALIDATION_FAILED');
  });

  test('two saves at once: the second hears who was first. Inviting people is not a save', async () => {
    const { phone, centreId } = await centre();
    const second = await staff(['manager'], { centreId, name: 'रेखा जाधव' });
    await invitedBy(phone, trainee());
    const answers = await Promise.all(
      [phone, second.phone].map((who, i) => who.call('PATCH', '/centre', { rev: 0, keepMonths: 6 + i })),
    );
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
    const [lost] = answers.filter(({ status }) => status === 409);
    const name = answers[0]?.status === 200 ? 'Sameer Patil' : 'रेखा जाधव';
    expect(lost?.answer).toMatchObject({ code: 'EDIT_CONFLICT', details: { by: { name }, rev: 1 } });
  });
});

test('settings are not saved by someone who stopped being a manager while they waited', async () => {
  const { phone, centreId, membershipId } = await staff(['manager']);
  let saving: ReturnType<typeof phone.call> | undefined;
  await together(database.client, async (session) => {
    // Somebody else has the turn, and is taking the role away.
    await raw('centres').updateOne({ _id: centreId }, { $set: { peopleChange: newId() } }, { session });
    saving ??= phone.call('PATCH', '/centre', { rev: 0, keepMonths: 6 });
    await new Promise((resolve) => setTimeout(resolve, 300)); // By now the call has come in and is waiting.
    await raw('memberships').updateOne({ _id: membershipId }, { $set: { roles: ['trainer'] } }, { session });
  });
  expect((await saving)?.answer.code).toBe('FORBIDDEN');
  expect(await saved('centres', centreId)).toMatchObject({ rev: 0, keepMonths: 12 });
});

test('a manager who also runs the platform can still invite', async () => {
  const both = await staff(['manager']);
  await db.collection<{ _id: string }>('users').updateOne({ _id: both.userId }, { $set: { operator: true } });
  expect((await invitedBy(both.phone, trainee())).code).toHaveLength(6);
});

test('who may do what (SDD 17.2)', async () => {
  const calls = {
    readCentre: (phone: Phone, _: string) => phone.get('/centre'),
    list: (phone: Phone) => phone.get('/batches'),
    get: (phone: Phone, id: string) => phone.get(`/batches/${id}`),
    changeCentre: (phone: Phone) => phone.call('PATCH', '/centre', { rev: 0, keepMonths: 6 }),
    make: (phone: Phone) => make(phone),
    update: (phone: Phone, id: string) => update(phone, id, { rev: 0, name: 'New' }),
    archive: (phone: Phone, id: string) => archive(phone, id),
  };
  const all = Object.keys(calls);
  const may: Record<CentreRole, string[]> = {
    ...{ trainee: [], assessor: [], supervisor: [], reviewer: ['readCentre'] },
    ...{ trainer: ['readCentre', 'list', 'get'], manager: all },
  };
  for (const [role, allowed] of Object.entries(may) as [CentreRole, string[]][]) {
    const who = await staff([role]);
    const id = await batch(who.centreId, [who]);
    const could = [];
    for (const [name, call] of Object.entries(calls)) {
      const { status, answer } = await call(who.phone, id);
      if (status < 400) could.push(name);
      else expect([status, answer.code], `${role} ${name}`).toEqual([403, 'FORBIDDEN']);
    }
    expect(could, role).toEqual(allowed);
  }
  expect((await newVisitor().get('/centre')).answer.code).toBe('UNAUTHENTICATED');
});

test('a trainer taken out of a batch loses the unused codes of trainees they no longer train, and no others', async () => {
  const { phone, centreId } = await staff(['manager']);
  const [leaves, stays] = [await staff(['trainer'], { centreId }), await staff(['trainer'], { centreId })];
  const [lost, shared, byManager, byOther] = await Promise.all([1, 2, 3, 4].map(() => person({ centreId })));
  if (!lost || !shared || !byManager || !byOther) throw new Error('four trainees');
  const id = await batch(centreId, [leaves, stays], [lost, shared, byManager, byOther]);
  await batch(centreId, [leaves], [shared]);
  // They trained this one too, but that is over.
  await batch(centreId, [leaves], [lost], { status: 'archived' });
  const codeFrom = async (by: Phone, who: Pick<Who, 'membershipId'>) => (await reset(by, who.membershipId)).answer.code;
  const codes = [
    [lost, await codeFrom(leaves.phone, lost), 'CODE_INVALID'],
    [shared, await codeFrom(leaves.phone, shared), undefined],
    [byManager, await codeFrom(phone, byManager), undefined],
    [byOther, await codeFrom(stays.phone, byOther), undefined],
  ] as const;
  expect((await update(phone, id, { rev: 0, trainerIds: ids([stays]) })).status).toBe(200);
  for (const [who, code, expected] of codes)
    expect((await newVisitor().activate(who.login, code, '730164')).answer.code).toBe(expected);
  const entry = await db.collection('audit').findOne({ 'target.id': id });
  expect(entry?.after).toMatchObject({ endedSignInCodes: 1 });
});

test('a code made as a manager stays, and a guest ends no code of the prepared centre (INV-22)', async () => {
  const { phone, centreId, userId } = await staff(['manager']);
  const both = await staff(['trainer', 'manager'], { centreId });
  const trainer = await staff(['trainer'], { centreId });
  const [one, two] = [await person({ centreId }), await person({ centreId })];
  const id = await batch(centreId, [both, trainer], [one, two]);
  const { code } = (await reset(both.phone, one.membershipId)).answer;
  expect((await update(phone, id, { rev: 0, trainerIds: ids([trainer]) })).status).toBe(200);
  expect((await newVisitor().activate(one.login, code, '730164')).status).toBe(200);

  const prepared = (await reset(trainer.phone, two.membershipId)).answer.code;
  await raw('batches').updateOne({ _id: id }, { $set: { status: 'archived' } });
  const guests = await testServer({ handlers: createHandlers({ ...database, identity }) });
  const as = { userId, centreId, roles: ['manager' as const], guestVisit: newId() };
  const send = async (method: string, path: string, body: object) =>
    (await guests.call(`/api/v1${path}`, { method, as, body: JSON.stringify(body) })).status;
  const own = { id: newId(), name: 'Mine', frameworkId: COURSE, trainerIds: ids([trainer]), memberIds: [] };
  expect(await send('POST', '/batches', own)).toBe(201);
  expect(await send('PATCH', `/batches/${own.id}`, { rev: 0, trainerIds: ids([both]) })).toBe(200);
  expect((await newVisitor().activate(two.login, prepared, '730164')).status).toBe(200);
  await guests.close();
});

describe('a code made as a trainer works only while they train that trainee in an active batch', () => {
  /** Both ways in which a trainer stops training somebody without leaving themselves. */
  const ways = [
    [
      'the trainee leaves the batch',
      (phone: Pick<Phone, 'call'>, id: string) => phone.call('PATCH', `/batches/${id}`, { rev: 0, memberIds: [] }),
    ],
    ['the batch is archived', archive],
  ] as const;
  const codeFrom = async (by: Phone, who: Pick<Who, 'membershipId'>): Promise<string> =>
    (await reset(by, who.membershipId)).answer.code;
  const activates = async (who: Who, code: string) =>
    (await newVisitor().activate(who.login, code, '730164')).answer.code ?? 'works';

  test.each(ways)('when %s, it ends in the same step, and the audit log says how many', async (_, change) => {
    const { phone, centreId } = await staff(['manager']);
    const [trainer, other] = [await staff(['trainer'], { centreId }), await staff(['trainer'], { centreId })];
    const [one, two] = [await person({ centreId }), await person({ centreId })];
    const id = await batch(centreId, [trainer, other], [one, two]);
    const codes = [await codeFrom(trainer.phone, one), await codeFrom(other.phone, two)] as const;
    expect((await change(phone, id)).status).toBe(200);
    expect([await activates(one, codes[0]), await activates(two, codes[1])]).toEqual(['CODE_INVALID', 'CODE_INVALID']);
    const entry = await db.collection('audit').findOne({ 'target.id': id });
    expect(entry?.after).toMatchObject({ endedSignInCodes: 2 });
  });

  test.each(ways)('when %s, a code made as a manager stays', async (_, change) => {
    const { phone, centreId } = await staff(['manager']);
    const both = await staff(['trainer', 'manager'], { centreId });
    const [one, two] = [await person({ centreId }), await person({ centreId })];
    const id = await batch(centreId, [both], [one, two]);
    const codes = [await codeFrom(both.phone, one), await codeFrom(phone, two)] as const;
    expect((await change(phone, id)).status).toBe(200);
    expect([await activates(one, codes[0]), await activates(two, codes[1])]).toEqual(['works', 'works']);
    const entry = await db.collection('audit').findOne({ 'target.id': id });
    expect(entry?.after).toMatchObject({ endedSignInCodes: 0 });
  });

  test.each(ways)('when %s, it stays if the same trainer trains them in another active batch', async (_, change) => {
    const { phone, centreId } = await staff(['manager']);
    const [trainer, other] = [await staff(['trainer'], { centreId }), await staff(['trainer'], { centreId })];
    const [same, elsewhere] = [await person({ centreId }), await person({ centreId })];
    const id = await batch(centreId, [trainer], [same, elsewhere]);
    await batch(centreId, [trainer], [same]);
    // Another trainer's batch does not count, nor does an archived one of their own.
    await batch(centreId, [other], [elsewhere]);
    await batch(centreId, [trainer], [elsewhere], { status: 'archived' });
    const codes = [await codeFrom(trainer.phone, same), await codeFrom(trainer.phone, elsewhere)] as const;
    expect((await change(phone, id)).status).toBe(200);
    expect(await activates(same, codes[0])).toBe('works');
    expect(await activates(elsewhere, codes[1])).toBe('CODE_INVALID');
  });

  // A guest cannot archive (API 1.8), so this is the only way.
  test("INV-22: when the trainee leaves the batch in a guest's visit, no real code ends", async () => {
    const { userId, centreId } = await staff(['manager']);
    const trainer = await staff(['trainer'], { centreId });
    const one = await person({ centreId });
    const id = await batch(centreId, [trainer], [one]);
    const code = await codeFrom(trainer.phone, one);
    // Nobody trains them any more, so only the guest's own guard keeps the code.
    await raw('batches').updateOne({ _id: id }, { $set: { status: 'archived' } });
    const guests = await testServer({ handlers: createHandlers({ ...database, identity }) });
    const as = { userId, centreId, roles: ['manager' as const], guestVisit: newId() };
    const send = async (method: string, path: string, body?: object) =>
      guests.call(`/api/v1${path}`, { method, as, ...(body ? { body: JSON.stringify(body) } : {}) });
    const own = { id: newId(), name: 'Mine', frameworkId: COURSE, trainerIds: ids([trainer]), memberIds: ids([one]) };
    expect((await send('POST', '/batches', own)).status).toBe(201);
    expect((await send('PATCH', `/batches/${own.id}`, { rev: 0, memberIds: [] })).status).toBe(200);
    expect(await activates(one, code)).toBe('works');
    await guests.close();
  });
});
