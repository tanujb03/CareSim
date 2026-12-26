import type { Db, MongoClient } from 'mongodb';
import type { Handlers } from './http/router.ts';
import { assignmentsRoutes } from './modules/assignments/routes.ts';
import { createAssignments } from './modules/assignments/service.ts';
import { centresRoutes } from './modules/centres/routes.ts';
import { createCentres } from './modules/centres/service.ts';
import { frameworkRoutes } from './modules/framework/routes.ts';
import { createFramework } from './modules/framework/service.ts';
import { identityRoutes } from './modules/identity/routes.ts';
import type { Identity } from './modules/identity/service.ts';
import { notifyRoutes } from './modules/notify/routes.ts';
import { createNotify } from './modules/notify/service.ts';
import { platformRoutes } from './modules/platform/routes.ts';
import { practiceRoutes } from './modules/practice/routes.ts';
import { createPractice } from './modules/practice/service.ts';
import { studioRoutes } from './modules/studio/routes.ts';
import { createStudio } from './modules/studio/service.ts';

type Parts = { readonly client: MongoClient; readonly db: Db; readonly identity: Identity };

/** Every route that is built. The server and the isolation test both use this list, so neither can miss one. */
export const createHandlers = (parts: Parts): Handlers => {
  // `practice` will bring `endPreviews` (S3-02).
  const studio = createStudio(parts);
  return {
    ...identityRoutes(parts.identity),
    ...centresRoutes(createCentres(parts)),
    ...frameworkRoutes(createFramework({ ...parts, published: studio.versions.published })),
    ...notifyRoutes(createNotify(parts)),
    ...studioRoutes(studio),
    ...assignmentsRoutes(createAssignments(parts)),
    ...practiceRoutes(createPractice(parts)),
    ...platformRoutes(parts.db),
  };
};
