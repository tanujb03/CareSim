// The built API with a database in memory, for the browser tests: the demo centres, and one invited trainee.
import { MongoClient } from 'mongodb';
import { localSettings, startBrowserDatabase } from '../tools/memory-database.mjs';

const memory = await startBrowserDatabase();
const { EDGE_SECRET } = process.env; // Shared with the web app, by playwright.config.ts.
Object.assign(process.env, localSettings, { NODE_ENV: 'test', MONGODB_URI: memory.getUri(), MONGODB_DB: 'caresim' });
if (EDGE_SECRET) process.env.EDGE_SECRET = EDGE_SECRET;

const { signInCodeHash } = await import('../apps/api/dist/modules/identity/codes.js');
const { hashSecret } = await import('../apps/api/dist/modules/identity/secrets.js');
const { migrate } = await import('../apps/api/dist/data/migrations.js');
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
// Somebody who chose Marathi while it could still be chosen.
await db.collection('users').updateOne({ login: 'SHAKTI-0412' }, { $set: { settings: { language: 'mr' } } });
const reader = await db.collection('users').findOne({ login: 'SHAKTI-0417' });
await db.collection('notifications').insertMany(
  [
    { kind: 'visit_ready', values: {}, about: { en: 'The extra tablet' } },
    { kind: 'visit_reviewed', values: { trainer: 'Kavita' }, about: { en: 'Mr. Joshi' } },
  ].map((one, n) => ({
    ...{ _id: `0193f2a0-4444-7abc-8def-01234567890${n}`, userId: reader._id, ...one, link: '/visits', read: false },
    createdAt: new Date(Date.now() - (2 - n) * 7_200_000),
  })),
);
await client.close();

await import('../apps/api/dist/main.js');
