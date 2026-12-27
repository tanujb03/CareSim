import type { Db, MongoClient } from 'mongodb';
import { memoryCounts } from './http/limits.ts';
import type { Handlers } from './http/router.ts';
import { assignmentsRoutes } from './modules/assignments/routes.ts';
import { createAssignments } from './modules/assignments/service.ts';
import { centresRoutes } from './modules/centres/routes.ts';
import { createCentres } from './modules/centres/service.ts';
import { noMind } from './modules/copilot/mind.ts';
import { copilotRoutes } from './modules/copilot/routes.ts';
import { type CopilotParts, createRuns } from './modules/copilot/runs.ts';
import { frameworkRoutes } from './modules/framework/routes.ts';
import { createFramework } from './modules/framework/service.ts';
import { identityRoutes } from './modules/identity/routes.ts';
import type { Identity } from './modules/identity/service.ts';
import { notifyRoutes } from './modules/notify/routes.ts';
import { createNotify } from './modules/notify/service.ts';
import { platformRoutes } from './modules/platform/routes.ts';
import type { Minds } from './modules/practice/minds.ts';
import { practiceRoutes } from './modules/practice/routes.ts';
import { createPractice } from './modules/practice/service.ts';
import { studioRoutes } from './modules/studio/routes.ts';
import { createStudio } from './modules/studio/service.ts';

type Parts = {
  readonly client: MongoClient;
  readonly db: Db;
  readonly identity: Identity;
  /** The AI jobs of a turn. Missing: the stand-in. */
  readonly minds?: Minds;
  /** Who thinks for the Copilot, and what a day may cost. Missing: nobody, and it says that it is busy. */
  readonly copilot?: Pick<CopilotParts, 'mind' | 'counts' | 'budget'>;
};

/** Every route that is built. The server and the isolation test both use this list, so neither can miss one. */
export const createHandlers = (parts: Parts): Handlers => {
  const practice = createPractice(parts);
  // Whoever tries a draft out hears that it has changed (SDD 5.3).
  const studio = createStudio({ ...parts, endPreviews: practice.endPreviews });
  return {
    ...identityRoutes(parts.identity),
    ...centresRoutes(createCentres(parts)),
    ...frameworkRoutes(createFramework({ ...parts, published: studio.versions.published })),
    ...notifyRoutes(createNotify(parts)),
    ...studioRoutes(studio),
    ...assignmentsRoutes(createAssignments(parts)),
    ...practiceRoutes(practice),
    ...copilotRoutes(createRuns({ ...parts, ...(parts.copilot ?? { mind: noMind, counts: memoryCounts() }) })),
    ...platformRoutes(parts.db),
  };
};
