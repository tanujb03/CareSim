import { type CentreRole, dayInIndia, OneTimeCode, type Person } from '@caresim/contracts';
import { afterAll, afterEach, describe, expect, test } from 'vitest';
import { setNow } from '../../clock.ts';
import { migrate } from '../../data/migrations.ts';
import { system } from '../../data/repository.ts';
import { newId } from '../../ids.ts';
import { type Asked, centreTools, email, type Given, result, trainee } from '../../test/centre.ts';
import { PASSWORD, type Phone, PIN, signInServer } from '../../test/people.ts';
import { testDatabase } from '../../test/server.ts';

const database = await testDatabase();
const { db } = database;
await migrate(db);
const { server, person, joins, giveCode } = await signInServer(database);
const tools = centreTools({ db, server, person });
const { newVisitor, raw, saved, membership, staff, batch, page, invitedBy } = tools;
const { invite, rename, setRoles, remove, reset } = tools;
afterEach(() => setNow());
afterAll(async () => {
  await server.close();
  await database.close();
});

const DAY = 86_400_000;
const wrongIn = ({ answer }: { answer?: { code?: string; details?: { fields?: unknown } } }) => [
  answer?.code,
  answer?.details?.fields,
];

describe('inviting', () => {
  test('60 people with Marathi names: activate one, reset another, remove a trainer with open work', async () => {
    const manager = await staff(['manager']);
    const { centreId } = manager;
    const [leaving, heir] = [await staff(['trainer'], { centreId }), await staff(['trainer'], { centreId })];
    const batchId = await batch(centreId, [leaving]);
    const assignment = { _id: newId(), centreId, batchId, status: 'open', rev: 0, due: '2026-12-25' };
    await raw('assignments').insertOne(assignment);
    const [first, last] = [
      ['आशा', 'सुनीता', 'मीना', 'पूजा', 'सना', 'इमरान', 'फरहान', 'किरण', 'रोहित', 'प्रिया'],
      ['पवार', 'जोशी', 'शेख', 'जाधव', 'कुलकर्णी', 'नाईक'],
    ];
    const names = last.flatMap((l) => first.map((f) => `${f} ${l}`));
    const asked = names.map((name) => trainee({ name, batchId }));
    const start = performance.now();
    const { status, answer } = await invite(manager.phone, asked);
    console.log(`60 people invited in ${Math.round(performance.now() - start)} ms`);
    expect(status).toBe(201);
    const people: Given[] = answer.people;
    expect(people.map(({ person }) => person.name)).toEqual(names);
    // Their IDs go on from the last one.
    const centreCode = (await saved('centres', centreId))?.code;
    expect(people.map(({ person }) => person.login)).toEqual(names.map((_, i) => `${centreCode}-${5001 + i}`));
    expect(new Set(people.map(({ code }) => code)).size).toBe(60);
    for (const { person, code } of people) {
      expect(OneTimeCode.parse(code)).toBe(code);
      expect(person).toMatchObject({ rev: 0, roles: ['trainee'], status: 'invited', batches: [{ id: batchId }] });
    }

    const [asha, sunita] = people;
    const phone = newVisitor();
    const activated = await phone.activate(asha?.person.login ?? '', asha?.code ?? '', '730164');
    expect([activated.status, activated.answer.name]).toEqual([200, 'आशा पवार']);
    expect(activated.answer.active.id).toBe(asha?.person.id);
    const renewed = await reset(manager.phone, sunita?.person.id ?? '');
    expect((await newVisitor().activate(sunita?.person.login ?? '', sunita?.code ?? '')).answer.code).toBe(
      'CODE_INVALID',
    );
    expect((await newVisitor().activate(sunita?.person.login ?? '', renewed.answer.code)).status).toBe(200);

    const refused = await remove(manager.phone, leaving.membershipId);
    expect(result(refused)).toEqual([409, 'HAS_OPEN_WORK']);
    expect(refused.answer.details).toEqual({
      batches: [{ id: batchId, name: 'Batch 3' }],
      assignments: [{ id: assignment._id, batchId }],
    });
    expect((await leaving.phone.get('/people')).status).toBe(200);
    const removed = await remove(manager.phone, leaving.membershipId, { handOverTo: heir.membershipId });
    expect(removed.answer).toMatchObject({ status: 'removed', batches: [] });
    // Nothing is left without an owner, and the new one can reach it at once.
    const orphans = await raw('batches').countDocuments({ centreId, trainerIds: [] });
    expect(orphans).toBe(0);
    expect(await saved('batches', batchId)).toMatchObject({ trainerIds: [heir.userId], status: 'active' });
    expect((await saved('batches', batchId))?.memberIds).toHaveLength(60);
    expect((await page(heir.phone, { limit: 100 })).length).toBe(60);
    expect((await leaving.phone.get('/people')).answer.code).toBe('FORBIDDEN');
    expect(await saved('assignments', assignment._id)).toEqual(assignment);
  });

  test('the same request again gives the people without their codes, and other contents are refused', async () => {
    const { phone, centreId } = await staff(['manager']);
    const people = [trainee(), trainee({ name: 'Rohit More', email: email(), roles: ['reviewer'] })];
    const first = await invite(phone, people);
    const again = await invite(phone, people);
    expect(again.status).toBe(201);
    expect(again.answer.people).toEqual(first.answer.people.map(({ person }: Given) => ({ person })));
    expect(await db.collection('memberships').countDocuments({ centreId, status: 'invited' })).toBe(2);
    expect(await db.collection('audit').countDocuments({ centreId, action: 'people.invite' })).toBe(2);
    const changed = people.map((one) => ({ ...one, name: 'Someone else' }));
    expect(result(await invite(phone, changed))).toEqual([409, 'ID_IN_USE']);
    // Another centre cannot take the ID, and hears no more than that.
    expect(result(await invite((await staff(['manager'])).phone, people))).toEqual([409, 'ID_IN_USE']);
  });

  test('one wrong line, and nobody is invited', async () => {
    const { phone, centreId, ...manager } = await staff(['manager']);
    const used = trainee({ email: email(), roles: ['trainer'] });
    await invite(phone, [used]);
    const [full, archived] = [
      await batch(
        centreId,
        [],
        Array.from({ length: 60 }, () => ({ userId: newId() })),
      ),
      await batch(centreId, [], [], { status: 'archived' }),
    ];
    const foreign = await batch(newId(), []);
    const before = await db.collection('users').countDocuments();
    const field = (name: string, problem: string) => [{ field: `people.1.${name}`, problem }];
    const wrong: [Asked, unknown[]][] = [
      [trainee({ email: used.email ?? '', roles: ['trainer'] }), ['EMAIL_IN_USE', field('email', 'in_use')]],
      [trainee({ email: manager.login.toUpperCase() }), ['EMAIL_IN_USE', field('email', 'in_use')]],
      [trainee({ batchId: full }), ['VALIDATION_FAILED', field('batchId', 'full')]],
      [trainee({ batchId: archived }), ['VALIDATION_FAILED', field('batchId', 'archived')]],
      [trainee({ batchId: foreign }), ['NOT_FOUND', undefined]],
      [trainee({ batchId: newId() }), ['NOT_FOUND', undefined]],
      [
        trainee({ batchId: archived, email: email(), roles: ['reviewer'] }),
        ['VALIDATION_FAILED', field('batchId', 'archived')],
      ],
      [{ ...used, id: used.id, name: 'Other' }, ['ID_IN_USE', undefined]],
    ];
    for (const [one, says] of wrong) expect(wrongIn(await invite(phone, [trainee(), one]))).toEqual(says);
    const same = email();
    const twice = [trainee({ email: same }), trainee({ email: same })];
    expect(wrongIn(await invite(phone, twice))).toEqual(['EMAIL_IN_USE', field('email', 'in_use')]);
    // Staff without an email do not even reach the service.
    expect((await invite(phone, [trainee({ roles: ['trainer'] })])).answer.code).toBe('VALIDATION_FAILED');
    expect(await db.collection('users').countDocuments()).toBe(before);
    expect(await db.collection('memberships').countDocuments({ centreId })).toBe(2);
  });

  test('several managers at once: every ID is given out once', async () => {
    const one = await staff(['manager']);
    const two = await staff(['manager'], { centreId: one.centreId });
    const answers = await Promise.all(
      [one, two, one, two].map(({ phone }) => invite(phone, [trainee(), trainee(), trainee()])),
    );
    expect(answers.map(({ status }) => status)).toEqual([201, 201, 201, 201]);
    const logins = answers.flatMap(({ answer }) => answer.people.map(({ person }: Given) => person.login));
    const code = (await saved('centres', one.centreId))?.code;
    expect(logins.sort()).toEqual(Array.from({ length: 12 }, (_, i) => `${code}-${5001 + i}`));
  });

  test('two centres invite the same new email at once: one person, two invitations', async () => {
    const managers = await Promise.all(Array.from({ length: 4 }, () => staff(['manager'])));
    const login = email();
    const asked = managers.map(() => trainee({ email: login, roles: ['trainer'] }));
    const answers = await Promise.all(managers.map(({ phone }, i) => invite(phone, [asked[i] ?? trainee()])));
    expect(answers.map(({ status }) => status)).toEqual([201, 201, 201, 201]);
    expect(await system(db, 'users').countDocuments({ login })).toBe(1);
    expect(await db.collection('memberships').countDocuments({ login, status: 'invited' })).toBe(4);
  });

  test('someone who was removed can come back, with the login they had', async () => {
    const { phone, centreId } = await staff(['manager']);
    const left = await staff(['trainer'], { centreId });
    await remove(phone, left.membershipId);
    const asked = trainee({ email: left.login, roles: ['reviewer'] });
    const { code } = await invitedBy(phone, asked);
    expect((await newVisitor().activate(left.login, code, PASSWORD)).answer.active.id).toBe(asked.id);
    expect(await db.collection('memberships').countDocuments({ centreId, userId: left.userId })).toBe(1);
    const [entry] = await db.collection('audit').find({ 'target.id': asked.id }).toArray();
    expect(entry).toMatchObject({ before: { person: left.membershipId, status: 'removed' } });
  });

  test('the code is in one answer and nowhere else, and works for 7 days', async () => {
    const { phone, centreId } = await staff(['manager']);
    const made = await invitedBy(phone, trainee());
    const late = await invitedBy(phone, trainee());
    const all = await Promise.all(
      ['users', 'memberships', 'audit'].map((name) => db.collection(name).find().toArray()),
    );
    for (const { code } of [made, late]) {
      expect(JSON.stringify(all)).not.toContain(code);
      expect(server.lines.join('')).not.toContain(code);
    }
    const start = Date.now();
    setNow(new Date(start + 7 * DAY - 60_000));
    expect((await newVisitor().activate(made.login, made.code)).status).toBe(200);
    setNow(new Date(start + 7 * DAY + 60_000));
    expect((await newVisitor().activate(late.login, late.code)).answer.code).toBe('CODE_INVALID');
    expect(centreId).toBeTruthy();
  });
});

describe('finding people', () => {
  test('a name in any script, an ID and an email', async () => {
    const { phone, centreId } = await staff(['manager'], { name: 'Sameer Patil' });
    for (const name of ['सुनीता जोशी', 'Vinayak Joshi', 'Asha Pawar', 'नेहा जोगळेकर']) await person({ centreId, name });
    const kavita = await staff(['trainer'], { centreId, name: 'Kavita (K.) Deshmukh' });
    const names = async (q: string) => (await page(phone, { q })).map(({ name }) => name).sort();
    for (const q of ['Joshi', 'joshi', 'जोशी', 'Josh', 'જોશી'])
      expect(await names(q), q).toEqual(['Vinayak Joshi', 'सुनीता जोशी']);
    expect(await names('Sunita Joshi')).toEqual(['सुनीता जोशी']);
    expect(await names('आशा')).toEqual(['Asha Pawar']);
    expect(await names('Joglekar')).toEqual(['नेहा जोगळेकर']);
    expect(await names(kavita.login.slice(0, 9).toUpperCase())).toEqual(['Kavita (K.) Deshmukh']);
    // What is typed is only text.
    expect(result(await phone.get('/people?q=%00'))).toEqual([200, undefined]);
    for (const q of ['.*', '(K.', '^', '\\', '$gt', '{"$gt":""}'])
      expect(await names(q), q).toEqual(q === '(K.' ? ['Kavita (K.) Deshmukh'] : []);
  });

  test('by role, batch and status, in pages. Someone removed is shown only when asked for', async () => {
    const { phone, centreId, membershipId: me } = await staff(['manager']);
    const trainer = await staff(['trainer'], { centreId });
    const [one, two, gone] = [await person({ centreId }), await person({ centreId }), await person({ centreId })];
    const invited = await invitedBy(phone, trainee());
    const batchId = await batch(centreId, [trainer], [one, gone]);
    await remove(phone, gone.membershipId);
    const ids = async (query: object) => (await page(phone, query)).map(({ id }) => id).sort();
    const sorted = (...all: string[]) => all.sort();
    const [t, a, b, i] = [trainer.membershipId, one.membershipId, two.membershipId, invited.membershipId];
    expect(await ids({})).toEqual(sorted(me, t, a, b, i));
    expect(await ids({ role: 'trainee' })).toEqual(sorted(a, b, i));
    expect(await ids({ status: 'invited' })).toEqual([i]);
    expect(await ids({ status: 'removed' })).toEqual([gone.membershipId]);
    expect(await ids({ batchId })).toEqual(sorted(t, a));
    expect(await ids({ batchId, role: 'trainer' })).toEqual([t]);
    expect(await ids({ batchId: newId() })).toEqual([]);
    const first = (await phone.get('/people?limit=3')).answer;
    const rest = (await phone.get(`/people?limit=3&cursor=${first.next}`)).answer;
    expect([first.items.length, rest.items.length, rest.next]).toEqual([3, 2, undefined]);
    expect([...first.items, ...rest.items].map((p: Person) => p.id).sort()).toEqual(sorted(me, t, a, b, i));
  });

  test('a trainer sees the trainees of their own batches, and only those batches', async () => {
    const trainer = await staff(['trainer', 'trainee']);
    const { centreId } = trainer;
    const [own, other] = [await person({ centreId }), await person({ centreId })];
    // They learn in this one, and do not train it.
    await batch(centreId, [], [trainer, own], { name: 'Where they learn' });
    const mine = await batch(centreId, [trainer], [own]);
    const theirs = await batch(centreId, [], [own, other]);
    expect((await page(trainer.phone)).map(({ id, batches }) => [id, batches])).toEqual([
      [own.membershipId, [{ id: mine, name: 'Batch 3' }]],
    ]);
    expect(await page(trainer.phone, { batchId: theirs })).toEqual([]);
    expect((await trainer.phone.get(`/people/${own.membershipId}`)).answer.id).toBe(own.membershipId);
    for (const id of [other.membershipId, trainer.membershipId, newId()])
      expect(result(await trainer.phone.get(`/people/${id}`))).toEqual([404, 'NOT_FOUND']);
  });

  test('"last here" is a day, and only of this centre', async () => {
    const manager = await staff(['manager']);
    const who = await staff(['trainer'], { centreId: manager.centreId });
    const second = { userId: who.userId, centreId: newId(), membershipId: newId(), roles: ['trainer' as const] };
    await joins(second);
    const read = async () => (await manager.phone.get(`/people/${who.membershipId}`)).answer.lastSeen;
    expect(await read()).toBe(dayInIndia(new Date()));
    // At 02:00 in India, two days on. In UTC it is still the day before.
    const [utcDay = ''] = new Date(Date.now() + 2 * DAY).toISOString().split('T');
    const at2 = new Date(`${utcDay}T20:30:00.000Z`);
    const [day] = new Date(at2.getTime() + DAY).toISOString().split('T');
    setNow(at2);
    const phone = newVisitor();
    await phone.signIn(who.login, PASSWORD);
    await manager.phone.signIn(manager.login, PASSWORD);
    expect(await read()).toBe(day);
    // From then on they work in the other centre only, also 11 hours later.
    await phone.post('/me/membership', { membershipId: second.membershipId });
    setNow(new Date(at2.getTime() + 3_600_000 * 11));
    await phone.get('/me');
    expect(await read()).toBe(day);
    expect((await saved('memberships', second.membershipId))?.lastSeenOn).toBe(day);
  });
});

describe('correcting a name', () => {
  test('it is the name in this centre and their own, is found by, and is recorded with before and after', async () => {
    const { phone, centreId, userId } = await staff(['manager'], { name: 'Sameer Patil' });
    const who = await staff(['trainee'], { centreId, name: 'Usha Pawar' });
    const { status, answer } = await rename(phone, who.membershipId, '  आशा पवार ');
    expect([status, answer.id, answer.name, answer.rev]).toEqual([200, who.membershipId, 'आशा पवार', 1]);
    expect((await page(phone, { q: 'Asha Pawar' })).map(({ id }) => id)).toEqual([who.membershipId]);
    expect(await page(phone, { q: 'Usha' })).toEqual([]);
    expect((await who.phone.get('/me')).answer.name).toBe('आशा पवार');
    const entries = await raw('audit').find({ action: 'people.rename', 'target.id': who.membershipId }).toArray();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      ...{ actorId: userId, byCopilot: false, target: { kind: 'person', id: who.membershipId } },
      ...{ before: { name: 'Usha Pawar' }, after: { name: 'आशा पवार' } },
    });
  });

  test('of somebody who was invited too: they come in under the right name, with the code they have', async () => {
    const { phone } = await staff(['manager']);
    const { membershipId, login, code } = await invitedBy(phone, trainee({ name: 'Rohit Moré' }));
    expect((await rename(phone, membershipId, 'Rohit More')).status).toBe(200);
    expect((await newVisitor().activate(login, code)).answer.name).toBe('Rohit More');
  });

  test('two managers at once: the second hears who was first, and nothing of theirs is saved', async () => {
    const one = await staff(['manager'], { name: 'Sameer Patil' });
    const two = await staff(['manager'], { centreId: one.centreId, name: 'Ila Rane' });
    const who = await person({ centreId: one.centreId });
    const names = ['Asha Pawar', 'Usha Pawar'];
    const answers = await Promise.all([
      rename(one.phone, who.membershipId, names[0] ?? ''),
      rename(two.phone, who.membershipId, names[1] ?? ''),
    ]);
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
    const first = answers[0].status === 200 ? 0 : 1;
    expect(answers[1 - first]?.answer).toMatchObject({
      ...{ code: 'EDIT_CONFLICT', details: { by: { name: first === 0 ? 'Sameer Patil' : 'Ila Rane' }, rev: 1 } },
    });
    expect((await membership(who))?.name).toBe(names[first]);
    expect((await saved('users', who.userId))?.name).toBe(names[first]);
    expect(await raw('audit').countDocuments({ 'target.id': who.membershipId })).toBe(1);
  });

  test('not to nothing, not of somebody who was removed, and never by the Copilot', async () => {
    const { phone, centreId } = await staff(['manager']);
    const who = await person({ centreId, name: 'Asha Pawar' });
    expect(result(await rename(phone, who.membershipId, '  '))).toEqual([400, 'VALIDATION_FAILED']);
    const byCopilot = { 'x-acting': 'copilot' };
    const sent = await phone.call('PATCH', `/people/${who.membershipId}`, { rev: 0, name: 'X' }, byCopilot);
    expect(sent.answer.code).toBe('COPILOT_FORBIDDEN');
    await remove(phone, who.membershipId);
    expect(result(await rename(phone, who.membershipId, 'X', 1))).toEqual([404, 'NOT_FOUND']);
    expect((await membership(who))?.name).toBe('Asha Pawar');
  });
});

describe('roles', () => {
  test('are changed, recorded, and count from the next call', async () => {
    const manager = await staff(['manager']);
    const who = await staff(['reviewer'], { centreId: manager.centreId });
    expect((await who.phone.get('/people')).status).toBe(403);
    const { status, answer } = await setRoles(manager.phone, who.membershipId, ['trainer', 'reviewer', 'trainer']);
    expect([status, answer.roles, answer.rev]).toEqual([200, ['trainer', 'reviewer'], 1]);
    expect((await who.phone.get('/people')).status).toBe(200);
    const entry = await db.collection('audit').findOne({ action: 'people.setRoles', 'target.id': who.membershipId });
    expect(entry).toMatchObject({
      ...{ actorId: manager.userId, byCopilot: false },
      ...{ before: { roles: ['reviewer'] }, after: { roles: ['trainer', 'reviewer'] } },
    });
  });

  test('two managers at once: the second hears who was first, by name', async () => {
    const one = await staff(['manager'], { name: 'Sameer Patil' });
    const two = await staff(['manager'], { centreId: one.centreId, name: 'रेखा जाधव' });
    const who = await person({ login: email(), centreId: one.centreId });
    const answers = await Promise.all([
      setRoles(one.phone, who.membershipId, ['trainer']),
      setRoles(two.phone, who.membershipId, ['reviewer']),
    ]);
    const [lost] = answers.filter(({ status }) => status !== 200);
    const winner = answers[0].status === 200 ? one : two;
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(lost?.answer).toMatchObject({
      code: 'EDIT_CONFLICT',
      details: { by: { id: winner.membershipId, name: winner === one ? 'Sameer Patil' : 'रेखा जाधव' }, rev: 1 },
    });
  });

  test('a centre keeps one manager, also when two leave at the same moment', async () => {
    const one = await staff(['manager']);
    expect(result(await setRoles(one.phone, one.membershipId, ['trainer']))).toEqual([409, 'LAST_MANAGER']);
    expect(result(await remove(one.phone, one.membershipId))).toEqual([409, 'LAST_MANAGER']);
    // Someone who has not accepted yet does not count.
    await invite(one.phone, [trainee({ email: email(), roles: ['manager'] })]);
    expect(result(await remove(one.phone, one.membershipId))).toEqual([409, 'LAST_MANAGER']);
    const two = await staff(['manager'], { centreId: one.centreId });
    const answers = await Promise.all([
      remove(one.phone, two.membershipId),
      setRoles(two.phone, one.membershipId, ['trainer']),
    ]);
    expect(answers.filter(({ status }) => status === 200)).toHaveLength(1);
    const left = { centreId: one.centreId, status: 'active', roles: 'manager' };
    expect(await db.collection('memberships').countDocuments(left)).toBe(1);
  });

  test('of three managers, two who remove each other at once: one of them stays', async () => {
    const one = await staff(['manager']);
    const two = await staff(['manager'], { centreId: one.centreId });
    await person({ login: email(), centreId: one.centreId, roles: ['manager'] });
    const answers = await Promise.all([remove(one.phone, two.membershipId), remove(two.phone, one.membershipId)]);
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 403]);
  });

  test('staff need an email, and a batch is not left without its trainer', async () => {
    const { phone, centreId } = await staff(['manager']);
    const [byId, trainer, helper] = [
      await person({ centreId }),
      await staff(['trainer'], { centreId }),
      await staff(['trainer'], { centreId }),
    ];
    const field = (problem: string) => ['VALIDATION_FAILED', [{ field: 'roles', problem }]];
    expect(wrongIn(await setRoles(phone, byId.membershipId, ['trainee', 'trainer']))).toEqual(
      field('staff_need_an_email'),
    );
    const batchId = await batch(centreId, [trainer]);
    expect(wrongIn(await setRoles(phone, trainer.membershipId, ['reviewer']))).toEqual(
      field('only_trainer_of_a_batch'),
    );
    expect(await membership(trainer)).toMatchObject({ roles: ['trainer'], rev: 0 });
    // Someone who has not accepted yet does not look after it.
    const invited = await invitedBy(phone, trainee({ email: email(), roles: ['trainer'], batchId }));
    expect(wrongIn(await setRoles(phone, trainer.membershipId, ['reviewer']))).toEqual(
      field('only_trainer_of_a_batch'),
    );
    expect(result(await remove(phone, trainer.membershipId))).toEqual([409, 'HAS_OPEN_WORK']);
    expect((await remove(phone, invited.membershipId)).status).toBe(200);
    const ids = { $set: { trainerIds: [trainer.userId, helper.userId] } };
    await raw('batches').updateOne({ _id: batchId }, ids);
    expect((await setRoles(phone, trainer.membershipId, ['reviewer'])).answer.batches).toEqual([]);
    expect(await saved('batches', batchId)).toMatchObject({ trainerIds: [helper.userId] });
  });
});

describe('removing', () => {
  test('a trainee leaves the batch. Their visits, and an archived batch, stay as they were', async () => {
    const { phone, centreId } = await staff(['manager']);
    const [who, stays] = [await person({ centreId }), await person({ centreId })];
    const [now, old] = [
      await batch(centreId, [], [who, stays]),
      await batch(centreId, [], [who], { status: 'archived' }),
    ];
    const visit = { _id: newId(), centreId, batchId: now, traineeId: who.userId, status: 'completed' };
    await raw('attempts').insertOne(visit);
    const own = newVisitor();
    await own.signIn(who.login);
    const { status, answer } = await remove(phone, who.membershipId);
    expect([status, answer.status, answer.rev]).toEqual([200, 'removed', 1]);
    expect((await own.get('/me')).answer.memberships).toEqual([]);
    expect(await saved('batches', now)).toMatchObject({ memberIds: [stays.userId] });
    expect(await saved('batches', old)).toMatchObject({ memberIds: [who.userId], rev: 0 });
    expect(await saved('attempts', visit._id)).toEqual(visit);
    // The same again changes and records nothing.
    expect((await remove(phone, who.membershipId)).answer).toEqual(answer);
    expect(await db.collection('audit').countDocuments({ 'target.id': who.membershipId })).toBe(1);
    expect(result(await setRoles(phone, who.membershipId, ['trainee'], 1))).toEqual([404, 'NOT_FOUND']);
    const { answer: refused } = await reset(phone, who.membershipId);
    expect([refused.code, refused.details]).toEqual(['INVALID_STATE', { status: 'removed' }]);
  });

  test('the work goes to an active trainer of this centre, and to nobody else', async () => {
    const { phone, centreId, membershipId: me } = await staff(['manager']);
    const leaving = await staff(['trainer'], { centreId });
    const pupil = await person({ login: email(), centreId, roles: ['trainer', 'trainee'] });
    const invited = await invitedBy(phone, trainee({ email: email(), roles: ['trainer'] }));
    const batches = [
      await batch(centreId, [leaving], [pupil]),
      await batch(centreId, [leaving], [], { status: 'archived' }),
    ];
    const elsewhere = await staff(['trainer']);
    const to = async (handOverTo: string) => wrongIn(await remove(phone, leaving.membershipId, { handOverTo }));
    const wrong = (problem: string) => ['VALIDATION_FAILED', [{ field: 'handOverTo', problem }]];
    for (const id of [me, invited.membershipId, leaving.membershipId])
      expect(await to(id)).toEqual(wrong('not_an_active_trainer'));
    expect(await to(pupil.membershipId)).toEqual(wrong('is_in_this_batch'));
    for (const id of [elsewhere.membershipId, newId()]) expect(await to(id)).toEqual(['NOT_FOUND', undefined]);
    for (const id of batches)
      expect(await saved('batches', id)).toMatchObject({ trainerIds: [leaving.userId], rev: 0 });
    const heir = await staff(['trainer'], { centreId });
    expect(await to(heir.membershipId)).toEqual([undefined, undefined]);
    for (const id of batches) expect(await saved('batches', id)).toMatchObject({ trainerIds: [heir.userId], rev: 1 });
    const entry = await db.collection('audit').findOne({ 'target.id': leaving.membershipId });
    expect(entry).toMatchObject({ after: { handedOverTo: heir.membershipId, leftBatches: batches } });
  });

  test('two trainers leave at once, each to the other: one of them stays', async () => {
    const { phone, centreId } = await staff(['manager']);
    const [one, two] = [await staff(['trainer'], { centreId }), await staff(['trainer'], { centreId })];
    await batch(centreId, [one]);
    await batch(centreId, [two]);
    const answers = await Promise.all([
      remove(phone, one.membershipId, { handOverTo: two.membershipId }),
      remove(phone, two.membershipId, { handOverTo: one.membershipId }),
    ]);
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 400]);
    const active = await db.collection('memberships').find({ centreId, status: 'active', roles: 'trainer' }).toArray();
    const all = await db.collection('batches').find({ centreId }).toArray();
    expect(all.flatMap(({ trainerIds }) => trainerIds)).toEqual([active[0]?.userId, active[0]?.userId]);
  });

  test('an invitation that is taken back opens nothing', async () => {
    const { phone } = await staff(['manager']);
    const invited = await invitedBy(phone, trainee());
    await remove(phone, invited.membershipId);
    expect((await newVisitor().activate(invited.login, invited.code)).answer.code).toBe('CODE_INVALID');
  });
});

describe('a new sign-in code', () => {
  test('signs out every device, ends the old PIN, and is worth one new PIN', async () => {
    const { phone, centreId } = await staff(['manager']);
    const who = await person({ centreId });
    const own = newVisitor();
    await own.signIn(who.login);
    const older = (await reset(phone, who.membershipId)).answer.code;
    const { code } = (await reset(phone, who.membershipId)).answer;
    expect((await own.get('/me')).status).toBe(401);
    expect((await own.signIn(who.login, PIN)).answer.code).toBe('BAD_CREDENTIALS');
    expect((await newVisitor().activate(who.login, older, '730164')).answer.code).toBe('CODE_INVALID');
    expect((await newVisitor().activate(who.login, code, '730164')).status).toBe(200);
    expect((await newVisitor().activate(who.login, code, '730164')).answer.code).toBe('CODE_INVALID');
    expect((await own.signIn(who.login, '730164')).status).toBe(200);
    const entries = await db.collection('audit').find({ action: 'people.resetSecret', 'target.id': who.membershipId });
    expect((await entries.toArray()).map(({ after }) => after)).toEqual([{ signedOut: true }, { signedOut: true }]);
  });

  test('made by a trainer, ends when that trainer is removed or is a trainer no more', async () => {
    const { phone, centreId } = await staff(['manager']);
    const remains = await staff(['trainer'], { centreId });
    const leaves = {
      removed: (id: string) => remove(phone, id),
      role: (id: string) => setRoles(phone, id, ['reviewer']),
    };
    for (const [how, leave] of Object.entries(leaves)) {
      const trainer = await staff(['trainer'], { centreId });
      const [one, two, three, four] = await Promise.all([1, 2, 3, 4].map(() => person({ centreId })));
      if (!one || !two || !three || !four) throw new Error('four trainees');
      await batch(centreId, [trainer, remains], [one, two, three, four]);
      const codeFrom = async (by: Phone, { membershipId }: { membershipId: string }) =>
        (await reset(by, membershipId)).answer.code as string;
      const ended = [await codeFrom(trainer.phone, one), await codeFrom(trainer.phone, two)];
      const [byManager, byOther] = [await codeFrom(phone, three), await codeFrom(remains.phone, four)];
      expect((await leave(trainer.membershipId)).status, how).toBe(200);
      for (const [i, who] of [one, two].entries())
        expect((await newVisitor().activate(who.login, ended[i] ?? '', '730164')).answer.code, how).toBe(
          'CODE_INVALID',
        );
      expect((await newVisitor().activate(three.login, byManager, '730164')).status, how).toBe(200);
      expect((await newVisitor().activate(four.login, byOther, '730164')).status, how).toBe(200);
      const entry = await db.collection('audit').findOne({ centreId, 'target.id': trainer.membershipId });
      expect(entry?.after, how).toMatchObject({ endedSignInCodes: 2 });
      // The manager gives a new one.
      expect((await newVisitor().activate(one.login, await codeFrom(phone, one), '730164')).status).toBe(200);
    }
  });

  test('made by a trainer who is a manager too, ends when they are removed, and not while they stay a manager', async () => {
    const { phone, centreId } = await staff(['manager']);
    const both = await staff(['trainer', 'manager'], { centreId });
    const who = await person({ centreId });
    const { code } = (await reset(both.phone, who.membershipId)).answer;
    expect((await setRoles(phone, both.membershipId, ['manager'])).status).toBe(200);
    expect((await newVisitor().activate(who.login, code, '730164')).status).toBe(200);
    const again = await staff(['trainer', 'manager'], { centreId });
    const second = (await reset(again.phone, who.membershipId)).answer.code;
    await remove(phone, again.membershipId);
    expect((await newVisitor().activate(who.login, second, '730164')).answer.code).toBe('CODE_INVALID');
  });

  test('made as a trainer, ends too when they became a manager before they left', async () => {
    const { phone, centreId } = await staff(['manager']);
    const leaves = [
      (id: string) => remove(phone, id),
      async (id: string) => setRoles(phone, id, ['reviewer'], (await saved('memberships', id))?.rev as number),
    ];
    for (const leave of leaves) {
      const trainer = await staff(['trainer'], { centreId });
      const [mine, asManager] = [await person({ centreId }), await person({ centreId })];
      await batch(centreId, [trainer, await staff(['trainer'], { centreId })], [mine]);
      const { code } = (await reset(trainer.phone, mine.membershipId)).answer;
      expect((await setRoles(phone, trainer.membershipId, ['manager'])).status).toBe(200);
      const second = (await reset(trainer.phone, asManager.membershipId)).answer.code;
      expect((await leave(trainer.membershipId)).status).toBe(200);
      expect((await newVisitor().activate(mine.login, code, '730164')).answer.code).toBe('CODE_INVALID');
      expect((await newVisitor().activate(asManager.login, second, '730164')).status).toBe(200);
    }
  });

  test('is never made for the Copilot', async () => {
    const { phone, centreId } = await staff(['manager']);
    const { membershipId } = await person({ centreId });
    const { answer } = await phone.post(`/people/${membershipId}/reset`, undefined, { 'x-acting': 'copilot' });
    expect(answer.code).toBe('COPILOT_FORBIDDEN');
    await giveCode({ membershipId, login: 'x', userId: 'x' }, 'ABC234');
  });
});

test('who may do what (SDD 17.2)', async () => {
  const calls = {
    list: (phone: Phone, _id: string) => phone.get('/people'),
    get: (phone: Phone, id: string) => phone.get(`/people/${id}`),
    invite: (phone: Phone) => invite(phone, [trainee()]),
    setRoles: (phone: Phone, id: string) => setRoles(phone, id, ['trainee']),
    rename: (phone: Phone, id: string) => rename(phone, id, 'Asha Pawar', 1),
    remove: (phone: Phone, id: string) => remove(phone, id),
    reset: (phone: Phone, id: string) => reset(phone, id),
  };
  const may: Record<CentreRole, (keyof typeof calls)[]> = {
    ...{ trainee: [], reviewer: [], assessor: [], supervisor: [] },
    trainer: ['list', 'get', 'reset'],
    manager: ['list', 'get', 'invite', 'setRoles', 'rename', 'remove', 'reset'],
  };
  for (const [role, allowed] of Object.entries(may) as [CentreRole, (keyof typeof calls)[]][]) {
    const who = await staff([role]);
    const own = await person({ centreId: who.centreId });
    await batch(who.centreId, [who], [own]);
    const could = [];
    // Refused before the code of a person's click is asked for, so without one is enough.
    for (const [name, call] of Object.entries(calls)) {
      const { status, answer } = await call(who.phone, own.membershipId);
      if (status < 400) could.push(name);
      else expect(answer.code, `${role} ${name}`).toMatch(/^(FORBIDDEN|EDIT_CONFLICT|INVALID_STATE)$/);
    }
    const reached = allowed.filter((name) => name !== 'reset' || role === 'trainer');
    expect(could, role).toEqual(reached);
  }
  expect((await newVisitor().get('/people')).answer.code).toBe('UNAUTHENTICATED');
});
