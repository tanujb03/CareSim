import type { ScenarioContent } from '@caresim/contracts';
import { afterAll, afterEach, beforeEach, expect, test, vi } from 'vitest';
import { setNow } from '../../clock.ts';
import type { AttemptDoc, DebriefDoc, JobDoc, TurnDoc } from '../../data/collections.ts';
import { migrate } from '../../data/migrations.ts';
import { system } from '../../data/repository.ts';
import { createHandlers } from '../../handlers.ts';
import { memoryCounts } from '../../http/limits.ts';
import { createLog } from '../../http/log.ts';
import type { Session } from '../../http/session.ts';
import { newId } from '../../ids.ts';
import { type FeedbackAi, feedbackAi } from '../../test/feedback-ai.ts';
import {
  attemptOf,
  BATH,
  DEVICE,
  FROM_DEVICE,
  saveAssignment,
  saveVersion,
  WAITING,
  withWaiting,
} from '../../test/practice.ts';
import { TEST_KEYS, testDatabase, testServer } from '../../test/server.ts';
import { createIdentity } from '../identity/service.ts';
import { createJobs } from '../platform/jobs.ts';
import { createAttempts } from '../practice/attempts.ts';
import { playVisit, type Step } from './made-up-visit.ts';
import { debriefWork } from './work.ts';

const database = await testDatabase();
const { db, client } = database;
await migrate(db);
const counts = { short: memoryCounts(), long: memoryCounts() };
const identity = createIdentity({ ...database, keys: TEST_KEYS, counts });
const server = await testServer({ handlers: createHandlers({ ...database, identity }) });
beforeEach(() => system(db, 'jobs').deleteMany({}));
afterEach(() => setNow());
afterAll(async () => {
  await server.close();
  await database.close();
});

const lines: string[] = [];
const log = createLog('info', { write: (line) => void lines.push(line) });
/** The worker, with an AI that answers from a list. */
const worker = (answers: FeedbackAi = {}) => {
  const service = feedbackAi(answers);
  return { ...service, jobs: createJobs({ client, db, kinds: debriefWork({ db, ai: service.ai }), log }) };
};

const HELLO: Step = { text: 'Namaste, Dadaji.', hears: { greeted: 'Namaste' } };
const ORDER: Step = { text: 'Get up now.', hears: { commanded: 'Get up now' } };
const SHOWN = { goals: { g1: { result: 'shown', evidence: [{ turn: 1, quote: 'Dadaji' }] } } };

/** A visit that has finished, and the people who may read about it. */
async function visit(
  steps: readonly Step[] = [HELLO, ORDER],
  more: Partial<AttemptDoc> = {},
  content: ScenarioContent = BATH,
) {
  const centreId = newId();
  const as = (...roles: Session['roles']): Session => ({ userId: newId(), centreId, roles });
  const [trainee, trainer, stranger, assessor] = [
    as('trainee'),
    as('trainer'),
    as('trainer'),
    as('assessor', 'trainer'),
  ];
  const version = await saveVersion(db, centreId, { content });
  const batchId = newId();
  await db.collection<{ _id: string }>('batches').insertOne({
    ...{ _id: batchId, centreId, name: 'B', status: 'active', rev: 0, frameworkId: newId() },
    ...{ trainerIds: [trainer.userId], memberIds: [trainee.userId] },
  });
  const { _id: assignmentId } = await saveAssignment(db, version, { batchId });
  const start = attemptOf(version, { centreId, traineeId: trainee.userId, kind: 'assigned', assignmentId, batchId });
  const { turns, over } = playVisit(content, steps, start);
  const doc: AttemptDoc = { ...start, ...over, ...more };
  await db.collection<AttemptDoc>('attempts').insertOne(doc);
  if (turns.length > 0) await db.collection<TurnDoc>('turns').insertMany(turns);
  const id = doc._id;
  const path = `/api/v1/attempts/${id}`;
  const ask = async (method: string, to: string, by: Session, body?: object) => {
    const sent = { method, as: by, ...(body ? { body: JSON.stringify(body) } : {}) };
    const answer = await server.call(`${path}/${to}`, sent);
    return { status: answer.status, body: answer.json() };
  };
  return {
    ...{ id, centreId, trainee, trainer, stranger, assessor },
    read: async (by: Session = trainee) => (await ask('GET', 'debrief', by)).body,
    get: (by: Session = trainee) => ask('GET', 'debrief', by),
    rate: (body: object = { answer: 3 }, by: Session = trainee) => ask('PUT', 'self-rating', by, body),
    disagree: (body: object, by: Session = trainee) => ask('POST', 'disagreements', by, body),
    saved: () => db.collection<DebriefDoc>('debriefs').findOne({ attemptId: id }),
    status: async () => (await db.collection<AttemptDoc>('attempts').findOne({ _id: id }))?.status,
    job: (kind: string) => db.collection<JobDoc>('jobs').findOne({ _id: `${kind}:${id}` }),
  };
}

test('the trainee says first how it went, and learns nothing before that', async () => {
  const one = await visit();
  expect(await one.read()).toEqual({ selfRatingNeeded: true });
  await worker({ judges: [SHOWN] }).jobs.runDue();
  expect(await one.read()).toEqual({ selfRatingNeeded: true });
  const { status, body } = await one.rate({ answer: 4, note: 'He was calmer at the end.' });
  expect(status).toBe(200);
  expect(body).toMatchObject({ status: 'ready', selfRating: { answer: 4, note: 'He was calmer at the end.' } });
  expect(body.points).toHaveLength(1);
  expect(await one.read()).toEqual(body);
});

test('INV-01: nobody who reads the feedback gets the line that waits for a secret to come out', async () => {
  const one = await visit([HELLO, ORDER], {}, withWaiting(BATH));
  await one.read();
  await worker({ judges: [SHOWN] }).jobs.runDue();
  await one.rate();
  const [own, trainers] = [await one.get(), await one.get(one.trainer)];
  expect(own.body.points).toHaveLength(1);
  expect(JSON.stringify([own, trainers])).not.toContain(WAITING);
});

test('they may rate while their visit is still being read, and it is not lost', async () => {
  const one = await visit();
  expect((await one.rate({ answer: 2 })).body).toMatchObject({ status: 'preparing', points: [], criteria: [] });
  await one.read();
  await worker({ judges: [SHOWN] }).jobs.runDue();
  expect(await one.read()).toMatchObject({ status: 'ready', selfRating: { answer: 2 } });
});

test('without any AI the feedback is there, partial and honest. An hour later, opening it completes it', async () => {
  const start = Date.now();
  const after = (seconds: number) => setNow(new Date(start + seconds * 1000));
  after(0);
  const one = await visit();
  await one.rate();
  await one.read();
  const { jobs, now } = worker({ isAway: true, judges: [SHOWN] });
  for (const seconds of [0, 10, 40, 160, 760]) {
    after(seconds);
    await jobs.runDue();
    // Judged goals are missing, and none of them is called "not shown".
    const { status, criteria, points } = await one.read();
    expect(status).toBe('partial');
    expect(points).toHaveLength(1);
    expect(criteria).toHaveLength(BATH.rubric.filter(({ judgedBy }) => judgedBy === 'rule').length);
  }
  expect((await one.job('debrief.ai'))?.status).toBe('failed');
  expect(await one.status()).toBe('completed');

  now.isAway = false;
  after(760 + 1800);
  await one.read();
  await jobs.runDue();
  expect((await one.read()).status).toBe('partial'); // Not more often than once an hour.
  after(760 + 3600);
  await one.read();
  await jobs.runDue();
  expect((await one.read()).status).toBe('ready');
  expect(await one.status()).toBe('debriefed');
});

test('INV-12: what the rules have found is saved once, and the AI, a rating or a disagreement never changes it', async () => {
  const one = await visit();
  await one.read();
  await worker({ isAway: true }).jobs.runDue();
  const { byRules } = (await one.saved()) ?? {};
  expect(byRules?.points).toHaveLength(1);
  await one.rate();
  setNow(new Date(Date.now() + 20_000));
  await worker({ judges: [SHOWN] }).jobs.runDue();
  const { byAi } = (await one.saved()) ?? {};
  const { points, criteria } = await one.read();
  const judged = criteria.find(({ source }: { source: string }) => source === 'ai');
  expect((await one.disagree({ id: newId(), about: { pointId: points[0].id }, note: 'He laughed.' })).status).toBe(201);
  const { status, body } = await one.disagree({
    id: newId(),
    about: { criterionId: judged.criterionId },
    note: 'I did.',
  });
  expect(status).toBe(201);
  expect([body.points, body.criteria]).toEqual([points, criteria]);
  expect(await one.saved()).toMatchObject({ byRules, byAi });
  // The trainer reads the same, with what the trainee says about it.
  expect(await one.read(one.trainer)).toEqual(body);
  expect(body.disagreements).toMatchObject([{ note: 'He laughed.' }, { note: 'I did.' }]);
});

test('a rating counts once: the same again is fine, and another one is not', async () => {
  const one = await visit();
  expect((await one.rate({ answer: 3 })).status).toBe(200);
  expect((await one.rate({ answer: 3 })).status).toBe(200);
  expect(await one.rate({ answer: 5 })).toMatchObject({ status: 409, body: { code: 'INVALID_STATE' } });
  expect(await one.rate({ answer: 3, note: 'Now with words' })).toMatchObject({ body: { code: 'INVALID_STATE' } });
  expect((await one.saved())?.selfRating).toEqual({ answer: 3 });
});

test('disagreeing: once for each, about something that is there, and only after the rating', async () => {
  const one = await visit();
  await one.read();
  await worker({ judges: [SHOWN] }).jobs.runDue();
  const pointId = (await one.saved())?.byRules?.points[0]?.id ?? '';
  const given = { id: newId(), about: { pointId }, note: 'He laughed.' };
  expect(await one.disagree(given)).toMatchObject({ status: 409, body: { code: 'INVALID_STATE' } });
  await one.rate();
  expect((await one.disagree(given)).status).toBe(201);
  expect((await one.disagree(given)).body.disagreements).toHaveLength(1);
  expect((await one.disagree({ ...given, note: 'Other words' })).body.code).toBe('ID_IN_USE');
  expect((await one.disagree({ ...given, id: newId() })).body.code).toBe('INVALID_STATE');
  const elsewhere = { id: newId(), about: { pointId: newId() }, note: 'What?' };
  expect((await one.disagree(elsewhere)).body.code).toBe('NOT_FOUND');
});

test('nobody else rates, disagrees or reads', async () => {
  const one = await visit();
  await one.read();
  await worker().jobs.runDue();
  // A trainer who is also a trainee somewhere cannot rate for them.
  const both = { ...one.trainer, roles: ['trainer', 'trainee'] as const };
  expect((await one.rate({ answer: 1 }, both)).status).toBe(403);
  expect((await one.get(one.stranger)).status).toBe(404);
  // Whoever holds only a grant gets what a trainer has reviewed, with the evidence, and nothing here.
  await db.collection<{ _id: string; until: Date }>('grants').insertOne({
    ...{ _id: newId(), centreId: one.centreId, personId: one.assessor.userId, kind: 'assessor', attemptIds: [one.id] },
    until: new Date(Date.now() + 1e6),
  });
  expect((await one.get(one.assessor)).status).toBe(403);
  // A trainer need not wait for the rating.
  expect((await one.read(one.trainer)).points).toHaveLength(1);
});

test.each(['stopped', 'abandoned', 'active', 'paused'] as const)(
  'a visit that is %s has no feedback',
  async (status) => {
    const one = await visit([HELLO], { status });
    for (const answer of [await one.get(), await one.rate(), await one.get(one.trainer)])
      expect(answer).toMatchObject({ status: 409, body: { code: 'INVALID_STATE' } });
    expect(await one.job('debrief.rules')).toBeNull();
  },
);

test('a visit without a word: nothing is judged, nobody is asked, and no AI either', async () => {
  const one = await visit([]);
  const { jobs, sent } = worker();
  const debrief = await one.read();
  await jobs.runDue();
  expect(debrief).toMatchObject({
    status: 'ready',
    nothingSaid: true,
    points: [],
    criteria: [],
    missedSomething: false,
  });
  expect(sent).toEqual([]);
  expect((await one.rate()).body.code).toBe('INVALID_STATE');
});

test('an author who tries a draft out reads the feedback without rating', async () => {
  const one = await visit([HELLO, ORDER], { kind: 'preview' });
  await one.read();
  await worker().jobs.runDue();
  expect((await one.read()).points).toHaveLength(1);
});

test('a scenario that is paused now: its feedback says so, to the trainee and the trainer, until it goes on', async () => {
  const one = await visit();
  await one.rate();
  const become = (status: string) =>
    db.collection('scenarioVersions').updateOne({ centreId: one.centreId }, { $set: { status } });
  const marks = async () => [(await one.read()).contentSuspended, (await one.read(one.trainer)).contentSuspended];
  expect(await marks()).toEqual([undefined, undefined]);
  await become('suspended');
  expect(await marks()).toEqual([true, true]);
  await become('published');
  expect(await marks()).toEqual([undefined, undefined]);
});

test('finishing a visit asks for the feedback, and one that was deleted meanwhile leaves nothing', async () => {
  const one = await visit([HELLO, ORDER], { kind: 'free', status: 'active', openKey: `f:${newId()}` });
  const wake = vi.fn();
  await createAttempts(db, wake).finish(one.trainee, one.id, DEVICE);
  expect(wake).toHaveBeenCalledOnce();
  expect((await one.job('debrief.rules'))?.status).toBe('waiting');
  await db.collection<AttemptDoc>('attempts').deleteOne({ _id: one.id });
  await worker().jobs.runDue();
  expect((await one.job('debrief.rules'))?.status).toBe('done');
  expect(await one.saved()).toBeNull();
});

test('a visit that is deleted while its feedback is being made leaves nothing', async () => {
  const one = await visit();
  const work = debriefWork({ db, ai: feedbackAi({}).ai });
  const save = await work['debrief.rules']?.({ payload: { attemptId: one.id }, by: one.trainee, tries: 1 });
  await db.collection<AttemptDoc>('attempts').deleteOne({ _id: one.id });
  await client.withSession((session) => session.withTransaction(async () => save?.(session)));
  expect(save).toBeDefined();
  expect(await one.saved()).toBeNull();
});

test('the last turn asks for the feedback', async () => {
  const one = await visit([HELLO], { status: 'active', openKey: `f:${newId()}` });
  const body = { turnId: newId(), n: 1, text: 'offered to return later', input: 'text' };
  const sent = { method: 'POST', as: one.trainee, headers: FROM_DEVICE, body: JSON.stringify(body) };
  const answer = await server.call(`/api/v1/attempts/${one.id}/turns`, sent);
  expect(answer.text).toContain('"closed":true');
  expect((await one.job('debrief.rules'))?.status).toBe('waiting');
});

test('25 visits that end together: the last is ready within three minutes, though each call takes ten seconds', async () => {
  // Ten times as fast: a second for a call, and eighteen for all. Faster, and a slow machine counts for too much.
  const all = await Promise.all(Array.from({ length: 25 }, () => visit()));
  for (const one of all) await one.read();
  const { jobs } = worker({
    ...{ wait: 1000, judges: [{ ...SHOWN, lines: { p1: 'May I help you up?' } }] },
    hears: { 'May I help you up?': ['asked_permission'] },
  });
  const start = performance.now();
  jobs.start();
  await vi.waitFor(async () => {
    for (const one of all) expect(await one.status()).toBe('debriefed');
  }, 40_000);
  const seconds = (performance.now() - start) / 100;
  await jobs.stop();
  console.log(`25 at once: ${Math.round(seconds)} s, if a call took 10 s`);
  expect(seconds).toBeLessThan(180);
}, 60_000);

test('nothing that was said is in the log', () => {
  expect(lines.length).toBeGreaterThan(0);
  expect(lines.join('\n')).not.toMatch(/Dadaji|Get up now/);
});

test('INV-18: while an AI is asked, all six calls count as used, so a server that stops there cannot ask six more', async () => {
  const one = await visit();
  await one.rate();
  await one.read();
  const counted: Promise<unknown>[] = [];
  const { ai } = feedbackAi({});
  const watched = new Proxy(ai, {
    get(from, name) {
      const found: unknown = Reflect.get(from, name);
      if (typeof found !== 'function') return found;
      return (...given: unknown[]) => {
        counted.push(db.collection('debriefs').findOne({ attemptId: one.id }));
        return Reflect.apply(found, from, given);
      };
    },
  });
  const jobs = createJobs({ client, db, kinds: debriefWork({ db, ai: watched }), log });
  await jobs.runDue();
  await jobs.runDue();
  expect((await Promise.all(counted))[0]).toMatchObject({ aiCalls: 6 });
});

test('INV-18: six calls are the limit for all tries of a feedback together, and an hour later for the next ones', async () => {
  const start = Date.now();
  const after = (seconds: number) => setNow(new Date(start + seconds * 1000));
  after(0);
  const one = await visit();
  await one.rate();
  await one.read();
  // An answer in the wrong shape, each time: a result that there is not.
  const { jobs, sent } = worker({ judges: [{ goals: { g1: { result: 'wonderful' } } }] });
  for (const seconds of [0, 10, 40, 160, 760]) {
    after(seconds);
    await jobs.runDue();
  }
  expect((await one.job('debrief.ai'))?.status).toBe('failed');
  expect(sent).toHaveLength(6);
  after(760 + 3601);
  await one.read();
  for (const seconds of [3601, 3611, 3641]) {
    after(760 + seconds);
    await jobs.runDue();
  }
  expect(sent).toHaveLength(12);
  expect((await one.read()).status).toBe('partial');
});
