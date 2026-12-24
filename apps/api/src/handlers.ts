import type { Db } from 'mongodb';
import type { Handlers } from './http/router.ts';
import { identityRoutes } from './modules/identity/routes.ts';
import type { Identity } from './modules/identity/service.ts';
import { platformRoutes } from './modules/platform/routes.ts';

type Parts = { readonly db: Db; readonly identity: Identity };

/** Every route that is built. The server and the isolation test both use this list, so neither can miss one. */
export const createHandlers = ({ db, identity }: Parts): Handlers => ({
  ...identityRoutes(identity),
  ...platformRoutes(db),
});
