import type { Db } from 'mongodb';
import type { Handlers } from './http/router.ts';
import { platformRoutes } from './modules/platform/routes.ts';

/** Every route that is built. The server and the isolation test both use this list, so neither can miss one. */
export const createHandlers = (db: Db): Handlers => ({ ...platformRoutes(db) });
