// MongoDB in memory, for "pnpm dev" without Docker and for tests. A replica set, because transactions need one.
import { MongoMemoryReplSet } from 'mongodb-memory-server';

const VERSION = '8.0.38'; // Also in compose.yaml.

export const startMemoryDatabase = (port) =>
  MongoMemoryReplSet.create({
    binary: { version: VERSION },
    replSet: { name: 'rs0', count: 1, ip: '127.0.0.1' },
    ...(port ? { instanceOpts: [{ port }] } : {}),
  });

/** Not secret: only for a server on this computer. The live ones are typed into Render by hand. */
export const localSettings = Object.fromEntries(
  ['SESSION_SECRET', 'CSRF_SECRET', 'EDGE_SECRET', 'FINGERPRINT_SECRET'].map((name) => [
    name,
    `only-for-this-computer-${name.toLowerCase()}`,
  ]),
);
