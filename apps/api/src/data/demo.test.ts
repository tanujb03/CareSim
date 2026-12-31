import type { Batch, Person } from '@caresim/contracts';
import { afterAll, expect, test } from 'vitest';
import { isOnThisComputer } from '../local.ts';
import { hashSecret } from '../modules/identity/secrets.ts';
import { newPhone, PASSWORD, type Phone, PIN, signInServer } from '../test/people.ts';
import { testDatabase } from '../test/server.ts';
import type { VersionDoc } from './collections.ts';
import { addDemo } from './demo.ts';
import { addDemoScenarios } from './demo-scenarios.ts';
import { COLLECTION_NAMES, migrate } from './migrations.ts';
import { fingerprint } from './repository.ts';

const database = await testDatabase();
const { db } = database;
await migrate(db);
const hashes = { pin: await hashSecret(PIN), password: await hashSecret(PASSWORD) };
const added = await addDemo(db, hashes);
const { server } = await signInServer(database);
afterAll(async () => {
  await server.close();
  await database.close();
});

const everything = async () =>
  JSON.stringify(
    await Promise.all(COLLECTION_NAMES.map((name) => db.collection(name).find().sort({ _id: 1 }).toArray())),
  );
const signedIn = async (login: string, secret = PASSWORD) => {
  const phone = newPhone(server);
  expect((await phone.signIn(login, secret)).status).toBe(200);
  return phone;
};
const all = async (phone: Phone, path: string) => (await phone.get(`${path}?limit=100`)).answer.items;

test('twice gives the same as once, also with other secrets, and does not undo what somebody changed', async () => {
  expect(added).toBeGreaterThan(80);
  const before = await everything();
  expect(await addDemo(db, { pin: 'other', password: 'other' })).toBe(0);
  expect(await everything()).toBe(before);
  const batch = { name: 'Batch 1' };
  await db.collection('batches').updateOne(batch, { $set: { name: 'Renamed' } });
  await addDemo(db, hashes);
  expect(await db.collection('batches').countDocuments({ name: 'Renamed' })).toBe(1);
  await db.collection('batches').updateOne({ name: 'Renamed' }, { $set: batch });
});

test('INV-04 the three scenarios can be set and copied at once, and adding them again changes nothing', async () => {
  // Three scenarios with a version each, and their goals.
  expect(await addDemoScenarios(db)).toBeGreaterThan(6);
  const before = await everything();
  expect(await addDemoScenarios(db)).toBe(0);
  expect(await everything()).toBe(before);
  const kavita = await signedIn('kavita@example.org');
  const live = (await all(kavita, '/scenarios')).map(
    (one: { title: { en: string }; versions: { status: string }[] }) => [...[one.title.en, one.versions[0]?.status]],
  );
  expect(live.sort()).toEqual([
    ['Found on the floor', 'published'],
    ['Mr. Joshi doesn’t want a bath', 'published'],
    ['The extra tablet', 'published'],
  ]);
  // Those of the three languages, and the centre's own goals with their words.
  const [{ id }] = await all(kavita, '/scenarios');
  const version = (await kavita.get(`/scenarios/${id}/versions/1`)).answer;
  expect(version.languages).toHaveLength(3);
  const goals = await all(kavita, '/goals');
  for (const { id: used, kind } of version.content.criteria)
    if (kind !== 'official') expect(goals.map((one: { id: string }) => one.id)).toContain(used);
  // As publishing leaves it: whoever changes a goal later changes no word of a published version.
  const ofCentre = (await db.collection<{ _id: string }>('goals').find().toArray()).map(({ _id }) => _id);
  const saved = await db.collection('scenarioVersions').find<VersionDoc>({ n: 1, findingsAre: 'full' }).toArray();
  expect(saved).toHaveLength(3);
  for (const { content, fingerprint: print, goalWording = {} } of saved) {
    expect(print).toBe(fingerprint(content));
    const used = content.criteria.map((one) => one.id).filter((one) => ofCentre.includes(one));
    expect(Object.keys(goalWording).sort()).toEqual(used.sort());
  }
  // The other centre sees none of them.
  expect(await all(await signedIn('kishor@example.org'), '/scenarios')).toEqual([]);
});

test('INV-04 what somebody changed in the three scenarios stays as they left it when they are added again', async () => {
  const [version, goal] = await Promise.all([
    db.collection('scenarioVersions').findOneAndUpdate({ n: 1 }, { $set: { status: 'suspended' } }),
    db.collection('goals').findOneAndUpdate({ criterionIds: [] }, { $set: { 'text.en': 'Asks first' } }),
  ]);
  const scenario = { versions: { $elemMatch: { n: 1 } } };
  await db.collection('scenarios').updateOne(scenario, { $set: { status: 'suspended' } });
  expect([version, goal]).not.toContain(null);
  const before = await everything();
  expect(await addDemoScenarios(db)).toBe(0);
  expect(await everything()).toBe(before);
});

test('it can still be topped up after someone was removed and came back', async () => {
  const memberships = db.collection<{ _id: string }>('memberships');
  const kavita = await memberships.findOne({ login: 'kavita@example.org' });
  if (!kavita) throw new Error('no Kavita');
  await memberships.deleteOne({ _id: kavita._id });
  await memberships.insertOne({ ...kavita, _id: 'came-back' });
  await db.collection('centres').deleteOne({ code: 'NIRMAL' });
  expect(await addDemo(db, hashes)).toBe(1);
  await memberships.deleteOne({ _id: 'came-back' });
  await memberships.insertOne(kavita);
});

test('the numbers and people of the screens', async () => {
  const phone = await signedIn('sameer@example.org');
  const batches: Batch[] = await all(phone, '/batches');
  const seen = batches
    .map(({ name, memberCount, trainers }) => [name, memberCount, trainers.map((t) => t.name)])
    .sort();
  expect(seen).toEqual([
    ['Batch 1', 24, ['Rajesh Kale']],
    ['Batch 2', 22, ['Rajesh Kale', 'Kavita Deshmukh']],
    ['Batch 3', 25, ['Kavita Deshmukh']],
  ]);
  const people: Person[] = await all(phone, '/people');
  expect(people.filter(({ roles }) => roles.includes('trainee'))).toHaveLength(72);
  expect(people.find(({ login }) => login === 'SHAKTI-0417')).toMatchObject({ name: 'Asha Pawar' });
  expect(people.find(({ login }) => login === 'SHAKTI-0422')).toMatchObject({ batches: [{ name: 'Batch 3' }] });
  expect(people.find(({ email }) => email === 'rajesh@example.org')?.status).toBe('invited');
  expect((await phone.get('/centre')).answer).toMatchObject({ code: 'SHAKTI', keepMonths: 12, independentLimit: 3 });
  // The next ID is the one on the screen with the cards.
  const person = { id: '01940000-0000-7000-8000-000000000001', name: 'Pooja Naik', roles: ['trainee'] };
  const { answer } = await phone.confirmed('people.invite', '', { people: [person] });
  expect(answer.people[0].person.login).toBe('SHAKTI-0431');
  await signedIn('SHAKTI-0417', PIN);
});

test('INV-09: neither demo centre sees anything of the other', async () => {
  const [ours, theirs] = [await signedIn('sameer@example.org'), await signedIn('smita@example.org')];
  const [mine, other] = [ours, theirs].map(async (phone) => ({
    people: (await all(phone, '/people')) as Person[],
    batches: (await all(phone, '/batches')) as Batch[],
  }));
  const [a, b] = [await mine, await other];
  if (!a || !b) throw new Error('two centres');
  expect([b.people.length, b.batches.length]).toEqual([6, 1]);
  const idsOf = ({ people, batches }: typeof a) => [...people, ...batches].map(({ id }) => id);
  for (const [phone, own, foreign] of [
    [ours, a, b],
    [theirs, b, a],
  ] as const) {
    expect(idsOf(own).filter((id) => idsOf(foreign).includes(id))).toEqual([]);
    expect((await phone.get(`/people/${foreign.people[0]?.id}`)).answer.code).toBe('NOT_FOUND');
    expect((await phone.get(`/batches/${foreign.batches[0]?.id}`)).answer.code).toBe('NOT_FOUND');
  }
});

test('a known PIN is used only for a database on this computer', () => {
  const here = ['127.0.0.1:27027'];
  // A tunnel: the address is this computer, and the database says that it is not.
  for (const names of [[], ['shard-0.example.net:27017'], ['localhost:1', 'db:1']])
    expect(isOnThisComputer('mongodb://localhost:27027/', names)).toBe(false);
  const uris = {
    'mongodb://localhost:27027/?replicaSet=rs0': true,
    'mongodb://127.0.0.1:1,localhost:2/x': true,
    'mongodb+srv://me:pw@cluster0.example.net/': false,
    'mongodb+srv://localhost/': false,
    'mongodb://localhost:27017,db.example.net:27017/': false,
    'mongodb://localhost@db.example.net/': false,
    'mongodb://localhost.example.net/': false,
    '': false,
  };
  for (const [uri, local] of Object.entries(uris)) expect(isOnThisComputer(uri, here), uri).toBe(local);
});
