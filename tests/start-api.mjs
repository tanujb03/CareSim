// The built API with a database in memory, for the browser tests. One invited trainee is waiting in it.
import { MongoClient } from 'mongodb';
import { localSettings, startMemoryDatabase } from '../tools/memory-database.mjs';

const memory = await startMemoryDatabase();
const { EDGE_SECRET } = process.env; // Shared with the web app, by playwright.config.ts.
Object.assign(process.env, localSettings, { NODE_ENV: 'test', MONGODB_URI: memory.getUri(), MONGODB_DB: 'caresim' });
if (EDGE_SECRET) process.env.EDGE_SECRET = EDGE_SECRET;

const { signInCodeHash } = await import('../apps/api/dist/modules/identity/codes.js');
const [login, code] = ['SHAKTI-0417', 'ABC234'];
const hash = signInCodeHash(localSettings.FINGERPRINT_SECRET, login, code);
const client = new MongoClient(memory.getUri());
const db = client.db('caresim');
const until = new Date(Date.now() + 86_400_000);
await db
  .collection('users')
  .insertOne({ _id: '0193f2a0-1111-7abc-8def-0123456789ab', login, name: 'आशा पवार', code: { hash, until } });
await client.close();

await import('../apps/api/dist/main.js');
