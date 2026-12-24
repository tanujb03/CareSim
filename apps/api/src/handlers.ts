import type { Db, MongoClient } from 'mongodb';
import type { Handlers } from './http/router.ts';
import { centresRoutes } from './modules/centres/routes.ts';
import { createCentres } from './modules/centres/service.ts';
import { frameworkRoutes } from './modules/framework/routes.ts';
import { createFramework } from './modules/framework/service.ts';
import { identityRoutes } from './modules/identity/routes.ts';
import type { Identity } from './modules/identity/service.ts';
import { platformRoutes } from './modules/platform/routes.ts';

type Parts = { readonly client: MongoClient; readonly db: Db; readonly identity: Identity };

/** Every route that is built. The server and the isolation test both use this list, so neither can miss one. */
export const createHandlers = (parts: Parts): Handlers => ({
  ...identityRoutes(parts.identity),
  ...centresRoutes(createCentres(parts)),
  ...frameworkRoutes(createFramework(parts)),
  ...platformRoutes(parts.db),
});
