import type { BatchInsight } from '@caresim/contracts';
import { afterAll, beforeEach, expect, test } from 'vitest';
import type { z } from 'zod';
import type { AttemptDoc } from '../../data/collections.ts';
import { system } from '../../data/repository.ts';
import type { Session } from '../../http/session.ts';
import { newId } from '../../ids.ts';
import { saveAssignment } from '../../test/practice.ts';
import { type Centre, HELLO, ORDER, reviewTools } from '../../test/review.ts';

const { db, raw, centre, close } = await reviewTools();
beforeEach(() => system(db, 'jobs').deleteMany({}));
afterAll(close);

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);
const ASKED = { text: 'May I sit here?', hears: { asked_permission: 'May I sit here' } };
const numbers = async (one: Centre, by: Session = one.trainer): Promise<z.infer<typeof BatchInsight>> =>
  (await one.ask('GET', `/insight/batches/${one.batchId}`, by)).body;
const missedOf = async (one: Centre, goal = one.GOAL) =>
  (await numbers(one)).missed.find(({ criterionId }) => criterionId === goal);

test('how many have not started, are in it, are done, late and reviewed, for each visit that was set', async () => {
  const one = await centre({ trainees: 5 });
  const [first, second, third, fourth] = one.members.map(({ userId }) => ({ traineeId: userId }));
  await one.played([HELLO], { ...first, status: 'active' });
  await one.played([HELLO], second);
  await one.played([HELLO], { ...third, lastTurnAt: new Date('2099-01-01T10:00:00Z') });
  await one.complete(await one.ready([HELLO], fourth));
  // One visit for a single person, and one that nobody can see yet.
  await saveAssignment(db, one.version, { batchId: one.batchId, recipients: [one.trainee.userId] });
  await saveAssignment(db, one.version, { batchId: one.batchId, status: 'draft' });
  expect(await numbers(one)).toMatchObject({
    ...{ batch: { id: one.batchId, name: 'Batch 3' }, people: 5 },
    completion: { notStarted: 2, open: 1, done: 1, late: 1, reviewed: 1 },
  });
});

test('what an AI said and what a trainer confirmed are counted apart, and only the last visit of each person', async () => {
  const one = await centre({ trainees: 3 });
  const [first, second, third] = one.members.map(({ userId }) => ({ traineeId: userId }));
  // The first person missed it, and showed it later.
  await one.ready([ORDER], { ...first, lastTurnAt: minutesAgo(9) });
  await one.ready([ASKED], { ...first, lastTurnAt: minutesAgo(1) });
  const wrong = await one.ready([ASKED], second);
  await one.ready([ORDER], third);
  expect(await missedOf(one)).toEqual({ criterionId: one.GOAL, text: 'Goal 1', aiOnly: 1, reviewed: 0 });
  // A result that a trainer changes counts once their review is complete.
  await one.override(wrong, { result: 'not_shown' });
  expect(await missedOf(one)).toMatchObject({ aiOnly: 1, reviewed: 0 });
  await one.complete(wrong);
  expect(await missedOf(one)).toMatchObject({ aiOnly: 1, reviewed: 1 });
});

test('a share only of five people or more, and only of what was reviewed', async () => {
  const one = await centre({ trainees: 5 });
  const visits: string[] = [];
  for (const [i, { userId }] of one.members.entries())
    visits.push(await one.ready([i < 2 ? ORDER : ASKED], { traineeId: userId }));
  for (const id of visits.slice(0, 4)) await one.complete(id);
  expect(await missedOf(one)).not.toHaveProperty('share');
  await one.complete(visits[4] ?? '');
  expect(await missedOf(one)).toMatchObject({ aiOnly: 0, reviewed: 2, share: 0.4 });
});

test('INV-12 a visit that has to be scored first tells nothing here, and free practice and those who left do not count', async () => {
  const one = await centre({ trainees: 2 });
  const [first, second] = one.members.map(({ userId }) => ({ traineeId: userId }));
  const id = await one.ready([ORDER], { ...first, scoresFirst: 'waiting' });
  await one.ready([ORDER], { ...second, kind: 'free', shared: true });
  await one.ready([ORDER], { traineeId: newId() });
  expect((await numbers(one)).missed).toEqual([]);
  await raw<AttemptDoc>('attempts').updateOne({ _id: id }, { $set: { scoresFirst: 'given' } });
  expect(await missedOf(one)).toMatchObject({ aiOnly: 1 });
});

test('INV-09 the trainer of the batch and a manager read them, and no other trainer', async () => {
  const one = await centre();
  expect(await numbers(one, one.manager)).toEqual(await numbers(one));
  expect(await numbers(one, one.stranger)).toMatchObject({ code: 'NOT_FOUND' });
  // Somebody who trains one batch and is a member of another.
  const both = { ...one.stranger, roles: ['trainer', 'trainee'] as const };
  await raw<{ _id: string; memberIds: string[] }>('batches').updateOne(
    { _id: one.batchId },
    { $push: { memberIds: both.userId } },
  );
  expect(await numbers(one, both)).toMatchObject({ code: 'NOT_FOUND' });
});
