import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { setNow } from '../../clock.ts';
import type { JobDoc } from '../../data/collections.ts';
import { migrate } from '../../data/migrations.ts';
import { system } from '../../data/repository.ts';
import { createLog } from '../../http/log.ts';
import { newId } from '../../ids.ts';
import { testDatabase } from '../../test/server.ts';
import { createJobs, createQueue, type JobKinds, type JobWork } from './jobs.ts';

const { db, client, close } = await testDatabase();
const START = new Date('2026-12-24T10:00:00Z');
const after = (seconds: number) => setNow(new Date(START.getTime() + seconds * 1000));
const saved = db.collection<{ _id: string; job: string }>('jobTestEffects');
const lines: string[] = [];
const log = createLog('info', { write: (line) => void lines.push(line) });
const jobsWith = (kinds: JobKinds, atOnce = 1) => createJobs({ client, db, kinds, log, atOnce });
const get = async (id: string) => (await system(db, 'jobs').findOne({ _id: id })) as JobDoc;
/** Saves one line, so that a second effect would be seen. */
const effect =
  (job: string): Awaited<ReturnType<JobWork>> =>
  async (session) =>
    void (await saved.insertOne({ _id: newId(), job }, { session }));
const effects = () => saved.countDocuments();

beforeAll(async () => {
  await migrate(db);
  await db.createCollection('jobTestEffects');
});
beforeEach(async () => {
  after(0);
  lines.length = 0;
  await Promise.all([system(db, 'jobs').deleteMany({}), saved.deleteMany({})]);
});
afterEach(() => setNow());
afterAll(() => close());

test('a job that fails twice succeeds the third time, and its effect happens once', async () => {
  let tries = 0;
  const jobs = jobsWith({
    debrief: async () => {
      tries++;
      if (tries === 1) throw new Error('the AI is away');
      return async (session) => {
        await effect('debrief')(session);
        if (tries === 2) throw new Error('broke while saving');
      };
    },
  });
  const _id = newId();
  await jobs.add({ _id, kind: 'debrief', payload: {} });
  await jobs.runDue();
  expect(await get(_id)).toMatchObject({ status: 'waiting', tries: 1, runAt: new Date(START.getTime() + 10_000) });
  await jobs.runDue();
  expect(tries).toBe(1); // Not before its time.
  after(10);
  await jobs.runDue();
  expect(await effects()).toBe(0);
  after(40);
  await jobs.runDue();
  expect(await get(_id)).toMatchObject({ status: 'done', tries: 3 });
  await jobs.runDue();
  expect([tries, await effects()]).toEqual([3, 1]);
});

test('waits grow, and after five tries it has failed', async () => {
  const jobs = jobsWith({ bad: () => Promise.reject(new Error('dadaji said something')) });
  const _id = newId();
  await jobs.add({ _id, kind: 'bad', payload: {} });
  const waits: number[] = [];
  let time = 0;
  for (let i = 0; i < 4; i++) {
    await jobs.runDue();
    const wait = ((await get(_id)).runAt.getTime() - START.getTime()) / 1000 - time;
    waits.push(wait);
    time += wait;
    after(time);
  }
  await jobs.runDue();
  expect(waits).toEqual([10, 30, 120, 600]);
  expect(await get(_id)).toMatchObject({ status: 'failed', tries: 5 });
  after(1e6);
  await jobs.runDue();
  expect((await get(_id)).tries).toBe(5);
  expect(lines).toHaveLength(5);
  expect(lines.join('')).not.toContain('dadaji');
});

test('after a sleep, overdue jobs run first, the oldest before the others', async () => {
  const order: unknown[] = [];
  const jobs = jobsWith({
    note:
      async ({ payload }) =>
      async () =>
        void order.push(payload.n),
  });
  for (const [n, seconds] of [
    [1, 50],
    [2, 10],
    [3, 99_999],
    [4, 30],
  ] as const)
    await jobs.add({ _id: newId(), kind: 'note', payload: { n }, runAt: new Date(START.getTime() + seconds * 1000) });
  after(3600);
  await jobs.runDue();
  expect(order).toEqual([2, 4, 1]);
});

test('several jobs are done side by side, and one that is slow does not hold up new work', async () => {
  let release = () => {};
  const done: unknown[] = [];
  const jobs = jobsWith(
    {
      note: async ({ payload }) => {
        if (payload.n === 'slow')
          await new Promise<void>((resolve) => {
            release = resolve;
          });
        return async () => void done.push(payload.n);
      },
    },
    2,
  );
  const add = (n: string) => jobs.add({ _id: newId(), kind: 'note', payload: { n } });
  await add('slow');
  await add('first');
  jobs.start();
  await vi.waitFor(() => expect(done).toEqual(['first']));
  await add('second');
  jobs.wake();
  await vi.waitFor(() => expect(done).toEqual(['first', 'second']));
  release();
  await jobs.stop();
  expect(done).toEqual(['first', 'second', 'slow']);
});

test('a job that has failed is tried anew when somebody asks, at most once an hour', async () => {
  let isAway = true;
  const jobs = jobsWith({
    x: async () => {
      if (isAway) throw new Error('the AI is away');
      return effect('x');
    },
  });
  const queue = createQueue(db);
  const _id = newId();
  await jobs.add({ _id, kind: 'x', payload: {} });
  expect(await queue.tryAnew(_id)).toBe(false); // It has not failed yet.
  for (const seconds of [0, 10, 40, 160, 760]) {
    after(seconds);
    await jobs.runDue();
  }
  expect((await get(_id)).status).toBe('failed');
  isAway = false;
  after(760 + 3599);
  expect(await queue.tryAnew(_id)).toBe(false);
  after(760 + 3600);
  expect(await Promise.all([queue.tryAnew(_id), queue.tryAnew(_id)])).toContain(false);
  await jobs.runDue();
  expect([(await get(_id)).status, await effects()]).toEqual(['done', 1]);
});

test('five workers at once do each job once', async () => {
  const kinds: JobKinds = { count: async () => effect('count') };
  for (let i = 0; i < 10; i++) await jobsWith(kinds).add({ _id: newId(), kind: 'count', payload: {} });
  await Promise.all(Array.from({ length: 5 }, () => jobsWith(kinds).runDue()));
  expect(await effects()).toBe(10);
});

test('a server that stopped in the middle: the job is free again, and the late one saves nothing', async () => {
  let release = () => {};
  const slow = jobsWith({
    x: async () => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return effect('late');
    },
  });
  const _id = newId();
  await slow.add({ _id, kind: 'x', payload: {} });
  const late = slow.runDue();
  await vi.waitFor(async () => expect((await get(_id)).status).toBe('running'));
  const other = jobsWith({ x: async () => effect('other') });
  after(299);
  await other.runDue();
  expect(await effects()).toBe(0);
  after(300);
  await other.runDue();
  release();
  await late;
  expect((await saved.find().toArray()).map((e) => e.job)).toEqual(['other']);
  expect((await get(_id)).status).toBe('done');
});

test('a job that stops the server every time ends as failed', async () => {
  const jobs = jobsWith({ x: async () => effect('x') });
  const lock = { token: 'gone', until: START };
  const _id = newId();
  await system(db, 'jobs').insertOne({ _id, kind: 'x', payload: {}, status: 'running', runAt: START, tries: 5, lock });
  await jobs.runDue();
  expect([(await get(_id)).status, await effects()]).toEqual(['failed', 0]);
});

test('the same ID twice is one job, and an unknown kind is refused', async () => {
  const jobs = jobsWith({ x: async () => effect('x') });
  const _id = newId();
  await jobs.add({ _id, kind: 'x', payload: {} });
  await jobs.runDue();
  await jobs.add({ _id, kind: 'x', payload: {} });
  await jobs.runDue();
  expect(await effects()).toBe(1);
  await expect(jobs.add({ _id: newId(), kind: 'y', payload: {} })).rejects.toThrow('No work is known');
});

test('stopping finishes the job in progress and leaves the rest for the next start', async () => {
  let begun = 0;
  const jobs = jobsWith({
    x: async () => {
      begun++;
      await new Promise((resolve) => setTimeout(resolve, 50));
      return effect('x');
    },
  });
  for (let i = 0; i < 5; i++) await jobs.add({ _id: newId(), kind: 'x', payload: {} });
  jobs.start();
  await vi.waitFor(() => expect(begun).toBe(1));
  await jobs.stop();
  expect([begun, await effects()]).toEqual([1, 1]);
  expect(await system(db, 'jobs').countDocuments({ status: 'waiting' })).toBe(4);
});

test('the worker does what was waiting when it starts, and new work as soon as it is told', async () => {
  setNow();
  const jobs = jobsWith({ x: async () => effect('x') });
  await jobs.add({ _id: newId(), kind: 'x', payload: {}, runAt: new Date(0) });
  jobs.start();
  await vi.waitFor(async () => expect(await effects()).toBe(1));
  await jobs.add({ _id: newId(), kind: 'x', payload: {} });
  jobs.wake();
  await vi.waitFor(async () => expect(await effects()).toBe(2));
  await jobs.stop();
  await jobs.add({ _id: newId(), kind: 'x', payload: {} });
  jobs.wake();
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(await effects()).toBe(2);
});
