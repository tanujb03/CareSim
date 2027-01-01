// The built API with a database in memory, for the browser tests: the demo centres, and one invited trainee.
import { readFileSync } from 'node:fs';
import { MongoClient } from 'mongodb';
import { localSettings, startBrowserDatabase } from '../tools/memory-database.mjs';

const memory = await startBrowserDatabase();
const { EDGE_SECRET } = process.env; // Shared with the web app, by playwright.config.ts.
Object.assign(process.env, localSettings, { NODE_ENV: 'test', MONGODB_URI: memory.getUri(), MONGODB_DB: 'caresim' });
if (EDGE_SECRET) process.env.EDGE_SECRET = EDGE_SECRET;

const { signInCodeHash } = await import('../apps/api/dist/modules/identity/codes.js');
const { hashSecret } = await import('../apps/api/dist/modules/identity/secrets.js');
const { migrate } = await import('../apps/api/dist/data/migrations.js');
const { nameKey } = await import('../apps/api/dist/modules/centres/names.js');
const { addDemo } = await import('../apps/api/dist/data/demo.js');
const client = new MongoClient(memory.getUri());
const db = client.db('caresim');
await migrate(db);
// The same as "pnpm seed" uses on this computer.
await addDemo(db, { pin: await hashSecret('482915'), password: await hashSecret('only-on-this-computer') });

const centre = await db.collection('centres').findOne({ code: 'SHAKTI' });
const until = new Date(Date.now() + 86_400_000);
// One for each test that starts with a printed code.
for (const n of [1, 2, 3]) {
  const [login, code, name] = [`SHAKTI-900${n}`, 'ABC234', 'आशा पवार'];
  const hash = signInCodeHash(localSettings.FINGERPRINT_SECRET, login, code);
  const userId = `0193f2a0-1111-7abc-8def-01234567890${n}`;
  await db.collection('users').insertOne({ _id: userId, login, name });
  await db.collection('memberships').insertOne({
    ...{ _id: `0193f2a0-3333-7abc-8def-01234567890${n}`, userId, centreId: centre._id, login, name, nameKey: 'as pvr' },
    ...{ rev: 0, roles: ['trainee'], status: 'invited', code: { hash, until, resets: false } },
  });
}

// A trainee whose login is an email, and so has a password.
const withEmail = '0193f2a0-1111-7abc-8def-012345678911';
const email = { login: 'asha@example.org', name: 'आशा पवार' };
await db
  .collection('users')
  .insertOne({ _id: withEmail, ...email, secretHash: await hashSecret('only-on-this-computer') });
await db.collection('memberships').insertOne({
  ...{
    _id: '0193f2a0-3333-7abc-8def-012345678930',
    userId: withEmail,
    centreId: centre._id,
    ...email,
    nameKey: 'as pvr',
  },
  ...{ rev: 0, roles: ['trainee'], status: 'active' },
});

// Somebody who trains in both centres, and a trainee with two messages.
const both = '0193f2a0-1111-7abc-8def-012345678910';
const secretHash = await hashSecret('only-on-this-computer');
const person = { login: 'both@example.org', name: 'Meera Kulkarni' };
await db.collection('users').insertOne({ _id: both, ...person, secretHash });
for (const [n, { _id: centreId }] of (await db.collection('centres').find().sort({ code: -1 }).toArray()).entries())
  await db.collection('memberships').insertOne({
    ...{ _id: `0193f2a0-3333-7abc-8def-01234567892${n}`, userId: both, centreId, ...person, nameKey: 'mr klkrn' },
    ...{ rev: 0, roles: ['trainer'], status: 'active' },
  });
// People of the centre for the tests that change somebody: a second manager, and trainers who may be removed.
const centreManager = await db.collection('memberships').findOne({ centreId: centre._id, roles: 'manager' });
const course = await db.collection('frameworks').findOne({ code: 'HSS/Q6002' });
const staff = [
  ['ila@example.org', 'Ila Rane', ['manager']],
  ['vikram@example.org', 'Vikram Shinde', ['trainer']],
  ['leena@example.org', 'Leena Bapat', ['trainer']],
  ['omkar@example.org', 'Omkar Jadhav', ['trainer']],
  // The newest come first in the list of people. These stand behind those whom a test looks for on its first page.
  ...Array.from({ length: 8 }, (_, n) => [`reviewer${n}@example.org`, `Reviewer ${n}`, ['reviewer']]),
  // Somebody who writes and judges, but never the same scenario.
  ['ravina@example.org', 'Ravina Sane', ['trainer', 'reviewer']],
  ['tara@example.org', 'Tara Mane', ['reviewer']],
  ['suresh@example.org', 'Suresh Nene', ['reviewer']],
  ['geeta@example.org', 'Geeta Sathe', ['reviewer']],
  ['anil@example.org', 'Anil Pednekar', ['reviewer']],
  ['gauri@example.org', 'Gauri Dixit', ['manager']],
  ['hari@example.org', 'Hari Gokhale', ['reviewer']],
  // One for each worker of the tests that do not care which manager it is.
  ...Array.from({ length: 16 }, (_, n) => [`manager${n}@example.org`, `Manager ${n}`, ['manager']]),
  // The same for those who write scenarios: a page of the studio reads a lot at once.
  ...Array.from({ length: 8 }, (_, n) => [`writer${n}@example.org`, `Writer ${n}`, ['trainer']]),
];
/** Two digits at the end of an ID. */
const nth = (n) => String(40 + n).padStart(2, '0');
for (const [n, [login, name, roles]] of staff.entries()) {
  const userId = `0193f2a0-1111-7abc-8def-0123456789${nth(n)}`;
  await db.collection('users').insertOne({ _id: userId, login, name, secretHash });
  await db.collection('memberships').insertOne({
    ...{ _id: `0193f2a0-3333-7abc-8def-0123456789${nth(n)}`, userId, centreId: centre._id, login, name },
    ...{ nameKey: nameKey(name), rev: 0, roles, status: 'active' },
  });
}
// Batches that only these tests change. The first is Vikram's alone.
const classes = [
  ...['Morning class', 'Evening class', 'Weekend class', 'Night class', 'Rainy class', 'Dawn class', 'Dusk class'],
  ...['North class', 'South class', 'East class'],
];
const batchId = (n) => `0193f2a0-5555-7abc-8def-01234567890${n}`;
for (const [n, name] of classes.entries())
  await db.collection('batches').insertOne({
    ...{ _id: batchId(n), centreId: centre._id, name, status: 'active', rev: 0 },
    ...{
      frameworkId: course._id,
      trainerIds: [`0193f2a0-1111-7abc-8def-01234567894${n === 0 ? 1 : 2}`],
      memberIds: [],
    },
    ...{ changedBy: centreManager.userId, changedAt: new Date('2026-12-03T06:00:00.000Z') },
  });
// Trainees for the tests that correct a name or move somebody, each with the batches they are in.
const [NORTH, EAST] = [7, 9];
const trainees = [
  // These two are for the tests that change nothing.
  ['Lalita Pol', [NORTH]],
  ['Usha Rege', [NORTH, EAST]],
  ['Savita Kalle', [NORTH]],
  ['Mohini Gore', [NORTH]],
  ['Nitin Salvi', [NORTH]],
  ['Vinod Tupe', [NORTH]],
  ['Kiran Lad', [NORTH]],
  ['Jyoti Bane', [NORTH, EAST]],
  ['Datta Wagh', []],
  // For the Copilot.
  ['Prakash Dalvi', []],
  // For the test that counts messages. In no batch, because the tests that set a visit send one to everybody in theirs.
  ['Sarita Naik', []],
  // For the list of messages with nothing in it.
  ['Rohini Kadam', []],
];
// Of these only the last two sign in, so only they have a PIN.
const pinHash = await hashSecret('482915');
for (const [n, [name, places]] of trainees.entries()) {
  const [userId, login] = [`0193f2a0-1111-7abc-8def-0123456795${nth(n)}`, `SHAKTI-91${nth(n)}`];
  await db.collection('users').insertOne({
    _id: userId,
    login,
    name,
    secretHash: ['SHAKTI-9150', 'SHAKTI-9151'].includes(login) ? pinHash : secretHash,
  });
  await db.collection('memberships').insertOne({
    ...{ _id: `0193f2a0-3333-7abc-8def-0123456795${nth(n)}`, userId, centreId: centre._id, login, name },
    ...{ nameKey: nameKey(name), rev: 0, roles: ['trainee'], status: 'active' },
  });
  const theirs = { _id: { $in: places.map(batchId) } };
  await db.collection('batches').updateMany(theirs, { $push: { memberIds: userId } });
}
// The three scenarios, open to trainees, by Kavita. "Found on the floor" is not approved in Marathi.
const kavita = await db.collection('users').findOne({ login: 'kavita@example.org' });
const at = new Date('2026-12-20T06:00:00.000Z');
const stamp = { rev: 0, changedBy: kavita._id, changedAt: at };
for (const [n, name] of ['bath', 'tablet', 'floor'].entries()) {
  const file = new URL(`../content/scenarios/${name}.json`, import.meta.url);
  const { content, goals } = JSON.parse(readFileSync(file, 'utf8'));
  const [scenarioId, ofCentre] = [`0193f2a0-6666-7abc-8def-01234567890${n}`, { centreId: centre._id }];
  const status = 'published';
  const words = Object.entries(content.text);
  await db.collection('scenarios').insertOne({
    ...{ _id: scenarioId, ...ofCentre, authorId: kavita._id, status, lastNumber: 1, wasCritical: false, ...stamp },
    title: Object.fromEntries(words.map(([language, { title }]) => [language, title])),
    ...{ safetyCritical: content.meta.safetyCritical, criterionIds: content.criteria.map(({ id }) => id) },
    versions: [{ n: 1, status, updated: at }],
  });
  await db.collection('scenarioVersions').insertOne({
    ...{ _id: `0193f2a0-7777-7abc-8def-01234567890${n}`, ...ofCentre, scenarioId, n: 1, status, content, ...stamp },
    ...{ authorId: kavita._id, writerIds: [kavita._id], findings: [], decisions: [] },
    languages: words.map(([language]) => ({ language, approved: name !== 'floor' || language !== 'mr' })),
  });
  for (const { id, text } of goals)
    await db
      .collection('goals')
      .updateOne(
        { _id: id },
        { $setOnInsert: { ...ofCentre, text, criterionIds: [], active: true, ...stamp } },
        { upsert: true },
      );
}

// Somebody who chose Marathi while it could still be chosen.
await db.collection('users').updateOne({ login: 'SHAKTI-0412' }, { $set: { settings: { language: 'mr' } } });
const reader = await db.collection('users').findOne({ login: 'SHAKTI-9150' });
await db.collection('notifications').insertMany(
  [
    { kind: 'visit_ready', values: {}, about: { en: 'The extra tablet' } },
    { kind: 'visit_reviewed', values: { trainer: 'Kavita' }, about: { en: 'Mr. Joshi' } },
  ].map((one, n) => ({
    ...{ _id: `0193f2a0-4444-7abc-8def-01234567890${n}`, userId: reader._id, ...one, link: '/visits', read: false },
    createdAt: new Date(Date.now() - (2 - n) * 7_200_000),
  })),
);
// For the visits on two phones (../visit): the bath 40 times, one for each repeat.
const { STAND_IN_DELAY } = process.env;
if (STAND_IN_DELAY) {
  const bath = await db.collection('scenarioVersions').findOne({ _id: '0193f2a0-7777-7abc-8def-012345678900' });
  await db.collection('scenarioVersions').insertMany(
    Array.from({ length: 40 }, (_, n) => {
      const end = `7abc-8def-0123456789${String(n).padStart(2, '0')}`;
      return { ...bath, _id: `0193f2a0-7788-${end}`, scenarioId: `0193f2a0-6688-${end}`, status: 'published' };
    }),
  );
}
await client.close();

await import(STAND_IN_DELAY ? './slow-api.mjs' : '../apps/api/dist/main.js');
