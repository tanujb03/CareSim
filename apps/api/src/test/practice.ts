import { readFileSync } from 'node:fs';
import { type ScenarioContent, ScenarioContent as Schema } from '@caresim/contracts';
import { ENGINE_VERSION, startState } from '@caresim/engine';
import type { Db } from 'mongodb';
import type { AssignmentDoc, AttemptDoc, DeviceDoc, TurnDoc, VersionDoc } from '../data/collections.ts';
import type { Device } from '../http/device.ts';
import { newId } from '../ids.ts';
import { hashOfKey } from '../modules/practice/attempts.ts';
import { titlesOf } from '../modules/practice/view.ts';

const read = (name: string): ScenarioContent => {
  const file = new URL(`../../../../content/scenarios/${name}.json`, import.meta.url);
  return Schema.parse(JSON.parse(readFileSync(file, 'utf8')).content);
};
/** The scenarios, as they are in the folder "content". */
export const BATH = read('bath');
export const TABLET = read('tablet');
export const FLOOR = read('floor');

/**
 * Stands in place of every line that waits for a secret to come out, and in a written answer, so that a test can look
 * for it anywhere. That answer has no line to say: otherwise it would be said.
 */
export const WAITING = 'Waits until it comes out';
export const withWaiting = (content: ScenarioContent): ScenarioContent => ({
  ...content,
  answers: [{ id: 'waiting' }],
  text: Object.fromEntries(
    Object.entries(content.text).map(([language, words]) => [
      language,
      {
        ...words,
        facts: Object.fromEntries(content.facts.map(({ id }) => [id, { ...words.facts?.[id], said: WAITING }])),
        answers: { waiting: { about: WAITING, words: [WAITING], meaning: [WAITING] } },
      },
    ]),
  ),
});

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
    ...{ camera: 'off', supervised: false, hints: true, due: '2098-12-31', inputs: 'both', title: { en: 'A visit' } },
    ...{ rev: 0, changedBy: newId(), changedAt: new Date() },
    ...more,
  });

/** The active device of every attempt made below, and what its browser sends. */
export const DEVICE = { key: 'a'.repeat(64), no: 1 };
export const FROM_DEVICE = { 'x-device-key': DEVICE.key, 'x-device-no': String(DEVICE.no) };

/** What the database holds of a device with this key. */
export const deviceDoc = ({ key, no }: Device): DeviceDoc => ({
  ...{ no, hash: hashOfKey(key), chance: '', signInId: newId(), since: new Date(), turn: 0 },
});

/** An attempt as the database holds it, just started. */
export const attemptOf = (
  { _id, scenarioId, content }: VersionDoc,
  more: Partial<AttemptDoc> & { centreId: string; traineeId: string },
): AttemptDoc => {
  const time = new Date();
  return {
    ...{ _id: newId(), scenarioId, versionId: _id, title: titlesOf(content), language: 'en', kind: 'free' },
    ...{
      mode: 'free',
      status: 'active',
      shared: false,
      n: 0,
      spokenTurns: 0,
      garland: [],
      camera: 'off',
      state: startState(content),
    },
    ...{ startedAt: time, lastTurnAt: time, updatedAt: time },
    device: deviceDoc(DEVICE),
    ...more,
  };
};

/** The first turn of an attempt, with words, as the database holds it. */
export const turnOf = ({ _id, centreId, state }: AttemptDoc, more: Partial<TurnDoc> = {}): TurnDoc => ({
  ...{ _id: newId(), attemptId: _id, centreId, turnId: newId(), n: 1, at: new Date(), engine: ENGINE_VERSION },
  ...{
    text: 'Namaste',
    input: 'text',
    events: [],
    ran: [],
    state: { ...state, turn: 1 },
    flower: 'half',
    cue: 'wary',
    closes: false,
  },
  reply: { text: 'Hmm.', language: 'en', prepared: false },
  ...more,
});
