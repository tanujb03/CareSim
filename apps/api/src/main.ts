import { ROUTE_IDS } from '@caresim/contracts';
import { MongoClient } from 'mongodb';
import { createApp } from './app.ts';
import { migrate } from './data/migrations.ts';
import { system } from './data/repository.ts';
import { createLimiter, memoryCounts, savedCounts } from './http/limits.ts';
import { createLog } from './http/log.ts';
import { type Handlers, missingRoutes } from './http/router.ts';
import { platformRoutes } from './modules/platform/routes.ts';
import { readSettings, type Settings, SettingsError } from './settings.ts';

function settingsOrStop(): Settings {
  try {
    return readSettings(process.env);
  } catch (error) {
    if (!(error instanceof SettingsError)) throw error;
    console.error(error.message);
    process.exit(1);
  }
}

const settings = settingsOrStop();
const log = createLog(settings.LOG_LEVEL);
const isDevelopment = settings.NODE_ENV === 'development';

// A person waits for the answer, so a missing database is reported after 5 seconds and not after 30.
const client = new MongoClient(settings.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
const db = client.db(settings.MONGODB_DB);

const handlers: Handlers = { ...platformRoutes(db) };

const app = createApp({
  handlers,
  log,
  limiter: createLimiter(memoryCounts(), savedCounts(system(db, 'limits')), settings.SESSION_SECRET),
  findSession: async () => undefined, // Signing in is S1-05.
  edgeSecret: settings.EDGE_SECRET,
  showMissing: isDevelopment,
  // Loaded only here, so the API pages cost the live server nothing.
  ...(isDevelopment ? { docs: (await import('./docs.ts')).docs() } : {}),
});

try {
  await migrate(db);
} catch (error) {
  log.broke({}, error);
  console.error('The API cannot start: the database could not be prepared.');
  process.exit(1);
}

const server = app.listen(settings.PORT, (error) => {
  if (error) {
    log.broke({}, error);
    process.exit(1);
  }
  log.server('The API is listening', {
    port: settings.PORT,
    routes: ROUTE_IDS.length,
    missing: missingRoutes(handlers).length,
  });
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => server.close(() => void client.close().finally(() => process.exit(0))));
}
