import type { ScenarioContent, Version } from '@caresim/contracts';
import type { ClientSession, Db, MongoClient } from 'mongodb';
import type { Session } from '../../http/session.ts';
import { createChecks, type RunCheck } from './checks.ts';
import { createScenarios } from './scenarios.ts';
import { createVersions } from './versions.ts';

/**
 * Ends every open visit that tries out this version, whoever started it (SDD 5.3). `practice` owns the visits, so it
 * brings the function. Called inside the step that changes the version.
 */
export type EndPreviews = (caller: Session, versionId: string, session: ClientSession) => Promise<void>;

export type StudioParts = {
  readonly client: MongoClient;
  readonly db: Db;
  readonly check: RunCheck;
  /** What can be seen without walking, for every save. */
  readonly quickly: (content: ScenarioContent) => Version['findings'];
  readonly endPreviews: EndPreviews;
};
export type Studio = ReturnType<typeof createStudio>;

/** Scenarios, their versions, the checker, review and publishing (SDD 4.2). */
export function createStudio({
  check = createChecks(),
  quickly = () => [],
  endPreviews = async () => undefined,
  ...given
}: Pick<StudioParts, 'client' | 'db'> & Partial<StudioParts>) {
  const parts = { ...given, check, quickly, endPreviews };
  return { scenarios: createScenarios(parts), versions: createVersions(parts) };
}
