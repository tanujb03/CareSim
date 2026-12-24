import { ROUTE_IDS } from '@caresim/contracts';
import { MongoClient } from 'mongodb';
import { createApp } from './app.ts';
import { createAudit } from './data/audit.ts';
import { migrate } from './data/migrations.ts';
import { system } from './data/repository.ts';
import { createHandlers } from './handlers.ts';
import { createLimiter, memoryCounts, savedCounts } from './http/limits.ts';
import { createLog } from './http/log.ts';
import { missingRoutes } from './http/router.ts';
import { createIdentity } from './modules/identity/service.ts';
import { createJobs } from './modules/platform/jobs.ts';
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

const { SESSION_SECRET: session, CSRF_SECRET: csrf, FINGERPRINT_SECRET: fingerprint } = settings;
const counts = { short: memoryCounts(), long: savedCounts(system(db, 'limits')) };
const identity = createIdentity({ client, db, keys: { session, csrf, fingerprint }, counts });
const handlers = createHandlers({ client, db, identity });

// Each chapter that has background work adds its kind here.
const jobs = createJobs({ client, db, kinds: {}, log });

const app = createApp({
  handlers,
  log,
  limiter: createLimiter(counts.short, counts.long, session),
  audit: createAudit(db),
  findSession: identity.findSession,
  ownDevice: identity.ownDevice,
  confirmations: identity.confirmations,
  mustConsent: identity.consents.mustHave,
  edgeSecret: settings.EDGE_SECRET,
  webOrigin: settings.WEB_ORIGIN,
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
  jobs.start(); // The server may have slept: what is overdue runs now.
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () =>
    server.close(async () => {
      await jobs.stop();
      await client.close();
      process.exit(0);
    }),
  );
}
