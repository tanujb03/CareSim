import type { Db } from 'mongodb';
import type { Handlers } from '../../http/router.ts';
import { createActivity } from './activity.ts';

export const platformRoutes = (db: Db) =>
  ({
    'health.live': async () => ({ ok: true }),
    'health.ready': async () => {
      await db.command({ ping: 1 });
      return { ok: true };
    },
    'audit.list': ({ session, query }) => createActivity(db).list(session, query),
  }) satisfies Handlers;
