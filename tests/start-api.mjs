// The built API with a database in memory, for the browser tests.
import { localSettings, startMemoryDatabase } from '../tools/memory-database.mjs';

const memory = await startMemoryDatabase();
Object.assign(process.env, localSettings, { NODE_ENV: 'test', MONGODB_URI: memory.getUri(), MONGODB_DB: 'caresim' });
await import('../apps/api/dist/main.js');
