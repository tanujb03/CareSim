import type { Db } from 'mongodb';
import type { Handlers } from '../../http/router.ts';

export const platformRoutes = (db: Db) =>
  ({
    'health.live': async () => ({ ok: true }),
    'health.ready': async () => {
      await db.command({ ping: 1 });
      return { ok: true };
    },
  }) satisfies Handlers;
