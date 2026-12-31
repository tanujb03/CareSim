import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Doc } from '../../data/demo.ts';
import { addGuestCentre, GUEST_SCENARIO, guestPerson, guestScenario } from '../../data/guest-centre.ts';
import { migrate } from '../../data/migrations.ts';
import { system } from '../../data/repository.ts';
import { newId } from '../../ids.ts';
import { newPhone, type Phone, signInServer } from '../../test/people.ts';
import { testDatabase } from '../../test/server.ts';
import { createChecks } from '../studio/checks.ts';
import { createDemo } from './demo.ts';

const { db, client, close } = await testDatabase();
let own: Awaited<ReturnType<typeof signInServer>>;
beforeAll(async () => {
  await migrate(db);
  await addGuestCentre(db);
  own = await signInServer({ db, client }, { demo: createDemo(db, 1000) });
});
afterAll(async () => {
  await own.server.close();
  await close();
});
const raw = (name: string) => db.collection<Doc>(name);
async function guest(role: string): Promise<Phone> {
  const phone = newPhone(own.server);
  await phone.post('/auth/guest');
  await phone.post('/me/membership', { role });
  return phone;
}

test('the four people whom a guest can be are who the pages say, each with that one role', async () => {
  const names = {
    trainee: 'Asha Pawar',
    trainer: 'Kavita Deshmukh',
    reviewer: 'Neha Joglekar',
    manager: 'Sameer Patil',
  };
  for (const role of ['trainee', 'trainer', 'reviewer', 'manager'] as const) {
    const { userId, membershipId } = guestPerson(role);
    const found = await raw('memberships').findOne({ _id: membershipId });
    expect(found).toMatchObject({ userId, name: names[role], roles: [role], status: 'active' });
  }
});

test('starting the server again leaves the centre as it was', async () => {
  const everything = async () =>
    JSON.stringify(
      await Promise.all(
        ['centres', 'users', 'batches', 'scenarios', 'goals'].map((name) =>
          raw(name).find().sort({ _id: 1 }).toArray(),
        ),
      ),
    );
  const before = await everything();
  await addGuestCentre(db);
  expect(await everything()).toBe(before);
});

test('INV-04: another scenario in the folder "content" becomes a new version, and the old one stays as it was', async () => {
  const versions = () => raw('scenarioVersions').find(GUEST_SCENARIO).sort({ n: 1 }).toArray();
  const [first] = await versions();
  // As if the file had been another one until now.
  const old = { fingerprint: 'another', content: { ...(first?.content as object), hints: [] } };
  await raw('scenarioVersions').updateOne({ _id: first?._id ?? '' }, { $set: old });
  await addGuestCentre(db);
  const [one, two, ...more] = await versions();
  expect([one, two?.n, more]).toEqual([{ ...first, ...old }, 2, []]);
  expect(two?.content).toEqual(first?.content);
  await guest('trainer');
  expect(await raw('assignments').findOne({}, { sort: { _id: -1 } })).toMatchObject({ version: 2 });
  expect(await raw('attempts').findOne({}, { sort: { _id: -1 } })).toMatchObject({ versionId: two?._id });
});

test('a trainer finds three visits to review, the unsafe one first, and one that is done', async () => {
  const phone = await guest('trainer');
  const queue = async (show: string) => (await phone.get(`/review/queue?show=${show}`)).answer.items;
  const waiting = await queue('waiting');
  expect(waiting.map((one: { trainee: { name: string }; flags: string[] }) => [one.trainee.name, one.flags])).toEqual([
    ['Vikas Chavan', ['safety', 'uncertain']],
    ['Sneha Khan', ['disagreement', 'uncertain']],
    ['Lata Thorat', ['uncertain']],
  ]);
  expect((await queue('reviewed')).map((one: { trainee: { name: string } }) => one.trainee.name)).toEqual([
    'Nitin Mane',
  ]);
  for (const { attemptId } of waiting) {
    const { status, answer } = await phone.get(`/review/attempts/${attemptId}`);
    expect(status).toBe(200);
    // Nothing says that an AI has judged, because none has.
    expect(JSON.stringify(answer)).not.toMatch(/"source":"ai"|"model"/);
  }
});

test('every reply in a prepared visit is marked as prepared', async () => {
  await guest('trainer');
  const turns = await raw('turns').find().toArray();
  expect(turns.length).toBeGreaterThan(10);
  expect(turns.filter(({ reply }) => (reply as { prepared: boolean }).prepared !== true)).toEqual([]);
});

test('the scenario that waits for a reviewer says what the real check finds, and nothing else', async () => {
  const [version] = await raw('scenarioVersions').find({ status: 'in_review' }).toArray();
  const report = await createChecks()(guestScenario('floor').content, []);
  expect(version?.findings).toEqual(report.findings);
});

test('two presses at once make the things of a guest once', async () => {
  const phone = newPhone(own.server);
  await phone.post('/auth/guest');
  const count = () => raw('assignments').countDocuments();
  const before = await count();
  await Promise.all(['trainer', 'reviewer', 'manager'].map((role) => phone.post('/me/membership', { role })));
  expect(await count()).toBe(before + 1);
});

test('a visit of a guest is over after six turns, is theirs to review, and no AI is asked before somebody looks', async () => {
  const phone = newPhone(own.server);
  await phone.post('/auth/guest');
  const id = newId();
  const { scenarioId } = GUEST_SCENARIO;
  const { answer } = await phone.post('/attempts', { id, kind: 'demo', scenarioId, language: 'en' });
  const key = { 'x-device-key': answer.deviceKey, 'x-device-no': '1' };
  const closed: boolean[] = [];
  for (let n = 0; n < 6; n++) {
    const { text } = await phone.post(
      `/attempts/${id}/turns`,
      { turnId: newId(), n, text: 'greeted', input: 'text' },
      key,
    );
    closed.push(/"closed":true/.test(text));
  }
  expect(closed).toEqual([false, false, false, false, false, true]);
  const jobs = await system(db, 'jobs').find({ 'payload.attemptId': id }).toArray();
  expect(jobs.map(({ kind }) => kind)).toEqual(['debrief.rules']);
  await phone.post('/me/membership', { role: 'trainer' });
  const { items } = (await phone.get('/review/queue?show=waiting')).answer;
  expect(items.map((one: { attemptId: string }) => one.attemptId)).toContain(id);
});
