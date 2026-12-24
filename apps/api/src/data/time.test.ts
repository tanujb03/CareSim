import { readdirSync, readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, expect, test } from 'vitest';
import { now, setNow } from '../clock.ts';
import type { Session } from '../http/session.ts';
import { newId } from '../ids.ts';
import { testDatabase } from '../test/server.ts';
import type { AttemptDoc } from './collections.ts';
import { scoped, system } from './repository.ts';
import { createScopes } from './scope.ts';
import { attemptsThatAre } from './time.ts';

const { db, close } = await testDatabase();
const START = new Date('2026-12-24T10:00:00Z');
const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
const after = (ms: number) => setNow(new Date(START.getTime() + ms));
const trainee: Session = { userId: newId(), centreId: newId(), roles: ['trainee'] };
const mine = createScopes(db).self(trainee);
const attempts = scoped(db, 'attempts');
const make = async (more: Partial<AttemptDoc> = {}) => {
  const _id = newId();
  await attempts.create(mine, { _id, traineeId: trainee.userId, status: 'active', lastTurnAt: START, ...more });
  return _id;
};
beforeAll(() => after(0));
afterEach(() => after(0));
afterAll(async () => {
  setNow();
  await close();
});

test('INV-21: an idle attempt is paused, then abandoned, without any job', async () => {
  const id = await make();
  const seen = async () => (await attempts.get(mine, id)).status;
  const times: [number, string][] = [
    [30 * MINUTE - 1, 'active'],
    [30 * MINUTE, 'paused'],
    [7 * DAY - 1, 'paused'],
    [7 * DAY, 'abandoned'],
  ];
  for (const [time, status] of times) {
    after(time);
    expect(await seen(), `after ${time} ms`).toBe(status);
    expect((await attempts.page(mine, { _id: id }, { limit: 1 })).items[0]?.status).toBe(status);
    expect((await attempts.find(mine, { _id: id }))?.status).toBe(status);
  }
  // Nothing ran and nothing was written: the time alone did it.
  expect(await system(db, 'jobs').countDocuments()).toBe(0);
  expect((await db.collection<{ _id: string; status: string }>('attempts').findOne({ _id: id }))?.status).toBe(
    'active',
  );
});

test('INV-21: finished attempts stay what they are', async () => {
  const statuses = ['completed', 'debriefed', 'reviewed', 'stopped', 'abandoned'] as const;
  const ids = await Promise.all(statuses.map((status) => make({ status })));
  after(30 * DAY);
  expect(await Promise.all(ids.map(async (id) => (await attempts.get(mine, id)).status))).toEqual(statuses);
});

test('resuming starts the 30 minutes again, but not the 7 days', async () => {
  const id = await make({ resumedAt: new Date(START.getTime() + 2 * DAY) });
  const seen = async () => (await attempts.get(mine, id)).status;
  after(2 * DAY + 29 * MINUTE);
  expect(await seen()).toBe('active');
  after(2 * DAY + 30 * MINUTE);
  expect(await seen()).toBe('paused');
  after(7 * DAY);
  expect(await seen()).toBe('abandoned');
});

test('INV-21: searching by status finds what attempts are now, for every status and time', async () => {
  const all = ['active', 'paused', 'completed', 'debriefed', 'reviewed', 'abandoned', 'stopped'] as const;
  for (const status of all) {
    await make({ status });
    await make({ status, resumedAt: new Date(START.getTime() + 3 * DAY) });
  }
  for (const time of [0, 30 * MINUTE, 3 * DAY + MINUTE, 3 * DAY + 30 * MINUTE, 7 * DAY]) {
    after(time);
    const every = (await attempts.page(mine, {}, { limit: 100 })).items;
    for (const status of all) {
      const found = (await attempts.page(mine, attemptsThatAre(status), { limit: 100 })).items.map((a) => a._id);
      const expected = every.filter((a) => a.status === status).map((a) => a._id);
      expect(found, `${status} after ${time} ms`).toEqual(expected);
    }
  }
});

test('INV-21: a search for the saved status is refused, wherever it is', async () => {
  const saved = [{ status: 'active' }, { $or: [{ status: 'paused' }, { kind: 'free' }] }] as const;
  for (const ask of saved)
    await expect(attempts.page(mine, ask as object, { limit: 1 })).rejects.toThrow('attemptsThatAre()');
  const joined = { $and: [attemptsThatAre('active'), { kind: 'free' as const }] };
  expect((await attempts.page(mine, joined, { limit: 1 })).items).toEqual([]);
});

test('one clock: nothing else in the API asks the computer for the time', () => {
  const files = readdirSync(new URL('..', import.meta.url), { recursive: true, encoding: 'utf8' });
  const asks = files
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts') && !file.endsWith('clock.ts'))
    .filter((file) => !file.startsWith('test'))
    .filter((file) =>
      /Date\.now\s*\(|new Date\s*\(\s*\)|\$\$NOW|\$currentDate/.test(
        readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'),
      ),
    );
  expect(asks).toEqual([]);
  expect(now()).toEqual(START);
});
