// pnpm dev: a local database, the API and the web app, together. Ctrl+C stops all three.
// CARESIM_DB=memory uses the in-memory database even when Docker is there.
import { spawn, spawnSync } from 'node:child_process';
import { watch } from 'node:fs';
import { createServer } from 'node:net';
import { MongoClient } from 'mongodb';
import { ROOT } from './files.mjs';

const WEB = 3000;
const API = 4000;
const DB = 27027; // Also in compose.yaml.
const DB_VERSION = '8.0.38'; // Also in compose.yaml.
const address = (port) => `http://localhost:${port}`;
const mongoUri = `mongodb://localhost:${DB}/?replicaSet=rs0`;
const env = { ...process.env, TURBO_TELEMETRY_DISABLED: '1', NEXT_TELEMETRY_DISABLED: '1' };

const children = [];
let stopDatabase = async () => {};
let stopping = false;

function start(name, folder, args, extra) {
  const child = spawn(process.execPath, args, {
    cwd: ROOT + folder,
    env: { ...env, ...extra },
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
  });
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding('utf8').on('data', (text) => {
      for (const line of text.split('\n')) if (line.trim()) console.log(`[${name}] ${line.trimEnd()}`);
    });
  }
  child.on('exit', () => {
    if (!stopping) stop(1, `The ${name} stopped by itself. Its last lines are above.`);
  });
  children.push(child);
}

/** Ends a program and everything it started. */
function end(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  else process.kill(-child.pid, 'SIGTERM');
}

async function stop(code, why) {
  if (stopping) return;
  stopping = true;
  console.log(why ? `\n${why}` : '\nStopping.');
  for (const child of children) end(child);
  await stopDatabase();
  console.log('Everything is stopped.');
  process.exit(code);
}

const portIsFree = (port) =>
  new Promise((resolve) => {
    const server = createServer();
    server.once('error', () => resolve(false));
    server.listen(port, () => server.close(() => resolve(true)));
  });

const hasDocker =
  process.env.CARESIM_DB !== 'memory' &&
  spawnSync('docker', ['info'], { cwd: ROOT, stdio: 'ignore', timeout: 20_000 }).status === 0;

/** Our own database, left behind when this program was killed instead of stopped. It can be used again. */
function ourDatabaseIsRunning() {
  if (!hasDocker) return false;
  const { stdout } = spawnSync('docker', ['compose', 'ps', '--quiet', 'database'], { cwd: ROOT, encoding: 'utf8' });
  return Boolean(stdout?.trim());
}

async function startDatabase() {
  if (hasDocker) {
    // Not "stop": "down" leaves no container behind. The data stays in its volume.
    stopDatabase = async () => void spawnSync('docker', ['compose', 'down'], { cwd: ROOT, stdio: 'ignore' });
    console.log('Starting MongoDB in Docker. The first time, it is downloaded.');
    const up = spawn('docker', ['compose', 'up', '--detach', '--wait', '--quiet-pull'], {
      cwd: ROOT,
      stdio: 'inherit',
    });
    const code = await new Promise((resolve) => up.once('error', () => resolve(1)).once('exit', resolve));
    if (code !== 0 && !stopping) throw new Error('MongoDB did not start in Docker. The reason is above.');
  } else {
    console.log('Docker is missing or not running, so MongoDB runs in memory. Its data is gone when you stop.');
    console.log('The first time, MongoDB is downloaded, which can take some minutes.');
    const { MongoMemoryReplSet } = await import('mongodb-memory-server');
    const memory = await MongoMemoryReplSet.create({
      binary: { version: DB_VERSION },
      replSet: { name: 'rs0', count: 1, ip: '127.0.0.1' },
      instanceOpts: [{ port: DB }],
    });
    stopDatabase = async () => void (await memory.stop());
  }
}

/** Ready means that a transaction works, not only that the port is open. */
async function databaseIsReady() {
  const client = new MongoClient(mongoUri, { serverSelectionTimeoutMS: 15_000 });
  try {
    await client.withSession((s) =>
      s.withTransaction(() => client.db('caresim').collection('devCheck').findOne({}, { session: s })),
    );
  } finally {
    await client.close();
  }
}

async function waitFor(name, url) {
  const giveUp = Date.now() + 60_000;
  while (!stopping) {
    try {
      if ((await fetch(url, { signal: AbortSignal.timeout(30_000) })).ok) return;
    } catch {}
    if (Date.now() > giveUp) throw new Error(`The ${name} did not answer at ${url} within a minute.`);
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

function buildPackages(stdio) {
  const child = spawn('pnpm exec turbo run build --filter="./packages/*" --output-logs=errors-only', {
    cwd: ROOT,
    env,
    shell: true,
    stdio,
  });
  return new Promise((resolve) => child.once('exit', resolve));
}

/** The apps use the packages' built files, so a saved change in a package is built again. */
function rebuildOnChange() {
  let timer;
  let last = Promise.resolve();
  watch(`${ROOT}packages`, { recursive: true }, (_event, file) => {
    if (!/^[^\\/]+[\\/]src[\\/]/.test(file ?? '')) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      last = last.then(async () => {
        if (stopping) return;
        const code = await buildPackages(['ignore', 'ignore', 'inherit']);
        console.log(code === 0 ? '[packages] built again' : '[packages] do not build. Run "pnpm types" to see why.');
      });
    }, 150);
  });
}

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(signal, () => stop(0));

try {
  for (const [name, port] of [
    ['web app', WEB],
    ['API', API],
    ['database', DB],
  ]) {
    if (port === DB && ourDatabaseIsRunning()) continue;
    if (!(await portIsFree(port)))
      throw new Error(`Port ${port}, for the ${name}, is in use. Is "pnpm dev" already open?`);
  }
  const [built] = await Promise.all([buildPackages('inherit'), startDatabase()]);
  if (built !== 0) throw new Error('The packages do not build. The reason is above.');
  if (!stopping) {
    await databaseIsReady();
    rebuildOnChange();
    start('api', 'apps/api', ['--watch', '--watch-preserve-output', 'src/main.ts'], {
      NODE_ENV: 'development',
      PORT: String(API),
      MONGODB_URI: mongoUri,
      MONGODB_DB: 'caresim',
      WEB_ORIGIN: address(WEB),
    });
    start('web', 'apps/web', ['node_modules/next/dist/bin/next', 'dev', '--port', String(WEB)], {
      API_ORIGIN: address(API),
    });
    await Promise.all([waitFor('API', `${address(API)}/health`), waitFor('web app', address(WEB))]);
  }
  if (!stopping) {
    console.log(
      `\nReady.\n  Web       ${address(WEB)}\n  API       ${address(API)}\n  API pages ${address(API)}/api/docs\n  Database  ${mongoUri}\nCtrl+C stops all three.\n`,
    );
  }
} catch (error) {
  await stop(1, error.message);
}
