import type { CentreRole } from '@caresim/contracts';
import type { ClientSession, Db } from 'mongodb';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { now, setNow } from '../../clock.ts';
import type { AssignmentDoc, AttemptDoc, VersionDoc } from '../../data/collections.ts';
import { migrate } from '../../data/migrations.ts';
import { together } from '../../data/repository.ts';
import { newId } from '../../ids.ts';
import { centreTools, result } from '../../test/centre.ts';
import { type Phone, signInServer } from '../../test/people.ts';
import { attemptOf, BATH, saveAssignment, saveVersion, WAITING, withWaiting } from '../../test/practice.ts';
import { testDatabase } from '../../test/server.ts';
import { createAttempts } from './attempts.ts';
import { createPractice } from './service.ts';

const database = await testDatabase();
const { db } = database;
await migrate(db);
const { server, person, identity } = await signInServer(database);
const { newVisitor, raw, staff, batch } = centreTools({ db, server, person });
afterEach(() => setNow());
afterAll(async () => {
  await server.close();
  await database.close();
});

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
const START = new Date();
const later = (ms: number) => setNow(new Date(START.getTime() + ms));
const attemptsOf = (ask: object) => db.collection<AttemptDoc>('attempts').find(ask).toArray();
const saved = async (id: string) => (await attemptsOf({ _id: id }))[0];
const change = (id: string, to: Record<string, unknown>) => raw('attempts').updateOne({ _id: id }, { $set: to });

/** Something happens after everything was read, and just before the first change of an attempt. */
function justBefore(meanwhile: () => Promise<unknown>): Db {
  let isFirst = true;
  const collection = (name: string) => {
    const real = db.collection<{ _id: string }>(name);
    return Object.assign(Object.create(real), {
      findOneAndUpdate: async (...asked: Parameters<typeof real.findOneAndUpdate>) => {
        if (isFirst) await meanwhile();
        isFirst = false;
        return real.findOneAndUpdate(...asked);
      },
    });
  };
  return Object.assign(Object.create(db), { collection });
}

/** A trainee on a phone, in a batch, and a scenario they may practise. */
async function trainee(more: Partial<VersionDoc> = {}, centreId = newId()) {
  const who = await person({ centreId });
  const batchId = await batch(who.centreId, [], [who]);
  const phone = newVisitor();
  await phone.signIn(who.login);
  return { ...who, phone, batchId, version: await saveVersion(db, who.centreId, more) };
}
type Trainee = Awaited<ReturnType<typeof trainee>>;
const free = ({ version }: Pick<Trainee, 'version'>, more = {}) => ({
  ...{ id: newId(), kind: 'free', language: 'en', scenarioId: version.scenarioId },
  ...more,
});
const assigned = ({ _id }: AssignmentDoc, more = {}) => ({
  ...{ id: newId(), kind: 'assigned', language: 'en', assignmentId: _id },
  ...more,
});
const start = (phone: Phone, body: object) => phone.post('/attempts', body);
type Started = { id: string; deviceKey: string; deviceNo: number };
const deviceOf = ({ deviceKey, deviceNo }: Started) => ({
  'x-device-key': deviceKey,
  'x-device-no': String(deviceNo),
});
const STEPS = ['pause', 'stop', 'resume', 'finish', 'abandon'] as const;
type StepName = (typeof STEPS)[number];
/** As the page does it: a critical one is confirmed by a press. */
async function step(phone: Phone, name: StepName, id: string, headers: Record<string, string> = {}) {
  if (name === 'pause') return phone.post(`/attempts/${id}/pause`, { break: true }, headers);
  if (name === 'stop') return phone.post(`/attempts/${id}/pause`, { break: false, emergency: true }, headers);
  if (name === 'resume') return phone.post(`/attempts/${id}/resume`, undefined, headers);
  return phone.confirmed(`attempts.${name}`, id, undefined, headers);
}
const get = (phone: Phone, id: string, headers: Record<string, string> = {}) =>
  phone.call('GET', `/attempts/${id}`, undefined, headers);

/** Started, and the page has the key. */
async function visiting(more: Partial<VersionDoc> = {}) {
  const who = await trainee(more);
  const { status, answer } = await start(who.phone, free(who));
  expect(status).toBe(201);
  const visit: Started = answer;
  const does = (name: StepName, headers = deviceOf(visit)) => step(who.phone, name, visit.id, headers);
  return { ...who, visit, does, device: deviceOf(visit) };
}

describe('starting', () => {
  test('free practice opens the door: the room, who is there, his first line, and a key for this device', async () => {
    const who = await trainee();
    const asked = free(who, { language: 'mr' });
    const { status, answer } = await start(who.phone, asked);
    expect(status).toBe(201);
    expect(answer).toMatchObject({
      ...{ id: asked.id, kind: 'free', mode: 'free', status: 'active', n: 0, spokenTurns: 0, language: 'mr' },
      ...{ mood: 3, cue: 'wary', turns: [], deviceNo: 1 },
      nudge: { afterMs: 12000, cue: 'looks_to_window', description: BATH.text.mr?.stages?.refusing?.nudge },
      briefing: BATH.text.mr?.briefing,
      opening: { text: BATH.text.mr?.stages?.refusing?.fallback?.[0], cue: 'wary' },
      scene: { room: 'joshi_room', figures: ['joshi'], people: [{ id: 'joshi', name: 'जोशी काका' }] },
      description: BATH.text.mr?.stages?.refusing?.cue,
    });
    expect(answer.deviceKey).toMatch(/^[0-9a-f]{64}$/);
    const doc = await saved(asked.id);
    expect(doc).toMatchObject({ openKey: `f:${who.version.scenarioId}:${who.userId}`, versionId: who.version._id });
    expect(doc?.state).toEqual({ stage: 'refusing', vars: BATH_START, facts: [], fired: [], flags: [], turn: 0 });
    // The database never holds the key (SDD 9.3).
    expect(JSON.stringify(doc)).not.toContain(answer.deviceKey);
  });
  const BATH_START = Object.fromEntries(BATH.vars.map(({ id, start: from }) => [id, from]));

  test('a page that is loaded again gets all of it again, but for the key', async () => {
    const { phone, visit, device } = await visiting();
    const { deviceKey, deviceNo, ...shown } = visit as Started & Record<string, unknown>;
    expect([deviceKey, deviceNo]).toEqual([expect.any(String), 1]);
    expect((await get(phone, visit.id, device)).answer).toEqual(shown);
    // Also later in the visit: his first line stays what it was, and his body is described as it is now.
    const at = { n: 3, state: { ...(await saved(visit.id))?.state, stage: 'listening' } } as Partial<AttemptDoc>;
    await change(visit.id, at);
    const { answer } = await get(phone, visit.id, device);
    expect([answer.opening, answer.briefing, answer.scene]).toEqual([shown.opening, shown.briefing, shown.scene]);
    expect(answer.description).toBe(BATH.text.en?.stages?.listening?.cue);
  });

  test('INV-01: nothing hidden, no number and no rule goes to the browser', async () => {
    const { phone, visit, device } = await visiting();
    const said = JSON.stringify([visit, (await get(phone, visit.id, device)).answer]);
    for (const { id, visibility } of BATH.facts) if (visibility === 'hidden') expect(said).not.toContain(id);
    for (const word of ['trust', 'distress', 'refusing', 'vars', 'facts', 'openKey', 'chance'])
      expect(said).not.toContain(`"${word}`);
  });

  test('INV-01 the line that waits for a secret to come out is in no answer and no error, during a visit or after', async () => {
    const who = await visiting({ content: withWaiting(BATH) });
    const { phone, visit, device, does } = who;
    const answers = [
      visit,
      await phone.get('/library'),
      await get(phone, visit.id, device),
      await get(phone, visit.id),
      await start(phone, free(who)),
      await does('finish'),
      await does('finish'),
      await get(phone, visit.id),
      await phone.get(`/attempts/${visit.id}/turns`),
      await phone.get('/attempts'),
    ];
    expect(answers.map((one) => JSON.stringify(one)).filter((one) => one.includes(WAITING))).toEqual([]);
    expect((await get(phone, visit.id)).status).toBe(200);
    // It really is in what the server reads.
    expect(JSON.stringify(who.version.content)).toContain(WAITING);
  });

  test('two starts at the same moment give one attempt, twenty times', { timeout: 60_000 }, async () => {
    for (let i = 0; i < 20; i++) {
      const who = await trainee();
      const answers = await Promise.all([start(who.phone, free(who)), start(who.phone, free(who))]);
      const [won, lost] = answers.toSorted((a, b) => a.status - b.status);
      expect([won?.status, lost?.status, lost?.answer.code]).toEqual([201, 409, 'ATTEMPT_OPEN']);
      expect(lost?.answer.details).toEqual({ attemptId: won?.answer.id });
      expect(await attemptsOf({ traineeId: who.userId })).toHaveLength(1);
    }
  });

  test('the same request twice, also at once, gives the first result and the same key', async () => {
    const who = await trainee();
    const asked = free(who);
    const [one, two] = await Promise.all([start(who.phone, asked), start(who.phone, asked)]);
    const three = await start(who.phone, asked);
    expect([one.status, two.status, three.status]).toEqual([201, 201, 201]);
    expect(two.answer).toEqual(one.answer);
    expect(three.answer).toEqual(one.answer);
    expect(await attemptsOf({ traineeId: who.userId })).toHaveLength(1);
    expect((await step(who.phone, 'pause', asked.id, deviceOf(three.answer))).status).toBe(200);
  });

  test('INV-07: the same request gives no key to another sign-in, after a turn, or after two minutes', async () => {
    const who = await trainee();
    const asked = free(who);
    later(0);
    await start(who.phone, asked);
    const other = newVisitor();
    await other.signIn(who.login);
    const refused = { status: 409, answer: { code: 'ATTEMPT_OPEN', details: { attemptId: asked.id } } };
    expect(await start(other, asked)).toMatchObject(refused);
    later(2 * MINUTE - 1);
    expect((await start(who.phone, asked)).status).toBe(201);
    later(2 * MINUTE);
    expect(await start(who.phone, asked)).toMatchObject(refused);
    later(1);
    await change(asked.id, { n: 1 });
    expect(await start(who.phone, asked)).toMatchObject(refused);
    await change(asked.id, { n: 0, 'device.no': 2 });
    expect(await start(who.phone, asked)).toMatchObject(refused);
  });

  test('ID_IN_USE: the ID with other contents, of a closed attempt, or of somebody else', async () => {
    const { phone, visit, version, does } = await visiting();
    const same = free({ version }, { id: visit.id });
    expect(result(await start(phone, { ...same, language: 'mr' }))).toEqual([409, 'ID_IN_USE']);
    const stranger = await trainee();
    expect(result(await start(stranger.phone, free(stranger, { id: visit.id })))).toEqual([409, 'ID_IN_USE']);
    await does('abandon');
    expect(result(await start(phone, same))).toEqual([409, 'ID_IN_USE']);
  });

  test('a second free visit after the first is finished works', async () => {
    const { phone, version, does, userId } = await visiting();
    expect(result(await start(phone, free({ version })))).toEqual([409, 'ATTEMPT_OPEN']);
    expect((await does('finish')).status).toBe(200);
    expect((await start(phone, free({ version }))).status).toBe(201);
    expect((await attemptsOf({ traineeId: userId })).map(({ status }) => status).sort()).toEqual([
      'active',
      'completed',
    ]);
  });

  test('INV-21: an attempt abandoned by time alone does not block a new one, and is tidied in the same step', async () => {
    later(0);
    const { phone, version, visit, login } = await visiting();
    later(7 * DAY - 1);
    await phone.signIn(login);
    expect(result(await start(phone, free({ version })))).toEqual([409, 'ATTEMPT_OPEN']);
    later(7 * DAY);
    expect((await saved(visit.id))?.status).toBe('active');
    expect((await start(phone, free({ version }))).status).toBe(201);
    const old = await saved(visit.id);
    expect(old?.status).toBe('abandoned');
    expect(old).not.toHaveProperty('openKey');
  });

  test('two scenarios can be open side by side', async () => {
    const { phone, centreId } = await visiting();
    expect((await start(phone, free({ version: await saveVersion(db, centreId) }))).status).toBe(201);
  });

  test('a language that is not approved, or that the centre does not have, is not offered', async () => {
    const who = await trainee();
    // The centre teaches in Hindi. This version is not approved in it.
    await raw('centres').updateOne({ _id: who.centreId }, { $set: { languages: ['en', 'hi', 'mr'] } });
    for (const language of ['hi', 'kn'])
      expect(await start(who.phone, free(who, { language }))).toMatchObject({
        status: 400,
        answer: { details: { fields: [{ field: 'language', problem: 'not_offered' }] } },
      });
    await raw('centres').updateOne({ _id: who.centreId }, { $set: { languages: ['en'] } });
    expect(result(await start(who.phone, free(who, { language: 'mr' })))).toEqual([400, 'VALIDATION_FAILED']);
  });

  test('SCENARIO_SUSPENDED: also if an older version is still there. A draft alone does not exist for a trainee', async () => {
    const who = await trainee({ n: 2, status: 'suspended' });
    const { scenarioId } = who.version;
    await saveVersion(db, who.centreId, { scenarioId, n: 1 });
    expect(result(await start(who.phone, free(who)))).toEqual([409, 'SCENARIO_SUSPENDED']);
    // Somebody else inside changes nothing for this person.
    const inside = await trainee({}, who.centreId);
    const asked = free(inside);
    expect((await start(inside.phone, asked)).status).toBe(201);
    await raw('scenarioVersions').updateOne({ _id: inside.version._id }, { $set: { status: 'suspended' } });
    expect(await start(inside.phone, free(inside))).toMatchObject({
      ...{ status: 409, answer: { code: 'ATTEMPT_OPEN', details: { attemptId: asked.id } } },
    });
    expect(result(await start(who.phone, free(inside)))).toEqual([409, 'SCENARIO_SUSPENDED']);
    for (const status of ['draft', 'in_review', 'approved', 'retired'] as const) {
      const hidden = await saveVersion(db, who.centreId, { status });
      expect(result(await start(who.phone, free({ version: hidden })))).toEqual([404, 'NOT_FOUND']);
    }
  });

  test('who may start what', async () => {
    const who = await trainee();
    const { centreId, version, phone } = who;
    const preview = { id: newId(), kind: 'preview', language: 'en', versionId: version._id };
    expect(result(await start(phone, preview))).toEqual([403, 'FORBIDDEN']);
    expect(result(await start(phone, free(who, { kind: 'demo' })))).toEqual([403, 'FORBIDDEN']);
    for (const roles of [['trainer'], ['reviewer']] as CentreRole[][]) {
      const { phone: theirs } = await staff(roles, { centreId });
      expect(result(await start(theirs, free(who)))).toEqual([403, 'FORBIDDEN']);
      expect((await start(theirs, { ...preview, id: newId() })).status).toBe(201);
    }
    expect(result(await start(phone, { ...free(who), scenarioId: undefined, versionId: version._id }))).toEqual([
      ...[400, 'VALIDATION_FAILED'],
    ]);
    expect(result(await start(phone, free(who, { classCode: '123456' })))).toEqual([400, 'VALIDATION_FAILED']);
  });
});

describe('starting a visit that was set', () => {
  const set = async (more: Partial<AssignmentDoc> = {}, version: Partial<VersionDoc> = {}) => {
    const who = await trainee(version);
    return { ...who, assignment: await saveAssignment(db, who.version, { batchId: who.batchId, ...more }) };
  };

  test('hints: on a guided visit if the trainer left them on, in free practice, never on an independent one', async () => {
    const words = BATH.text.en?.hints ?? {};
    const cases: [visit: Partial<AssignmentDoc> | undefined, hints: (string | undefined)[]][] = [
      [{ mode: 'guided', hints: true }, [words.say_why_you_came, words.sit_down]],
      [{ mode: 'guided', hints: false }, [undefined, undefined]],
      [undefined, [words.say_why_you_came, words.sit_down]],
      // A list left on from before its mode was changed counts for nothing.
      [{ mode: 'independent', hints: true }, [undefined, undefined]],
    ];
    for (const [visit, [first, second]] of cases) {
      const who = await set(visit);
      const started = await start(who.phone, visit ? assigned(who.assignment) : free(who));
      const { id } = started.answer;
      const headers = deviceOf(started.answer);
      expect(started.answer.hint).toBe(first);
      expect((await get(who.phone, id, headers)).answer.hint).toBe(first);
      const said = { turnId: newId(), n: 0, text: 'Hello', input: 'text' };
      const { text: stream } = await who.phone.call('POST', `/attempts/${id}/turns`, said, headers);
      const { answer: again } = await get(who.phone, id, headers);
      expect(again).toMatchObject({ n: 1 });
      expect(again.hint).toBe(second);
      // The page hears the next one with his answer, and nobody finds one in the history later.
      if (second === undefined)
        for (const text of [stream, JSON.stringify(again)]) expect(text).not.toContain('"hint"');
      else expect(stream).toContain(`"hint":"${second}"`);
      expect(again.turns[0]).not.toHaveProperty('hint');
      const trainer = await staff(['trainer'], { centreId: who.centreId });
      await db
        .collection('batches')
        .updateOne({ _id: who.batchId as never }, { $set: { trainerIds: [trainer.userId] } });
      await step(who.phone, 'finish', id, headers);
      for (const [phone, status] of [
        [who.phone, 200],
        [trainer.phone, visit ? 200 : 404],
      ] as const) {
        const read = await get(phone, id);
        expect(read.status).toBe(status);
        expect(read.text).not.toContain('"hint"');
      }
    }
  });

  test('it has the mode and the exact version that were set, and belongs to the batch', async () => {
    const { phone, assignment, version, centreId, batchId, userId } = await set({ mode: 'independent' });
    await saveVersion(db, centreId, { scenarioId: version.scenarioId, n: 2 });
    const { status, answer } = await start(phone, assigned(assignment));
    expect([status, answer.kind, answer.mode]).toEqual([201, 'assigned', 'independent']);
    const doc = await saved(answer.id);
    expect(doc).toMatchObject({ versionId: version._id, batchId, openKey: `a:${assignment._id}:${userId}` });
    expect(result(await start(phone, assigned(assignment)))).toEqual([409, 'ATTEMPT_OPEN']);
  });

  test('ASSIGNMENT_CLOSED. The due date alone closes nothing, and a draft is not there yet', async () => {
    const { phone, assignment } = await set({ due: '2020-01-01' });
    const to = (status: string) => raw('assignments').updateOne({ _id: assignment._id }, { $set: { status } });
    await to('draft');
    expect(result(await start(phone, assigned(assignment)))).toEqual([404, 'NOT_FOUND']);
    await to('closed');
    expect(result(await start(phone, assigned(assignment)))).toEqual([409, 'ASSIGNMENT_CLOSED']);
    await to('open');
    expect((await start(phone, assigned(assignment))).status).toBe(201);
  });

  test('only for those it was set for: not for others of the batch, nor for a trainer who is a trainee elsewhere', async () => {
    const { phone, assignment, batchId, centreId, version, userId } = await set();
    const to = (recipients: string[]) =>
      raw('assignments').updateOne({ _id: assignment._id }, { $set: { recipients } });
    await to([newId()]);
    expect(result(await start(phone, assigned(assignment)))).toEqual([404, 'NOT_FOUND']);
    await to([userId]);
    expect((await start(phone, assigned(assignment))).status).toBe(201);
    const both = await staff(['trainer', 'trainee'], { centreId });
    const theirs = await batch(centreId, [both]);
    const own = await saveAssignment(db, version, { batchId: theirs });
    expect(result(await start(both.phone, assigned(own)))).toEqual([404, 'NOT_FOUND']);
    // Somebody who has left the batch.
    await raw('batches').updateOne({ _id: batchId }, { $set: { memberIds: [] } });
    expect(result(await start(phone, assigned(assignment)))).toEqual([404, 'NOT_FOUND']);
  });

  test('ATTEMPT_LIMIT counts what has a turn with words, and never a safety stop', async () => {
    const { phone, assignment, version, userId, centreId } = await set({ mode: 'independent', limit: 2 });
    const past = (more: Partial<AttemptDoc>) =>
      db.collection<AttemptDoc>('attempts').insertOne(
        attemptOf(version, {
          ...{ centreId, traineeId: userId, kind: 'assigned', assignmentId: assignment._id, status: 'completed' },
          ...{ n: 3, spokenTurns: 2, ...more },
        }),
      );
    await past({});
    // None of these counts: no words, a safety stop, another kind, another assignment, somebody else.
    await past({ spokenTurns: 0, status: 'abandoned' });
    await past({ status: 'stopped' });
    await past({ kind: 'branch' });
    await past({ assignmentId: newId() });
    await past({ traineeId: newId() });
    const asked = assigned(assignment);
    const { answer } = await start(phone, asked);
    expect(answer.code).toBeUndefined();
    await change(asked.id, { spokenTurns: 1 });
    await step(phone, 'abandon', asked.id, deviceOf(answer));
    expect(result(await start(phone, assigned(assignment)))).toEqual([409, 'ATTEMPT_LIMIT']);
    // One more try for this person alone.
    const exceptions = [{ traineeId: userId, limit: 3 }];
    await raw('assignments').updateOne({ _id: assignment._id }, { $set: { exceptions } });
    expect((await start(phone, assigned(assignment))).status).toBe(201);
  });

  test('a real emergency uses no try, and one can go in again at once', async () => {
    const { phone, assignment } = await set({ mode: 'independent', limit: 1 });
    const asked = assigned(assignment);
    const { answer } = await start(phone, asked);
    await change(asked.id, { spokenTurns: 1, n: 1 });
    const before = await saved(asked.id);
    await step(phone, 'stop', asked.id, deviceOf(answer));
    // Nothing says why: no field that was not there before.
    expect(Object.keys((await saved(asked.id)) ?? {}).filter((field) => !(field in (before ?? {})))).toEqual([]);
    const again = await start(phone, assigned(assignment));
    expect(again.status).toBe(201);
    // A visit that is over stays so, and its try stays used.
    const second = again.answer as Started;
    await change(second.id, { spokenTurns: 1, n: 1 });
    await step(phone, 'finish', second.id, deviceOf(second));
    expect(result(await step(phone, 'stop', second.id, deviceOf(second)))).toEqual([409, 'INVALID_STATE']);
    expect(result(await start(phone, assigned(assignment)))).toEqual([409, 'ATTEMPT_LIMIT']);
  });

  test('a guided visit has no limit', async () => {
    const { phone, assignment, version, userId, centreId } = await set({ limit: 1 });
    const own = { centreId, traineeId: userId, kind: 'assigned', assignmentId: assignment._id } as const;
    const past = attemptOf(version, { ...own, status: 'completed', spokenTurns: 5 });
    await db.collection<AttemptDoc>('attempts').insertOne(past);
    expect((await start(phone, assigned(assignment))).status).toBe(201);
  });

  test('PRACTICE_CLOSED while an independent visit of the same scenario is open, and only then', async () => {
    const who = await set({ mode: 'independent' });
    const to = (more: Record<string, unknown>) =>
      raw('assignments').updateOne({ _id: who.assignment._id }, { $set: more });
    expect(result(await start(who.phone, free(who)))).toEqual([409, 'PRACTICE_CLOSED']);
    const another = await saveVersion(db, who.centreId);
    expect((await start(who.phone, free({ version: another }))).status).toBe(201);
    await to({ recipients: [newId()] });
    const asked = free(who);
    const { status, answer } = await start(who.phone, asked);
    expect(status).toBe(201);
    await step(who.phone, 'abandon', asked.id, deviceOf(answer));
    await to({ recipients: [who.userId], mode: 'guided' });
    expect((await start(who.phone, free(who))).status).toBe(201);
  });

  test('SCENARIO_SUSPENDED, CLASS_CODE_INVALID, and a language that was not set', async () => {
    const paused = await set({}, { status: 'suspended' });
    expect(result(await start(paused.phone, assigned(paused.assignment)))).toEqual([409, 'SCENARIO_SUSPENDED']);
    const inside = await set();
    const begun = assigned(inside.assignment);
    expect((await start(inside.phone, begun)).status).toBe(201);
    await raw('scenarioVersions').updateOne({ _id: inside.version._id }, { $set: { status: 'suspended' } });
    expect(await start(inside.phone, assigned(inside.assignment))).toMatchObject({
      ...{ status: 409, answer: { code: 'ATTEMPT_OPEN', details: { attemptId: begun.id } } },
    });
    const watched = await set({ supervised: true });
    const code = { classCode: '123456' };
    expect(result(await start(watched.phone, assigned(watched.assignment)))).toEqual([409, 'CLASS_CODE_INVALID']);
    expect(result(await start(watched.phone, assigned(watched.assignment, code)))).toEqual([
      ...[409, 'CLASS_CODE_INVALID'],
    ]);
    const { phone, assignment } = await set();
    expect(result(await start(phone, assigned(assignment, { language: 'hi' })))).toEqual([400, 'VALIDATION_FAILED']);
  });

  test('CONSENT_REQUIRED names the consent that is missing, one after the other', async () => {
    const { phone, assignment } = await set({ camera: 'presence_photo' });
    for (const purpose of ['presence_check', 'start_photo']) {
      expect(await start(phone, assigned(assignment))).toMatchObject({
        status: 403,
        answer: { code: 'CONSENT_REQUIRED', details: { purpose } },
      });
      const { items } = (await phone.get('/me/consents')).answer;
      const { wordingVersion } = items.find((one: { purpose: string }) => one.purpose === purpose);
      const agreed = { purpose, wordingVersion, language: 'en' };
      expect((await phone.confirmed('me.giveConsent', '', agreed)).status).toBe(201);
    }
    const { status, answer } = await start(phone, assigned(assignment));
    expect(status).toBe(201);
    // Before the first turn it also wants the photo itself.
    expect((await saved(answer.id))?.needsPhoto).toBe(true);
  });
});

describe('trying a version out', () => {
  test('a new one ends the one before, of any version. A free visit is never touched', async () => {
    const { phone, centreId } = await staff(['trainer', 'trainee']);
    const [one, two] = [
      await saveVersion(db, centreId, { status: 'draft' }),
      await saveVersion(db, centreId, { status: 'published' }),
    ];
    const practice = await start(phone, free({ version: two }));
    const tried = async ({ _id }: VersionDoc) => {
      const { status, answer } = await start(phone, {
        ...{ id: newId(), kind: 'preview', versionId: _id },
        language: 'hi', // Not approved yet: that is what trying is for.
      });
      expect(status).toBe(201);
      return answer.id as string;
    };
    const ids = [await tried(one), await tried(one), await tried(two)];
    const states = await Promise.all(ids.map(async (id) => (await saved(id))?.status));
    expect(states).toEqual(['abandoned', 'abandoned', 'active']);
    expect(await attemptsOf({ openKey: { $exists: true }, kind: 'preview', centreId })).toHaveLength(1);
    expect((await saved(practice.answer.id))?.status).toBe('active');
  });

  test('begins as the draft is now, also if it was saved after the first look', async () => {
    const { phone: _, centreId, userId } = await staff(['trainer']);
    const version = await saveVersion(db, centreId, { status: 'draft' });
    const vars = BATH.vars.map((one) => ({ ...one, start: 9 }));
    const change = () =>
      raw('scenarioVersions').updateOne({ _id: version._id }, { $set: { content: { ...BATH, vars } } });
    let isFirst = true;
    const client = Object.create(database.client, {
      withSession: {
        value: async (work: (session: ClientSession) => Promise<unknown>) => {
          if (isFirst) await change();
          isFirst = false;
          return database.client.withSession(work);
        },
      },
    });
    const { start: begin } = createPractice({ client, db, identity });
    const caller = { userId, centreId, roles: ['trainer' as const] };
    const asked = { id: newId(), kind: 'preview' as const, language: 'en', versionId: version._id };
    const { mood } = await begin(caller, { id: newId(), antiForgery: '', language: 'en' }, asked);
    expect([mood, (await saved(asked.id))?.state.vars.trust]).toEqual([5, 9]);
  });

  test('INV-04 trying out a version that was once open to trainees writes nothing on it', async () => {
    const { phone, centreId } = await staff(['trainer']);
    for (const status of ['draft', 'in_review', 'approved', 'published', 'suspended', 'retired'] as const) {
      const version = await saveVersion(db, centreId, { status });
      const before = await raw('scenarioVersions').findOne({ _id: version._id });
      const asked = { id: newId(), kind: 'preview', language: 'en', versionId: version._id };
      expect((await start(phone, asked)).status).toBe(201);
      const after = await raw('scenarioVersions').findOne({ _id: version._id });
      const canStillChange = ['draft', 'in_review', 'approved'].includes(status);
      if (canStillChange) expect(after, status).toHaveProperty('openedPreview');
      else expect(after, status).toEqual(before);
    }
  });

  test('INV-09 when a draft is saved, its open previews are over, whoever started them, and nothing else is', async () => {
    const [trainer, reviewer] = [await staff(['trainer', 'trainee']), await staff(['reviewer'])];
    const { centreId } = trainer;
    const version = await saveVersion(db, centreId);
    const make = async (more: Partial<AttemptDoc> & { traineeId: string }) => {
      const doc = attemptOf(version, { centreId, openKey: `p:${newId()}`, kind: 'preview', ...more });
      await db.collection<AttemptDoc>('attempts').insertOne(doc);
      return doc._id;
    };
    const claim = { token: 'x', turnId: newId(), until: new Date(Date.now() + MINUTE), device: 1 };
    const ends = [
      await make({ traineeId: trainer.userId, claim }),
      await make({ traineeId: reviewer.userId, status: 'paused' }),
    ];
    const stays = [
      await make({ traineeId: trainer.userId, kind: 'free' }),
      await make({ traineeId: trainer.userId, versionId: newId() }),
      await make({ traineeId: trainer.userId, centreId: newId() }),
    ];
    const over = attemptOf(version, { centreId, traineeId: trainer.userId, kind: 'preview', status: 'completed' });
    await db.collection<AttemptDoc>('attempts').insertOne(over);
    const { endPreviews } = createPractice({ ...database, identity });
    const caller = { userId: trainer.userId, centreId, roles: ['trainer' as const] };
    expect(await together(database.client, (session) => endPreviews(caller, version._id, session))).toBe(2);
    for (const id of ends) {
      const doc = await saved(id);
      expect(doc?.status).toBe('abandoned');
      expect(doc).not.toHaveProperty('openKey');
      expect(doc).not.toHaveProperty('claim');
    }
    for (const id of stays) expect((await saved(id))?.status).toBe('active');
    expect((await saved(over._id))?.status).toBe('completed');
    // It belongs to the change that needs it: if that is not saved, this is not either.
    const again = await make({ traineeId: trainer.userId });
    const fails = together(database.client, async (session) => {
      await endPreviews(caller, version._id, session);
      throw new Error('The draft was not saved');
    });
    await expect(fails).rejects.toThrow('not saved');
    expect((await saved(again))?.status).toBe('active');
  });

  test('a draft that cannot be played yet says so', async () => {
    const { phone, centreId } = await staff(['trainer']);
    const { stages, ...rest } = BATH;
    const broken = [
      { ...rest, stages: [] },
      { ...rest, stages: stages.map(({ cue: _, ...stage }) => stage) },
      { ...rest, stages: stages.slice(0, 1) }, // Rules go to a stage that is gone.
    ];
    for (const content of broken) {
      const { _id: versionId } = await saveVersion(db, centreId, { status: 'draft', content });
      expect(await start(phone, { id: newId(), kind: 'preview', language: 'en', versionId })).toMatchObject({
        status: 400,
        answer: { details: { fields: [{ field: 'versionId', problem: 'not_complete' }] } },
      });
    }
  });
});

describe('INV-22: guests', () => {
  test('a new demo ends the one before of the same visit, and never that of another guest', async () => {
    const { version, centreId, userId } = await trainee();
    // How many there may be in a day is for the tests of the demo itself.
    const { start: begin } = createPractice({ ...database, identity: { ...identity, countVisit: async () => {} } });
    const guest = (guestVisit: string) => {
      const session = { userId, centreId, roles: ['trainee' as const], guestVisit };
      const signIn = { id: guestVisit, antiForgery: '', language: 'en' as const };
      const asked = { kind: 'demo' as const, language: 'en', scenarioId: version.scenarioId };
      return async () => (await begin(session, signIn, { id: newId(), ...asked })).id;
    };
    const [asha, ravi] = [guest(newId()), guest(newId())];
    const [first, other, second] = [await asha(), await ravi(), await asha()];
    const states = await Promise.all([first, other, second].map(async (id) => (await saved(id))?.status));
    expect(states).toEqual(['abandoned', 'active', 'active']);
  });
});

describe('the table of SDD 5.3', () => {
  const ALL = ['active', 'paused', 'completed', 'debriefed', 'reviewed', 'abandoned', 'stopped'] as const;
  /** What each step makes of each status. Missing: INVALID_STATE. */
  const TABLE: Record<StepName, Partial<Record<(typeof ALL)[number], string>>> = {
    pause: { active: 'paused', paused: 'paused' },
    stop: { active: 'stopped', paused: 'stopped', stopped: 'stopped' },
    resume: { paused: 'active', active: 'active' },
    finish: { active: 'completed' },
    abandon: { active: 'abandoned', paused: 'abandoned' },
  };
  let one: Awaited<ReturnType<typeof visiting>>;
  beforeAll(async () => {
    one = await visiting();
  });

  test.for(STEPS.flatMap((name) => ALL.map((status) => [name, status] as const)))(
    '%s when it is %s',
    async ([name, status]) => {
      const openKey = `f:${one.version.scenarioId}:${one.userId}`;
      await change(one.visit.id, { status, openKey, lastTurnAt: now() });
      // Whatever stopped it has taken the key away as well.
      if (status === 'stopped') await raw('attempts').updateOne({ _id: one.visit.id }, { $unset: { openKey: '' } });
      const { status: http, answer } = await one.does(name);
      const to = TABLE[name][status];
      if (to === undefined) {
        expect([http, answer.code, answer.details]).toEqual([409, 'INVALID_STATE', { status }]);
        expect((await saved(one.visit.id))?.status).toBe(status);
        return;
      }
      expect([http, answer.status]).toEqual([200, to]);
      const doc = await saved(one.visit.id);
      expect(doc?.status).toBe(to);
      expect(doc?.openKey).toBe(to === 'active' || to === 'paused' ? openKey : undefined);
    },
  );

  test('INV-21: idle for 30 minutes is paused, and resuming starts them again', async () => {
    later(0);
    const { phone, visit, device, does } = await visiting();
    const status = async () => (await get(phone, visit.id, device)).answer.status;
    later(30 * MINUTE - 1);
    expect(await status()).toBe('active');
    later(30 * MINUTE);
    expect(await status()).toBe('paused');
    expect(await does('finish')).toMatchObject({ status: 409, answer: { details: { status: 'paused' } } });
    expect((await does('resume')).answer.status).toBe('active');
    later(60 * MINUTE - 1);
    expect(await status()).toBe('active');
    expect((await does('finish')).answer.status).toBe('completed');
  });

  test('INV-21: after 7 days it is abandoned: nothing brings it back, and it can be read anywhere', async () => {
    later(0);
    const { phone, visit, does, login } = await visiting();
    later(7 * DAY);
    await phone.signIn(login);
    for (const name of STEPS)
      expect(await does(name)).toMatchObject({ status: 409, answer: { details: { status: 'abandoned' } } });
    expect((await get(phone, visit.id)).answer).toMatchObject({ status: 'abandoned', turns: [] });
  });

  test('TURN_IN_PROGRESS: pausing and finishing wait for a turn. Giving up throws it away', async () => {
    const { visit, does } = await visiting();
    const claim = { token: 'x', turnId: newId(), until: new Date(Date.now() + MINUTE), device: 1 };
    await change(visit.id, { claim });
    for (const name of ['pause', 'finish'] as const)
      expect(result(await does(name))).toEqual([409, 'TURN_IN_PROGRESS']);
    expect((await does('abandon')).answer.status).toBe('abandoned');
    expect(await saved(visit.id)).not.toHaveProperty('claim');
  });

  test('a real emergency waits for no turn, also during a break, and that turn is not saved any more', async () => {
    for (const status of ['active', 'paused']) {
      const { visit, does, phone, device } = await visiting();
      const claim = { token: 'x', turnId: newId(), until: new Date(Date.now() + MINUTE), device: 1 };
      await change(visit.id, { claim, status });
      const { status: http, answer } = await does('stop');
      expect([http, answer.status]).toEqual([200, 'stopped']);
      const doc = await saved(visit.id);
      expect(doc).not.toHaveProperty('claim');
      expect(doc).not.toHaveProperty('openKey');
      // Asked again, because the answer got lost: the same answer, and nothing changes.
      expect(await does('stop')).toMatchObject({ status: 200, answer });
      expect(await saved(visit.id)).toEqual(doc);
      expect((await get(phone, visit.id, device)).answer).toMatchObject({ status: 'stopped', turns: [] });
    }
  });

  test('a claim that ran out blocks nothing, and cannot be used after a pause', async () => {
    const { visit, does } = await visiting();
    await change(visit.id, { claim: { token: 'x', turnId: newId(), until: new Date(Date.now() - 1), device: 1 } });
    expect((await does('pause')).answer.status).toBe('paused');
    expect(await saved(visit.id)).not.toHaveProperty('claim');
  });

  test('what happens between the look and the write counts: a turn that begins, or another device', async () => {
    const claim = { token: 'x', turnId: newId(), until: new Date(Date.now() + MINUTE), device: 1 };
    for (const [meanwhile, code] of [
      [{ claim }, 'TURN_IN_PROGRESS'],
      [{ 'device.no': 2, 'device.hash': 'another' }, 'DEVICE_MOVED'],
    ] as const) {
      const { visit, userId, centreId } = await visiting();
      const late = createAttempts(justBefore(() => change(visit.id, meanwhile)));
      const session = { userId, centreId, roles: ['trainee' as const] };
      const device = { key: visit.deviceKey, no: visit.deviceNo };
      await expect(late.finish(session, visit.id, device)).rejects.toMatchObject({ code });
      expect((await saved(visit.id))?.status).toBe('active');
    }
  });

  test('of finishing and giving up at the same moment, one happens and the other hears why not', async () => {
    for (let i = 0; i < 10; i++) {
      const { visit, does } = await visiting();
      const answers = await Promise.all([does('finish'), does('abandon')]);
      const won = answers.filter(({ status }) => status === 200);
      expect(won).toHaveLength(1);
      expect((await saved(visit.id))?.status).toBe(won[0]?.answer.status);
      expect(answers.find(({ status }) => status !== 200)?.answer).toMatchObject({
        code: 'INVALID_STATE',
        details: { status: won[0]?.answer.status },
      });
    }
  });
});

describe('INV-07: the active device', () => {
  test('DEVICE_MOVED without the key, with a wrong one, or with an old number. Nothing changes', async () => {
    const { visit, does, device } = await visiting();
    const wrong = [
      {},
      { 'x-device-key': device['x-device-key'] },
      { ...device, 'x-device-key': 'a'.repeat(64) },
      { ...device, 'x-device-no': '2' },
      { ...device, 'x-device-no': '0' },
    ];
    const before = await saved(visit.id);
    for (const headers of wrong)
      for (const name of STEPS)
        expect(result(await does(name, headers as typeof device))).toEqual([409, 'DEVICE_MOVED']);
    expect(await saved(visit.id)).toEqual(before);
  });

  test('any other device gets the title and the time, while it is open. Afterwards everything', async () => {
    const { phone, visit, device, does, login } = await visiting();
    const other = newVisitor();
    await other.signIn(login);
    const stub = { id: visit.id, title: BATH.text.en?.title, startedAt: expect.any(String), elsewhere: true };
    expect((await get(other, visit.id)).answer).toEqual(stub);
    // The same sign-in, without its key: its tab was closed.
    const own = { ...stub, sameBrowser: true };
    expect((await get(phone, visit.id)).answer).toEqual(own);
    // Sending something is not enough: it has to be the right key, with the number of today.
    for (const wrong of [{ 'x-device-key': 'a'.repeat(64) }, { 'x-device-no': '2' }])
      expect((await get(phone, visit.id, { ...device, ...wrong })).answer).toEqual(own);
    await does('pause');
    expect((await get(other, visit.id)).answer).toEqual(stub);
    expect((await get(phone, visit.id, device)).answer).toMatchObject({ status: 'paused', cue: 'wary' });
    await does('abandon');
    expect((await get(other, visit.id)).answer).toMatchObject({ status: 'abandoned', turns: [] });
  });
});

test('somebody else’s attempt does not exist, also for the trainer of the batch while it is not shared', async () => {
  const { visit, device, centreId, batchId } = await visiting();
  const trainer = await staff(['trainer'], { centreId });
  await raw('batches').updateOne({ _id: batchId }, { $set: { trainerIds: [trainer.userId] } });
  const classmate = await person({ centreId });
  const phone = newVisitor();
  await phone.signIn(classmate.login);
  for (const who of [trainer.phone, phone]) {
    expect(result(await get(who, visit.id, device))).toEqual([404, 'NOT_FOUND']);
    for (const name of STEPS) expect(result(await step(who, name, visit.id, device))).toEqual([404, 'NOT_FOUND']);
    expect((await who.get('/attempts')).answer.items).toEqual([]);
  }
});

test('the garland is shown only after the visit, because it would give hints (SDD 12.7)', async () => {
  const { phone, visit, does, device } = await visiting();
  await change(visit.id, { garland: ['bloom', 'knot'], n: 2 });
  const garland = async () => (await phone.get('/attempts')).answer.items[0].garland;
  const inVisit = async () => (await get(phone, visit.id, device)).answer.garland;
  expect([await garland(), await inVisit()]).toEqual([[], undefined]);
  await does('pause');
  expect([await garland(), await inVisit()]).toEqual([[], undefined]);
  await does('abandon');
  expect([await garland(), await inVisit()]).toEqual([
    ['bloom', 'knot'],
    ['bloom', 'knot'],
  ]);
});

test('the list: one’s own, the newest first, by kind, scenario and what each is now', async () => {
  later(0);
  const { phone, version, visit, does, centreId } = await visiting();
  await does('finish');
  later(1000);
  const { answer: second } = await start(phone, free({ version }));
  later(2000);
  const another = await saveVersion(db, centreId);
  const { answer: third } = await start(phone, free({ version: another }));
  const ids = async (query = '') =>
    (await phone.get(`/attempts${query}`)).answer.items.map((one: { id: string }) => one.id);
  const { items } = (await phone.get('/attempts')).answer;
  expect(items).toHaveLength(3);
  expect(items[2]).toEqual({
    ...{ id: visit.id, kind: 'free', title: BATH.text.en?.title, status: 'completed', started: START.toISOString() },
    ...{ garland: [], reviewed: false, shared: false },
  });
  expect(await ids(`?scenarioId=${another.scenarioId}`)).toEqual([third.id]);
  expect(await ids('?status=completed')).toEqual([visit.id]);
  expect((await ids('?status=active')).sort()).toEqual([second.id, third.id].sort());
  expect(await ids('?kind=preview')).toEqual([]);
  later(31 * MINUTE);
  expect((await ids('?status=paused')).sort()).toEqual([second.id, third.id].sort());
  expect(await ids('?status=active')).toEqual([]);
  const { items: page, next } = (await phone.get('/attempts?limit=2')).answer;
  expect(page).toHaveLength(2);
  expect((await phone.get(`/attempts?limit=2&cursor=${next}`)).answer.items).toHaveLength(1);
});
