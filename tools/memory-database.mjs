// MongoDB in memory, for "pnpm dev" without Docker and for tests. A replica set, because transactions need one.
import { mkdirSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

const VERSION = '8.0.38'; // Also in compose.yaml.

/** Stopped with "stop()", it removes its files. Whoever is ended by force cannot, and gives a folder of its own. */
export const startMemoryDatabase = (port, dbPath) =>
  MongoMemoryReplSet.create({
    binary: { version: VERSION },
    replSet: { name: 'rs0', count: 1, ip: '127.0.0.1' },
    instanceOpts: [{ ...(port ? { port } : {}), ...(dbPath ? { dbPath } : {}) }],
  });

/**
 * Playwright on Windows ends its servers by force. So the browser tests have this one folder, 0.2 GB, for every run.
 * With a port of its own a run has a folder of its own, and can go on beside another one.
 */
const { TEST_PORT } = process.env;
const BROWSER_TESTS = join(tmpdir(), `caresim-browser-tests${TEST_PORT ? `-${TEST_PORT}` : ''}`);
/** Removes it whole or not at all: while a database uses the folder, it cannot be moved, and this throws. */
export function removeBrowserDatabase() {
  const away = `${BROWSER_TESTS}-old`;
  rmSync(away, { recursive: true, force: true });
  for (let tries = 1; ; tries++) {
    try {
      renameSync(BROWSER_TESTS, away);
      break;
    } catch (error) {
      if (error.code === 'ENOENT') return;
      if (tries === 20) throw error;
      // One that has just been ended holds its files a moment longer.
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250);
    }
  }
  rmSync(away, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
export function startBrowserDatabase() {
  removeBrowserDatabase();
  mkdirSync(BROWSER_TESTS);
  return startMemoryDatabase(undefined, BROWSER_TESTS);
}

/** Not secret: only for a server on this computer. The live ones are typed into Render by hand. */
export const localSettings = {
  ...Object.fromEntries(
    ['SESSION_SECRET', 'CSRF_SECRET', 'EDGE_SECRET', 'FINGERPRINT_SECRET'].map((name) => [
      name,
      `only-for-this-computer-${name.toLowerCase()}`,
    ]),
  ),
  DEMO_ENABLED: 'true',
  DEMO_DAILY_LIMIT: '1000',
};
