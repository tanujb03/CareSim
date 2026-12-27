import type { ClientSession, Db, MongoClient } from 'mongodb';
import type { Session } from '../../http/session.ts';
import { createChecks, type RunCheck } from './checks.ts';
import { createScenarios } from './scenarios.ts';
import { createVersions } from './versions.ts';

/**
 * Ends every open visit that tries out this version, whoever started it (SDD 5.3). `practice` owns the visits, so it
 * brings the function. Called inside the step that saves a draft or throws it away.
 */
export type EndPreviews = (caller: Session, versionId: string, session: ClientSession) => Promise<unknown>;

export type StudioParts = {
  readonly client: MongoClient;
  readonly db: Db;
  readonly check: RunCheck;
  readonly endPreviews: EndPreviews;
};
export type Studio = ReturnType<typeof createStudio>;

/** Scenarios, their versions, the checker, review and publishing (SDD 4.2). */
export function createStudio({
  check = createChecks(),
  endPreviews = async () => undefined,
  ...given
}: Pick<StudioParts, 'client' | 'db'> & Partial<StudioParts>) {
  const parts = { ...given, check, endPreviews };
  return { scenarios: createScenarios(parts), versions: createVersions(parts) };
}
