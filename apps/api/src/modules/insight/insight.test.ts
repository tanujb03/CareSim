import { type BatchInsight, dayInIndia } from '@caresim/contracts';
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
  const missed = { criterionId: one.GOAL, text: 'Goal 1', aiOnly: 1, reviewed: 0 };
  expect(await missedOf(one)).toMatchObject(missed);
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
  // Neither for the trainer who has to score it nor for a manager, and not one ID of it.
  for (const by of [one.trainer, one.manager]) expect(JSON.stringify(await numbers(one, by))).not.toContain(id);
  await raw<AttemptDoc>('attempts').updateOne({ _id: id }, { $set: { scoresFirst: 'given' } });
  expect(await missedOf(one)).toMatchObject({ aiOnly: 1 });
});

test('each number is the length of a list that a trainer can open', async () => {
  const one = await centre({ trainees: 3 });
  const [first, second, third] = one.members;
  const missedIt = await one.ready([ORDER], { traineeId: first?.userId ?? '', lastTurnAt: minutesAgo(3) });
  const reviewed = await one.ready([ORDER], { traineeId: second?.userId ?? '' });
  await one.complete(reviewed);
  // Free practice is theirs: neither how often nor when.
  await one.ready([HELLO], { traineeId: third?.userId ?? '', kind: 'free' });
  // Somebody who left still has a visit that waits.
  await one.ready([HELLO], { traineeId: newId() });

  const { visits, trainees } = await numbers(one);
  const list = async (query: string) => (await one.queue(`?batchId=${one.batchId}&${query}`)).length;
  expect(visits).toEqual({ waiting: 2, reviewed: 1 });
  expect([await list('show=waiting'), await list('show=reviewed')]).toEqual([2, 1]);
  const nameOf = (i: number) => ({ id: one.members[i]?.membershipId, name: `Asha ${i}` });
  const today = dayInIndia(new Date());
  expect(trainees).toEqual([
    { trainee: nameOf(0), finished: 1, lastFinished: dayInIndia(minutesAgo(3)) },
    { trainee: nameOf(1), finished: 1, lastFinished: today },
    { trainee: nameOf(2), finished: 0 },
  ]);
  for (const { trainee, finished } of trainees) expect(await list(`show=all&traineeId=${trainee.id}`)).toBe(finished);
  expect((await missedOf(one))?.visits).toEqual([
    { attemptId: missedIt, trainee: nameOf(0), reviewed: false },
    { attemptId: reviewed, trainee: nameOf(1), reviewed: true },
  ]);
});

test('a visit of the trainer’s own, from before they trained the batch, waits for others and not for them', async () => {
  const one = await centre();
  await one.ready([HELLO], { traineeId: one.trainer.userId });
  expect((await numbers(one)).visits.waiting).toBe((await one.queue(`?batchId=${one.batchId}&show=waiting`)).length);
  expect((await numbers(one, one.manager)).visits.waiting).toBe(1);
});

test('a visit that stopped or was given up, and one that only tried a version, count nowhere', async () => {
  const one = await centre({ trainees: 5 });
  const nothing = await numbers(one);
  const [first, second, third, fourth] = one.members.map(({ userId }) => ({ traineeId: userId }));
  await one.played([ORDER], { ...first, status: 'stopped' });
  await one.played([ORDER], { ...second, status: 'abandoned' });
  await one.ready([ORDER], { ...third, kind: 'free', shared: true });
  await raw<AttemptDoc>('attempts').updateOne(
    { _id: await one.ready([ORDER], fourth) },
    { $set: { kind: 'preview' }, $unset: { batchId: '', assignmentId: '' } },
  );
  const { completion: _, ...all } = await numbers(one);
  const { completion: __, ...before } = nothing;
  expect(all).toEqual(before);
  expect(all.visits).toEqual({ waiting: 0, reviewed: 0 });
});

test('the last day that somebody finished a visit, whichever came first', async () => {
  const one = await centre();
  for (const days of [2, 9, 5]) await one.ready([HELLO], { lastTurnAt: minutesAgo(days * 24 * 60) });
  const lastFinished = dayInIndia(minutesAgo(2 * 24 * 60));
  expect((await numbers(one)).trainees).toMatchObject([{ finished: 3, lastFinished }]);
});

test('INV-09 a manager who trains another batch gets the numbers, and no visit', async () => {
  const one = await centre();
  const visit = await one.ready([ORDER]);
  const both = { ...one.manager, roles: ['manager', 'trainer'] as const };
  const all = await numbers(one, both);
  expect(all.missed.map(({ aiOnly }) => aiOnly)).toContain(1);
  expect(JSON.stringify(all)).not.toContain(visit);
});

test('INV-09 the trainer of the batch and a manager read them, and no other trainer', async () => {
  const one = await centre();
  const visit = await one.ready([ORDER]);
  const { missed, ...theirs } = await numbers(one);
  // A manager reads no visit, so there is none to open.
  const without = missed.map(({ visits: _, ...goal }) => goal);
  expect(await numbers(one, one.manager)).toEqual({ ...theirs, missed: without });
  expect(missed[0]?.visits).toHaveLength(1);
  expect(JSON.stringify(await numbers(one, one.manager))).not.toContain(visit);
  expect(await numbers(one, one.stranger)).toMatchObject({ code: 'NOT_FOUND' });
  // Somebody who trains one batch and is a member of another.
  const both = { ...one.stranger, roles: ['trainer', 'trainee'] as const };
  await raw<{ _id: string; memberIds: string[] }>('batches').updateOne(
    { _id: one.batchId },
    { $push: { memberIds: both.userId } },
  );
  expect(await numbers(one, both)).toMatchObject({ code: 'NOT_FOUND' });
});
