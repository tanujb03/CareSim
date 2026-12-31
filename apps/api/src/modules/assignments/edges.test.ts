import { dayInIndia } from '@caresim/contracts';
import { afterAll, expect, test } from 'vitest';
import type { AttemptDoc } from '../../data/collections.ts';
import { migrate } from '../../data/migrations.ts';
import { newId } from '../../ids.ts';
import { centreTools } from '../../test/centre.ts';
import { type Phone, PIN, signInServer } from '../../test/people.ts';
import { attemptOf, saveAssignment, saveVersion } from '../../test/practice.ts';
import { testDatabase } from '../../test/server.ts';
import { saveScenario } from '../../test/studio.ts';

// What becomes of a visit that is open while something around it changes (S3-01.3).

const database = await testDatabase();
const { db } = database;
await migrate(db);
const { server, person } = await signInServer(database);
const { staff, batch, newVisitor, remove, raw } = centreTools({ db, server, person });
afterAll(async () => {
  await server.close();
  await database.close();
});

const due = (days: number) => dayInIndia(new Date(Date.now() + days * 86_400_000));
type Name = { trainee: { name: string }; status: string };

/** Two trainers, one trainee, and a visit that is open for everybody or for some. */
async function open(forSome = false) {
  const trainer = await staff(['trainer'], { name: 'Kavita' });
  const { centreId } = trainer;
  const other = await staff(['trainer'], { centreId, name: 'Ravi' });
  const manager = await staff(['manager'], { centreId });
  const trainee = async (name: string) => {
    const who = await person({ centreId, name });
    const phone = newVisitor();
    await phone.signIn(who.login);
    return { ...who, phone };
  };
  const asha = await trainee('Asha');
  const batchId = await batch(centreId, [trainer], [asha]);
  const version = await saveScenario(db, { centreId, authorId: trainer.userId });
  const id = newId();
  const { answer } = await trainer.phone.post('/assignments', {
    ...{ id, scenarioId: version.scenarioId, version: 1, batchId, mode: 'guided', languages: ['en'], inputs: 'both' },
    ...{ due: due(3), camera: 'off', supervised: false, hints: true },
    ...(forSome ? { recipientIds: [asha.membershipId] } : {}),
  });
  const opened = await trainer.phone.post(`/assignments/${answer.id}/open`);
  if (opened.status !== 200) throw new Error(JSON.stringify(opened.answer));
  const change = async (who: { membershipId: string }, body: object) => {
    const { rev } = (await manager.phone.get(`/batches/${batchId}`)).answer;
    const saved = await manager.phone.call('PATCH', `/batches/${batchId}`, { rev, ...body });
    if (saved.status !== 200) throw new Error(`${who.membershipId}: ${JSON.stringify(saved.answer)}`);
  };
  const start = (phone: Phone) =>
    phone.post('/attempts', { id: newId(), kind: 'assigned', assignmentId: id, language: 'en' });
  const see = async (phone: Phone) => (await phone.get(`/assignments/${id}`)).answer;
  const where = async (phone: Phone) =>
    (await phone.get(`/assignments/${id}/progress`)).answer.items.map((one: Name) => [one.trainee.name, one.status]);
  return { trainer, other, manager, trainee, asha, centreId, batchId, version, id, change, start, see, where };
}

test('whoever joins the batch later gets a visit for everybody, and none that was set for some', async () => {
  for (const forSome of [false, true]) {
    const { asha, trainee, trainer, change, start, see, where } = await open(forSome);
    const farhan = await trainee('Farhan');
    await change(farhan, { memberIds: [asha.membershipId, farhan.membershipId] });
    expect((await see(farhan.phone)).code).toBe(forSome ? 'NOT_FOUND' : undefined);
    expect((await start(farhan.phone)).status).toBe(forSome ? 404 : 201);
    expect(await where(trainer.phone)).toEqual(
      forSome
        ? [['Asha', 'not_started']]
        : [
            ['Asha', 'not_started'],
            ['Farhan', 'open'],
          ],
    );
  }
});

test('whoever leaves the batch before they began has it no longer, and is no longer counted', async () => {
  const { asha, trainer, change, start, see, where } = await open();
  await change(asha, { memberIds: [] });
  expect((await see(asha.phone)).code).toBe('NOT_FOUND');
  expect((await start(asha.phone)).answer.code).toBe('NOT_FOUND');
  expect(await where(trainer.phone)).toEqual([]);
});

test('whoever is removed from the centre after they finished is still counted, by the name this centre has', async () => {
  const { asha, manager, trainer, centreId, batchId, version, id, where } = await open();
  const own = {
    centreId,
    batchId,
    traineeId: asha.userId,
    assignmentId: id,
    kind: 'assigned' as const,
    spokenTurns: 3,
  };
  await db.collection<AttemptDoc>('attempts').insertOne(attemptOf(version, { ...own, status: 'completed' }));
  expect((await remove(manager.phone, asha.membershipId)).status).toBe(200);
  expect(await where(trainer.phone)).toEqual([['Asha', 'done']]);
});

test('a paused scenario: nobody starts, whoever is inside may finish, and the visit stays open for when it goes on', async () => {
  const { asha, trainee, trainer, manager, version, id, change, start, see } = await open();
  const farhan = await trainee('Farhan');
  await change(farhan, { memberIds: [asha.membershipId, farhan.membershipId] });
  const begun = (await start(asha.phone)).answer;
  const at = version.scenarioId;
  expect((await manager.phone.confirmed('versions.suspend', at, { reason: 'A joke at turn 4' })).status).toBe(200);
  expect((await start(farhan.phone)).answer.code).toBe('SCENARIO_SUSPENDED');
  // Everybody who sees the visit sees that it is paused, and nobody why: that can name a secret.
  const [mine, theirs, all] = [await see(farhan.phone), await see(trainer.phone), await see(manager.phone)];
  expect([mine.status, mine.paused, theirs.paused, all.paused]).toEqual(['open', true, true, true]);
  expect(JSON.stringify([mine, theirs, all, (await start(farhan.phone)).answer])).not.toContain('joke');
  // Whoever is inside goes on, also on another phone.
  const second = newVisitor();
  await second.signIn(asha.login);
  const moved = await second.post(`/attempts/${begun.id}/device`, { secret: PIN, reason: 'battery' });
  expect(moved.status).toBe(200);
  const device = { 'x-device-key': moved.answer.deviceKey, 'x-device-no': String(moved.answer.deviceNo) };
  const turn = { turnId: newId(), n: 0, text: 'May I come in?', input: 'text' };
  expect((await second.call('POST', `/attempts/${begun.id}/turns`, turn, device)).status).toBe(200);
  const finished = await second.confirmed('attempts.finish', begun.id, undefined, device);
  expect(finished.answer.status).toBe('completed');
  // More time is still possible. Opening again what was closed is not, until a reviewer has started it again.
  const { rev } = await see(trainer.phone);
  expect((await trainer.phone.call('PATCH', `/assignments/${id}`, { rev, due: due(9) })).status).toBe(200);
  await trainer.phone.post(`/assignments/${id}/close`);
  const again = () => trainer.phone.post(`/assignments/${id}/reopen`, { due: due(9) });
  expect((await again()).answer).toMatchObject({ code: 'INVALID_STATE', details: { status: 'suspended' } });
  const reviewer = await staff(['reviewer'], { centreId: version.centreId });
  await reviewer.phone.confirmed('versions.restore', at, { reason: 'It is none' });
  expect((await again()).answer.status).toBe('open');
  expect((await see(farhan.phone)).paused).toBeUndefined();
  expect((await start(farhan.phone)).status).toBe(201);
});

test('only a visit with the version that is paused says so, beside one with another version of the same scenario', async () => {
  const { trainer, version, id, batchId } = await open();
  const { centreId, scenarioId, n } = version;
  const other = await saveVersion(db, centreId, { scenarioId, n: n + 1, status: 'suspended' });
  const { _id } = await saveAssignment(db, other, { batchId });
  const items: { id: string; paused?: true }[] = (await trainer.phone.get('/assignments')).answer.items;
  expect(new Map(items.map((one) => [one.id, one.paused]))).toEqual(
    new Map([
      [id, undefined],
      [_id, true],
    ]),
  );
});

test('a trainer who is removed: the visit goes with the batch to whoever takes over, and to nobody else', async () => {
  const { trainer, other, manager, id, batchId, see, where } = await open();
  // The only trainer of a batch cannot go without somebody to take over.
  const alone = await remove(manager.phone, trainer.membershipId);
  expect(alone.answer).toMatchObject({ code: 'HAS_OPEN_WORK', details: { assignments: [{ id, batchId }] } });
  expect((await see(other.phone)).code).toBe('NOT_FOUND');
  expect((await remove(manager.phone, trainer.membershipId, { handOverTo: other.membershipId })).status).toBe(200);
  expect((await see(trainer.phone)).code).toBeDefined();
  expect(await where(other.phone)).toEqual([['Asha', 'not_started']]);
  expect((await other.phone.post(`/assignments/${id}/close`)).answer.status).toBe('closed');
  // Nothing of it was lost on the way.
  expect(await raw('assignments').countDocuments({ _id: id, batchId, status: 'closed' })).toBe(1);
});
