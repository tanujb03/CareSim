import type { ScenarioContent } from '@caresim/contracts';
import type { Db } from 'mongodb';
import type { ScenarioDoc, VersionDoc } from '../data/collections.ts';

import { BATH, saveVersion } from './practice.ts';

/** Scenario 1 without its goals, which the database of a test does not have. For saving, not for sending to review. */
export const WITHOUT_GOALS: ScenarioContent = { ...BATH, criteria: [], rubric: [] };

/** A scenario with one version, written by one person, as the database holds it. */
export async function saveScenario(
  db: Db,
  { centreId, authorId, ...more }: Partial<VersionDoc> & { centreId: string; authorId: string },
): Promise<VersionDoc> {
  const version = await saveVersion(db, centreId, { authorId, writerIds: [authorId], ...more });
  const { scenarioId, n, status, content, changedAt } = version;
  await db.collection<ScenarioDoc>('scenarios').insertOne({
    ...{
      _id: scenarioId,
      centreId,
      authorId,
      status,
      lastNumber: n,
      wasCritical: content.meta.safetyCritical,
      title: { en: 'Mr. Joshi doesn’t want a bath' },
    },
    ...{ safetyCritical: content.meta.safetyCritical, criterionIds: content.criteria.map(({ id }) => id) },
    versions: [{ n, status, updated: changedAt }],
    ...(more.guestVisit === undefined ? {} : { guestVisit: more.guestVisit }),
  });
  return version;
}
