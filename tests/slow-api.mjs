// The built API, as its main.js starts it, but the stand-in for the AI thinks for STAND_IN_DELAY milliseconds. So a test
// can do something in the middle of a turn. Only for tests: the real server has no such setting.
import { startAi } from '../apps/api/dist/ai.js';
import { createApp } from '../apps/api/dist/app.js';
import { createAudit } from '../apps/api/dist/data/audit.js';
import { connectTo } from '../apps/api/dist/data/connect.js';
import { system } from '../apps/api/dist/data/repository.js';
import { createHandlers } from '../apps/api/dist/handlers.js';
import { createLimiter, memoryCounts, savedCounts } from '../apps/api/dist/http/limits.js';
import { createLog } from '../apps/api/dist/http/log.js';
import { debriefWork } from '../apps/api/dist/modules/debrief/work.js';
import { createIdentity } from '../apps/api/dist/modules/identity/service.js';
import { createJobs } from '../apps/api/dist/modules/platform/jobs.js';
import { NoCallLeft, standIn } from '../apps/api/dist/modules/practice/minds.js';
import { readSettings } from '../apps/api/dist/settings.js';
import { readAiSettings } from '../packages/ai/dist/index.js';

const settings = readSettings(process.env);
const client = await connectTo(settings.MONGODB_URI).connect();
const db = client.db(settings.MONGODB_DB);
const { SESSION_SECRET: session, CSRF_SECRET: csrf, FINGERPRINT_SECRET: fingerprint } = settings;
const counts = { short: memoryCounts(), long: savedCounts(system(db, 'limits')) };
const identity = createIdentity({ client, db, keys: { session, csrf, fingerprint }, counts });
const log = createLog(settings.LOG_LEVEL);
// No service in these settings, so the feedback stays the one of the rules.
const ai = startAi({ settings: readAiSettings({}).settings, counts: counts.long, log });
const jobs = createJobs({ client, db, kinds: debriefWork({ db, ai }), log });
const minds = slower(standIn({ delay: Number(process.env.STAND_IN_DELAY) }));

/**
 * "think 12" in what is said: he takes 12 seconds longer to understand it. "nobody there": every service fails.
 * "none left": no call is left on this day, and the next day begins 15 seconds later.
 */
function slower(quick) {
  let nextDay;
  return {
    ...quick,
    async listen(heard, signal) {
      const [, seconds] = /think (\d+)/.exec(heard.text) ?? [];
      if (seconds) await new Promise((later) => setTimeout(later, Number(seconds) * 1000));
      if (heard.text.includes('nobody there')) throw new Error('Nobody could listen');
      if (heard.text.includes('none left')) {
        nextDay ??= Date.now() + 15_000;
        if (Date.now() < nextDay) throw new NoCallLeft();
      }
      return quick.listen(heard, signal);
    },
  };
}

createApp({
  handlers: createHandlers({ client, db, identity, minds, wake: () => jobs.wake() }),
  log,
  limiter: createLimiter(counts.short, counts.long, session),
  audit: createAudit(db),
  findSession: identity.findSession,
  ownDevice: identity.ownDevice,
  confirmations: identity.confirmations,
  mustConsent: identity.consents.mustHave,
  edgeSecret: settings.EDGE_SECRET,
  webOrigin: settings.WEB_ORIGIN,
  showMissing: false,
}).listen(settings.PORT, () => jobs.start());
