import { readFileSync } from 'node:fs';
import { type ScenarioContent, ScenarioContent as Schema } from '@caresim/contracts';
import { startState } from '@caresim/engine';
import type { Db } from 'mongodb';
import type { AssignmentDoc, AttemptDoc, VersionDoc } from '../data/collections.ts';
import { newId } from '../ids.ts';
import { titlesOf } from '../modules/practice/view.ts';

const FILE = new URL('../../../../content/scenarios/bath.json', import.meta.url);
/** Scenario 1, as it is in the folder "content". */
export const BATH: ScenarioContent = Schema.parse(JSON.parse(readFileSync(FILE, 'utf8')).content);

const put = async <D extends { _id: string }>(db: Db, name: string, doc: D): Promise<D> => {
  await db.collection<{ _id: string }>(name).insertOne({ ...doc });
  return doc;
};

/** Published, unless `more` says something else. S2-05 builds the routes for this. */
export const saveVersion = (db: Db, centreId: string, more: Partial<VersionDoc> = {}): Promise<VersionDoc> =>
  put(db, 'scenarioVersions', {
    ...{ _id: newId(), centreId, scenarioId: newId(), n: 1, status: 'published', content: BATH },
    languages: ['en', 'hi', 'mr'].map((language) => ({ language, approved: language !== 'hi' })),
    ...{
      rev: 0,
      changedBy: newId(),
      changedAt: new Date(),
      authorId: newId(),
      writerIds: [],
      findings: [],
      decisions: [],
    },
    ...more,
  });

/** Open, for everybody in the batch. S3-01 builds the routes for this. */
export const saveAssignment = (
  db: Db,
  { centreId, scenarioId, n }: VersionDoc,
  more: Partial<AssignmentDoc> & { batchId: string },
): Promise<AssignmentDoc> =>
  put(db, 'assignments', {
    ...{ _id: newId(), centreId, scenarioId, version: n, status: 'open', mode: 'guided', languages: ['en', 'mr'] },
    ...{ camera: 'off', supervised: false, hints: true, due: '2026-12-31', inputs: 'both', title: { en: 'A visit' } },
    ...{ rev: 0, changedBy: newId(), changedAt: new Date() },
    ...more,
  });

/** An attempt as the database holds it, just started. */
export const attemptOf = (
  { _id, scenarioId, content }: VersionDoc,
  more: Partial<AttemptDoc> & { centreId: string; traineeId: string },
): AttemptDoc => {
  const time = new Date();
  return {
    ...{ _id: newId(), scenarioId, versionId: _id, title: titlesOf(content), language: 'en', kind: 'free' },
    ...{ mode: 'free', status: 'active', shared: false, n: 0, spokenTurns: 0, state: startState(content) },
    ...{ startedAt: time, lastTurnAt: time, updatedAt: time },
    device: { no: 1, hash: '', chance: '', signInId: newId() },
    ...more,
  };
};
