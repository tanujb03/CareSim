import type { Db } from 'mongodb';
import { ApiError } from '../../http/errors.ts';
import type { Handlers } from '../../http/router.ts';
import { createActivity } from './activity.ts';

/** The deployment waits for `/ready`, so it answers within 3 seconds, also when the database keeps silent. */
const READY_WITHIN = 2500;

export const platformRoutes = (db: Db) =>
  ({
    'health.live': async () => ({ ok: true }),
    'health.ready': async () => {
      const signal = AbortSignal.timeout(READY_WITHIN);
      await db.command({ ping: 1 }, { signal }).catch((error: unknown) => {
        throw signal.aborted ? new ApiError('DB_UNAVAILABLE') : error;
      });
      return { ok: true };
    },
    'audit.list': ({ session, query }) => createActivity(db).list(session, query),
  }) satisfies Handlers;
