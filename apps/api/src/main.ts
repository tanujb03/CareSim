import { type AiSettings, readAiSettings, think } from '@caresim/ai';
import { ROUTE_IDS } from '@caresim/contracts';
import { startAi } from './ai.ts';
import { createApp } from './app.ts';
import { createAudit } from './data/audit.ts';
import { connectTo, PATIENCE, PATIENCE_AT_START } from './data/connect.ts';
import { addGuestCentre } from './data/guest-centre.ts';
import { migrate } from './data/migrations.ts';
import { system } from './data/repository.ts';
import { createHandlers } from './handlers.ts';
import { createLimiter, memoryCounts, savedCounts } from './http/limits.ts';
import { createLog } from './http/log.ts';
import { missingRoutes } from './http/router.ts';
import { BUDGET } from './modules/copilot/runs.ts';
import { debriefWork } from './modules/debrief/work.ts';
import { createIdentity } from './modules/identity/service.ts';
import { createDemo } from './modules/platform/demo.ts';
import { endGuestsAgain, guestEndWork } from './modules/platform/guest-end.ts';
import { createJobs } from './modules/platform/jobs.ts';
import { aiMinds } from './modules/practice/ai-minds.ts';
import { readSettings, type Settings, SettingsError } from './settings.ts';

function settingsOrStop(): Settings & { ai: AiSettings } {
  try {
    const { settings: ai, wrong } = readAiSettings(process.env);
    if (wrong.length > 0) throw new SettingsError(wrong);
    return { ...readSettings(process.env), ai };
  } catch (error) {
    if (!(error instanceof SettingsError)) throw error;
    console.error(error.message);
    process.exit(1);
  }
}

const settings = settingsOrStop();
const log = createLog(settings.LOG_LEVEL);
const isDevelopment = settings.NODE_ENV === 'development';

const client = connectTo(settings.MONGODB_URI);
const db = client.db(settings.MONGODB_DB);

const { SESSION_SECRET: session, CSRF_SECRET: csrf, FINGERPRINT_SECRET: fingerprint } = settings;
const counts = { short: memoryCounts(), long: savedCounts(system(db, 'limits')) };
const demo = settings.DEMO_ENABLED ? createDemo(db, settings.DEMO_DAILY_LIMIT) : undefined;
const identity = createIdentity({ client, db, keys: { session, csrf, fingerprint }, counts, demo });
// Without an AI in the settings, a visit in development is answered by the stand-in. The live server never pretends: there
// nobody can listen then, and the page says so (SDD 19).
const hasAi = settings.ai.chains.listener.length > 0;
if (!hasAi) log.server(isDevelopment ? 'No AI in the settings: a stand-in answers' : 'No AI in the settings');
const ai = startAi({ settings: settings.ai, counts: counts.long, log });
const minds = aiMinds(ai, (fault) => log.server(`A reply of the AI was not used: ${fault}`));
const handlers = createHandlers({
  client,
  db,
  identity,
  ...(hasAi || !isDevelopment ? { minds } : {}),
  copilot: {
    mind: (thinking, signal, budget) => think(ai, thinking, { signal, budget }),
    counts: counts.long,
    budget: { ...BUDGET, calls: settings.AI_LIMIT_COPILOT },
  },
  wake: () => jobs.wake(),
});

// Each chapter that has background work adds its kind here.
const jobs = createJobs({ client, db, kinds: { ...debriefWork({ db, ai }), ...guestEndWork(db) }, log });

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
  const preparing = connectTo(settings.MONGODB_URI, PATIENCE, { socketTimeoutMS: PATIENCE_AT_START });
  await migrate(preparing.db(settings.MONGODB_DB));
  if (demo) await addGuestCentre(preparing.db(settings.MONGODB_DB));
  await endGuestsAgain(preparing.db(settings.MONGODB_DB));
  await preparing.close();
  await client.connect(); // Now, because the first call would otherwise wait for this too, `/ready` included.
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
