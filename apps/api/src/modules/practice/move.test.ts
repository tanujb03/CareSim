import type { Db } from 'mongodb';
import { afterAll, afterEach, describe, expect, test } from 'vitest';
import { setNow } from '../../clock.ts';
import type { AssignmentDoc, AttemptDoc, SignalDoc, TurnDoc } from '../../data/collections.ts';
import { migrate } from '../../data/migrations.ts';
import { createHandlers } from '../../handlers.ts';
import type { AuditOfCall } from '../../http/router.ts';
import { newId } from '../../ids.ts';
import { centreTools, result } from '../../test/centre.ts';
import { PASSWORD, type Phone, PIN, signInServer } from '../../test/people.ts';
import { saveAssignment, saveVersion } from '../../test/practice.ts';
import { testDatabase, testServer } from '../../test/server.ts';
import { type Minds, standIn } from './minds.ts';
import { createMove } from './move.ts';
import { createTurn, TURN_TIMES } from './turn.ts';

const database = await testDatabase();
const { db } = database;
await migrate(db);
const { server, person, identity } = await signInServer(database);
const { newVisitor, batch } = centreTools({ db, server, person });
afterEach(() => setNow());
afterAll(async () => {
  await server.close();
  await database.close();
});

const MINUTE = 60_000;
const START = new Date();
const later = (ms: number) => setNow(new Date(START.getTime() + ms));
const attempts = (at: Db = db) => at.collection<AttemptDoc>('attempts');
const change = (id: string, to: Partial<AttemptDoc>) => attempts().updateOne({ _id: id }, { $set: to });
const saved = async (id: string) => (await attempts().findOne({ _id: id })) as AttemptDoc;
const signalsOf = (attemptId: string) => db.collection<SignalDoc>('signals').find({ attemptId }).toArray();
const recordsOf = (id: string) => db.collection('audit').find({ action: 'attempts.move', 'target.id': id }).toArray();

const turnsOf = async (attemptId: string) =>
  (await db.collection<TurnDoc>('turns').find({ attemptId }).sort({ n: 1 }).toArray()).map(({ n }) => n);

type Key = { deviceKey: string; deviceNo: number };
const headersOf = ({ deviceKey, deviceNo }: Key) => ({ 'x-device-key': deviceKey, 'x-device-no': String(deviceNo) });
const beat = (phone: Phone, id: string, key?: Key) =>
  phone.post(`/attempts/${id}/heartbeat`, { visible: true }, key ? headersOf(key) : {});
const move = (phone: Phone, id: string, { secret = PIN, reason = 'battery' } = {}) =>
  phone.post(`/attempts/${id}/device`, { secret, reason });

const speak = async (phone: Phone, id: string, key: Key, n: number, turnId = newId()) => {
  const body = { turnId, n, text: 'asked permission', input: 'text' };
  return (await phone.call('POST', `/attempts/${id}/turns`, body, headersOf(key))).status;
};

/** A trainee who has begun a visit on one phone, and is signed in on another. */
async function visiting(set: Partial<AssignmentDoc> = {}, isFree = false) {
  const who = await person();
  const batchId = await batch(who.centreId, [], [who]);
  const version = await saveVersion(db, who.centreId);
  const { _id: assignmentId } = await saveAssignment(db, version, { batchId, ...set });
  const another = async () => {
    const phone = newVisitor();
    await phone.signIn(who.login);
    return phone;
  };
  const [first, second] = [await another(), await another()];
  const asked = isFree ? { kind: 'free', scenarioId: version.scenarioId } : { kind: 'assigned', assignmentId };
  const { status, answer } = await first.post('/attempts', { id: newId(), language: 'en', ...asked });
  expect(status).toBe(201);
  const key: Key & { id: string } = answer;
  return { ...who, first, second, another, id: key.id, key };
}

/** The first phone says something, and he is still listening until `go`. */
async function listening({ userId, centreId, id, key }: Awaited<ReturnType<typeof visiting>>) {
  const until = Promise.withResolvers<void>();
  const began = Promise.withResolvers<void>();
  const minds: Minds = {
    ...standIn(),
    listen: async (...asked) => {
      began.resolve();
      await until.promise;
      return standIn().listen(...asked);
    },
  };
  const { take } = createTurn({ ...database, identity, minds });
  const nobody = { accepted: () => undefined, cue: () => undefined, reply: () => undefined };
  const turnId = newId();
  const turn = take(
    { userId, centreId, roles: ['trainee' as const] },
    id,
    { key: key.deviceKey, no: key.deviceNo },
    { turnId, n: 0, text: 'asked permission', input: 'text' },
    nobody,
  );
  turn.catch(() => undefined);
  await began.promise;
  expect((await saved(id)).claim).toBeDefined();
  return { turn, turnId, go: until.resolve };
}

describe('INV-07: moving a visit to another device', () => {
  test('the new one goes on where the old one was, and the old one can do nothing more', async () => {
    const { first, second, id, key } = await visiting();
    expect(await speak(first, id, key, 0)).toBe(200);
    later(MINUTE);
    const { status, answer } = await move(second, id);
    expect(status).toBe(200);
    expect(answer).toMatchObject({ id, status: 'active', n: 1, deviceNo: 2, turns: [{ n: 1 }], scene: {} });
    expect(answer.deviceKey).toMatch(/^[0-9a-f]{64}$/);
    expect(answer.deviceKey).not.toBe(key.deviceKey);

    const at = new Date(START.getTime() + MINUTE).toISOString();
    const headers = headersOf(key);
    const turn = { turnId: newId(), n: 1, text: 'Hello', input: 'text' };
    for (const refused of [
      await beat(first, id, key),
      await first.post(`/attempts/${id}/turns`, turn, headers),
      await first.post(`/attempts/${id}/pause`, { break: false }, headers),
      await first.post(`/attempts/${id}/resume`, undefined, headers),
      await first.confirmed('attempts.finish', id, undefined, headers),
      await first.confirmed('attempts.abandon', id, undefined, headers),
      await first.call('GET', `/attempts/${id}/turns/${turn.turnId}`, undefined, headers),
      // The number alone, or the key alone, is not enough.
      await beat(first, id, { ...key, deviceNo: 2 }),
      await beat(first, id, { ...answer, deviceNo: 1 }),
      await beat(first, id),
    ]) {
      expect(result(refused)).toEqual([409, 'DEVICE_MOVED']);
      expect(refused.answer.details).toEqual({ at });
    }
    expect(await speak(second, id, answer, 1)).toBe(200);
    expect((await saved(id)).n).toBe(2);
  });

  test('a visit that stopped at a real emergency is only "stopped" for every device, and never says why', async () => {
    const { first, second, another, id, key } = await visiting();
    const moved = await move(second, id);
    const turn = { turnId: newId(), n: 0, text: 'Wait. I can’t breathe', input: 'text' };
    expect((await second.post(`/attempts/${id}/turns`, turn, headersOf(moved.answer))).status).toBe(200);
    expect(await saved(id)).toMatchObject({ status: 'stopped', n: 1 });
    const third = await another();
    const [own, old, stranger, back, list] = [
      await beat(second, id, moved.answer),
      await beat(first, id, key),
      await beat(third, id),
      await move(first, id),
      await third.get('/attempts'),
    ];
    expect(own.answer).toEqual({ status: 'stopped', n: 1 });
    for (const refused of [old, stranger]) expect(result(refused)).toEqual([409, 'DEVICE_MOVED']);
    expect(result(back)).toEqual([409, 'INVALID_STATE']);
    expect(back.answer.details).toEqual({ status: 'stopped' });
    expect(list.answer.items).toMatchObject([{ id, status: 'stopped' }]);
    for (const { answer } of [own, old, stranger, back, list])
      expect(JSON.stringify(answer)).not.toMatch(/emergency|wordsNotKept|\b112\b|breathe/i);
  });

  test('two devices ask together, twenty times: one has it, the other is told', { timeout: 60_000 }, async () => {
    for (let i = 0; i < 20; i++) {
      const { first, second, another, id, key } = await visiting();
      const phones = [second, await another()];
      const answers = await Promise.all(phones.map((phone) => move(phone, id)));
      const { device } = await saved(id);
      const beats = await Promise.all(
        answers.map(async ({ status, answer }, j) =>
          status === 200 ? result(await beat(phones[j] as Phone, id, answer)) : [status, answer.code],
        ),
      );
      expect(beats.toSorted()).toEqual([
        [200, undefined],
        [409, 'DEVICE_MOVED'],
      ]);
      expect(result(await beat(first, id, key))).toEqual([409, 'DEVICE_MOVED']);
      // As many moves as were answered with a key, and nobody took the number of another.
      expect(device.no).toBe(1 + answers.filter(({ status }) => status === 200).length);
      expect(await recordsOf(id)).toHaveLength(device.no - 1);
    }
  });

  test('another device was faster, after this one was asked for the PIN: DEVICE_MOVED, and a second press moves it', async () => {
    const { userId, centreId, second, another, id } = await visiting();
    const third = await another();
    const proveSecret: typeof identity.proveSecret = async (...asked) => {
      await identity.proveSecret(...asked);
      expect((await move(second, id)).status).toBe(200);
    };
    const slow = createMove({ ...database, identity: { ...identity, proveSecret } });
    const audit: AuditOfCall = { record: async () => undefined, nothingChanged: () => undefined };
    const caller = { userId, centreId, roles: ['trainee' as const] };
    const signIn = { id: newId(), antiForgery: '', language: 'en' as const };
    const asked = slow(caller, signIn, id, { secret: PIN, reason: 'other' }, audit);
    await expect(asked).rejects.toMatchObject({ code: 'DEVICE_MOVED', details: { at: expect.any(String) } });
    expect((await saved(id)).device.no).toBe(2);
    expect((await move(third, id)).answer.deviceNo).toBe(3);
  });

  test('a turn that is under way on the old device is never saved, and the new one can say it again', async () => {
    const visit = await visiting();
    const { second, id } = visit;
    const { turn: lost, turnId, go } = await listening(visit);
    const { answer } = await move(second, id);
    expect((await saved(id)).claim).toBeUndefined();
    // It could have gone badly, and a move undoes it. So whoever reads Activity sees when it was.
    expect((await recordsOf(id))[0]?.after).toEqual({ how: 'moved', reason: 'battery', device: 2, duringTurn: true });
    // The new device need not wait for the old one's minute to pass.
    expect(await speak(second, id, answer, 0, turnId)).toBe(200);
    go();
    await expect(lost).rejects.toMatchObject({ code: 'TURN_LOST' });
    expect(await turnsOf(id)).toEqual([1]);
  });

  test('a closed tab undoes nothing: the turn is saved once, and only the new key goes on after it', async () => {
    const visit = await visiting();
    const { first, id, key } = visit;
    const { turn, turnId, go } = await listening(visit);
    const { answer } = await move(first, id, { reason: 'closed_tab' });
    expect(answer).toMatchObject({ deviceNo: 2, n: 0 });
    expect((await saved(id)).claim).toMatchObject({ turnId });
    // Pressed twice, or the answer was lost: his answer that is on its way is no reason for another key.
    expect((await move(first, id)).answer.deviceKey).toBe(answer.deviceKey);
    const say = (as: Key, n: number) =>
      first.post(`/attempts/${id}/turns`, { turnId: newId(), n, text: 'Hello', input: 'text' }, headersOf(as));
    expect(result(await say(key, 0))).toEqual([409, 'DEVICE_MOVED']);
    expect(result(await say(answer, 0))).toEqual([409, 'TURN_IN_PROGRESS']);
    go();
    await turn;
    expect(result(await beat(first, id, key))).toEqual([409, 'DEVICE_MOVED']);
    expect((await beat(first, id, answer)).answer).toMatchObject({ status: 'active', n: 1 });
    expect((await first.call('GET', `/attempts/${id}`, undefined, headersOf(answer))).answer.turns).toHaveLength(1);
    expect((await say(answer, 1)).status).toBe(200);
    expect(await turnsOf(id)).toEqual([1, 2]);
    expect((await recordsOf(id)).map(({ after }) => after)).toEqual([
      { how: 'reopened', reason: 'closed_tab', device: 2 },
    ]);
    expect(await signalsOf(id)).toEqual([]);
  });

  test('if that turn never comes back, the reopened tab waits no longer than its minute', async () => {
    const visit = await visiting();
    const { first, id } = visit;
    const { turn: lost, go } = await listening(visit);
    const { answer } = await move(first, id, { reason: 'closed_tab' });
    const until = (await saved(id)).claim?.until.getTime() ?? 0;
    expect(until - Date.now()).toBeLessThanOrEqual(TURN_TIMES.claim);
    setNow(new Date(until - 1));
    expect(await speak(first, id, answer, 0)).toBe(409);
    setNow(new Date(until));
    expect(await speak(first, id, answer, 0)).toBe(200);
    go();
    await expect(lost).rejects.toMatchObject({ code: 'TURN_LOST' });
    expect(await turnsOf(id)).toEqual([1]);
  });

  test('what any other device is told holds not one word of the visit, nor how far it is', async () => {
    const { first, second, id, key } = await visiting({ mode: 'independent' });
    for (const n of [0, 1, 2]) expect(await speak(first, id, key, n)).toBe(200);
    const doc = await saved(id);
    const turns = await db.collection<TurnDoc>('turns').find({ attemptId: id }).toArray();
    const { answer: whole } = await first.call('GET', `/attempts/${id}`, undefined, headersOf(key));
    const words = new Set<string>();
    JSON.stringify([whole, turns, doc.state], (name, value) => {
      if (typeof value === 'string' && value.length > 2 && !['id', '_id'].includes(name)) words.add(value);
      return value;
    });
    // Enough was looked for: what was said, his answers, his body and what the rules saw.
    for (const known of ['asked permission', turns[0]?.reply?.text, turns[0]?.cue, 'asked_permission'])
      expect(words).toContain(known);
    for (const [phone, headers] of [
      [second, {}],
      [first, {}],
      [second, headersOf({ ...key, deviceNo: 2 })],
    ] as const) {
      // `text` is the answer as it came, before anybody reads it.
      const { answer, text } = await phone.call('GET', `/attempts/${id}`, undefined, headers);
      const own = phone === first ? { sameBrowser: true } : {};
      expect(answer).toEqual({ id, title: expect.any(String), startedAt: expect.any(String), elsewhere: true, ...own });
      // Whose visit it is stands in the title, which may be told.
      const raw = text
        .replaceAll(id, '')
        .replaceAll(doc.centreId, '')
        .replace(doc.title.en ?? '', '');
      expect([...words].filter((one) => raw.includes(one))).toEqual([]);
    }
    // And once it has moved, the first one hears no more than when. It is not the last browser any more.
    expect((await move(second, id)).status).toBe(200);
    expect((await first.get(`/attempts/${id}`)).answer).not.toHaveProperty('sameBrowser');
    const refused = await first.post(
      `/attempts/${id}/turns`,
      { turnId: newId(), n: 3, text: 'Hello', input: 'text' },
      headersOf(key),
    );
    expect([...words].filter((one) => refused.text.includes(one))).toEqual([]);
  });

  test('back and forth, five times: only the last one works, and a paused visit stays paused', async () => {
    const { first, second, id, key } = await visiting();
    expect((await first.post(`/attempts/${id}/pause`, { break: true }, headersOf(key))).status).toBe(200);
    const keys = [{ phone: first, key }];
    for (let i = 0; i < 5; i++) {
      const phone = i % 2 === 0 ? second : first;
      const { status, answer } = await move(phone, id);
      expect([status, answer.status, answer.deviceNo]).toEqual([200, 'paused', i + 2]);
      keys.push({ phone, key: answer });
    }
    const states = await Promise.all(keys.map(async (one) => (await beat(one.phone, id, one.key)).status));
    expect(states).toEqual([409, 409, 409, 409, 409, 200]);
  });
});

describe('the PIN or password again', () => {
  test('a wrong one moves nothing, counts, and locks this sign-in only', async () => {
    const { first, second, another, id, key } = await visiting();
    for (let left = 4; left >= 0; left--) {
      const { status, answer } = await move(second, id, { secret: '000000' });
      expect([status, answer.code, answer.details]).toEqual([401, 'BAD_CREDENTIALS', { triesLeft: left }]);
    }
    const locked = await move(second, id);
    expect(result(locked)).toEqual([429, 'SIGN_IN_LOCKED']);
    expect(locked.answer.details.until).toEqual(expect.any(String));
    expect((await beat(first, id, key)).status).toBe(200);
    expect(await recordsOf(id)).toEqual([]);
    expect((await move(await another(), id)).status).toBe(200);
  });

  test('somebody with an email gives their password', async () => {
    const who = await person({ login: `${newId()}@example.org`, secret: PASSWORD });
    const version = await saveVersion(db, who.centreId);
    const [first, second] = [newVisitor(), newVisitor()];
    for (const phone of [first, second]) await phone.signIn(who.login, PASSWORD);
    const asked = { id: newId(), kind: 'free', language: 'en', scenarioId: version.scenarioId };
    expect((await first.post('/attempts', asked)).status).toBe(201);
    expect(result(await move(second, asked.id, { secret: PIN }))).toEqual([401, 'BAD_CREDENTIALS']);
    expect((await move(second, asked.id, { secret: PASSWORD })).status).toBe(200);
  });
});

describe('what is recorded', () => {
  test('another device is a move and a signal, also when it says that a tab was closed', async () => {
    for (const reason of ['battery', 'closed_tab']) {
      const { second, id, userId, centreId } = await visiting({ mode: 'independent' });
      expect((await move(second, id, { reason })).status).toBe(200);
      const signal = { attemptId: id, centreId, kind: 'device_move', count: 1, turn: 0, at: expect.any(Date), reason };
      const signals = await signalsOf(id);
      expect(signals).toHaveLength(1);
      expect(signals).toMatchObject([signal]);
      const [record, ...more] = await recordsOf(id);
      expect(more).toEqual([]);
      // Neither the kind of visit nor the scenario: Activity tells nobody what somebody practises.
      expect(record).toEqual({
        ...{ _id: expect.any(String), centreId, actorId: userId, createdAt: expect.any(Date), byCopilot: false },
        ...{ action: 'attempts.move', target: { kind: 'attempt', id }, after: { how: 'moved', reason, device: 2 } },
      });
    }
  });

  test('the same sign-in only opened its tab again, whatever reason it sends: no signal', async () => {
    for (const reason of ['closed_tab', 'battery']) {
      const { first, id, key } = await visiting();
      const { status, answer } = await move(first, id, { reason });
      expect([status, answer.deviceNo]).toEqual([200, 2]);
      expect(await signalsOf(id)).toEqual([]);
      expect(await recordsOf(id)).toMatchObject([{ after: { how: 'reopened', reason, device: 2 } }]);
      expect(result(await beat(first, id, key))).toEqual([409, 'DEVICE_MOVED']);
    }
  });

  test('back to the device it began on is a move too', async () => {
    const { first, second, id } = await visiting();
    await move(second, id);
    await move(first, id);
    expect((await recordsOf(id)).map(({ after }) => after.how)).toEqual(['moved', 'moved']);
    expect(await signalsOf(id)).toHaveLength(2);
  });

  test('free practice records no signal', async () => {
    const { second, id } = await visiting({}, true);
    expect((await move(second, id)).status).toBe(200);
    expect(await signalsOf(id)).toEqual([]);
    expect(await recordsOf(id)).toHaveLength(1);
  });

  test('no key and no PIN in the database or a log', async () => {
    const { second, id } = await visiting();
    const { answer } = await move(second, id);
    const everything = JSON.stringify([await saved(id), await signalsOf(id), await recordsOf(id), server.lines]);
    expect(everything).not.toContain(answer.deviceKey);
    expect(JSON.stringify(await recordsOf(id))).not.toContain(PIN);
  });
});

describe('the same request sent twice', () => {
  test('gives the same key again, also at once, and counts as one move', async () => {
    const { second, id } = await visiting();
    const both = await Promise.all([move(second, id), move(second, id)]);
    const third = await move(second, id);
    expect([...both, third].map(({ status, answer }) => [status, answer.deviceNo])).toEqual([
      [200, 2],
      [200, 2],
      [200, 2],
    ]);
    expect(new Set([...both, third].map(({ answer }) => answer.deviceKey)).size).toBe(1);
    expect(await recordsOf(id)).toHaveLength(1);
    expect(await signalsOf(id)).toHaveLength(1);
  });

  test('later, or after a turn, it is a new one', async () => {
    const { second, id } = await visiting();
    const { answer } = await move(second, id);
    expect(await speak(second, id, answer, 0)).toBe(200);
    expect((await move(second, id)).answer.deviceNo).toBe(3);
    later(3 * MINUTE);
    expect((await move(second, id)).answer.deviceNo).toBe(4);
  });

  test('while its own first turn is under way it is a new one too, and that turn is still saved', async () => {
    const { second, id } = await visiting();
    await move(second, id);
    await change(id, { claim: { token: 'token', turnId: newId(), until: new Date(Date.now() + MINUTE), device: 2 } });
    expect((await move(second, id)).answer.deviceNo).toBe(3);
    expect((await saved(id)).claim).toBeDefined();
  });

  test('a turn was saved at the very moment of the move: it goes on after that turn, and is still the same request', async () => {
    const { userId, centreId, first, id, key } = await visiting();
    const slowly: typeof database.client.withSession = async (...asked: [never]) => {
      if ((await saved(id)).n === 0) expect(await speak(first, id, key, 0)).toBe(200);
      return database.client.withSession(...asked);
    };
    const client: typeof database.client = Object.create(database.client, { withSession: { value: slowly } });
    const slow = createMove({ db, client, identity });
    const caller = { userId, centreId, roles: ['trainee' as const] };
    const signIn = { id: newId(), antiForgery: '', language: 'en' as const };
    const audit: AuditOfCall = { record: async () => undefined, nothingChanged: () => undefined };
    const one = await slow(caller, signIn, id, { secret: PIN, reason: 'other' }, audit);
    expect(one).toMatchObject({ n: 1, deviceNo: 2, turns: [{ n: 1 }] });
    expect((await saved(id)).device.turn).toBe(1);
    expect(await slow(caller, signIn, id, { secret: PIN, reason: 'other' }, audit)).toEqual(one);
  });
});

describe('who and when', () => {
  test('INVALID_STATE once it is over, and the PIN is not even looked at', async () => {
    const { second, id } = await visiting();
    for (const status of ['completed', 'debriefed', 'reviewed', 'abandoned', 'stopped'] as const) {
      await change(id, { status });
      const { answer, ...refused } = await move(second, id, { secret: '000000' });
      expect([refused.status, answer.code, answer.details]).toEqual([409, 'INVALID_STATE', { status }]);
    }
  });

  test('NOT_FOUND for the visit of somebody else, also in the same batch, and FORBIDDEN for a trainer', async () => {
    const { id, centreId } = await visiting();
    for (const at of [{ centreId }, {}]) {
      const other = await person(at);
      const phone = newVisitor();
      await phone.signIn(other.login);
      expect(result(await move(phone, id))).toEqual([404, 'NOT_FOUND']);
      expect(result(await beat(phone, id))).toEqual([404, 'NOT_FOUND']);
    }
    for (const role of ['trainer', 'reviewer', 'manager'] as const) {
      const login = `${newId()}@example.org`;
      await person({ centreId, roles: [role], login, secret: PASSWORD });
      const phone = newVisitor();
      await phone.signIn(login, PASSWORD);
      expect(result(await move(phone, id, { secret: PASSWORD }))).toEqual([403, 'FORBIDDEN']);
    }
    expect((await saved(id)).device.no).toBe(1);
  });

  test('FORBIDDEN for a guest, whose own visit it is, with the right PIN', async () => {
    const { id, userId, centreId } = await visiting();
    const own = await testServer({ handlers: createHandlers({ ...database, identity }) });
    const asked = { method: 'POST', body: JSON.stringify({ secret: PIN, reason: 'battery' }) };
    const as = { userId, centreId, roles: ['trainee' as const] };
    const path = `/api/v1/attempts/${id}/device`;
    const refused = await own.call(path, { ...asked, as: { ...as, guestVisit: newId() } });
    expect([refused.status, refused.json().code]).toEqual([403, 'FORBIDDEN']);
    expect((await saved(id)).device.no).toBe(1);
    // The same person who is no guest: it was the guest that was refused, and nothing else.
    expect((await own.call(path, { ...asked, as })).status).toBe(200);
    await own.close();
  });

  test('CONSENT_REQUIRED when the trainer asked for the camera and it was taken back since', async () => {
    const { second, id } = await visiting();
    await change(id, { camera: 'presence_photo' });
    expect(await move(second, id)).toMatchObject({
      status: 403,
      answer: { code: 'CONSENT_REQUIRED', details: { purpose: 'presence_check' } },
    });
    expect((await saved(id)).device.no).toBe(1);
  });
});

test('the heartbeat says where the visit stands, and writes nothing', async () => {
  const { first, id, key } = await visiting();
  expect(await speak(first, id, key, 0)).toBe(200);
  const before = await saved(id);
  expect(await beat(first, id, key)).toMatchObject({ status: 200, answer: { status: 'active', n: 1 } });
  expect(await saved(id)).toEqual(before);
  await change(id, { status: 'completed' });
  expect((await beat(first, id, key)).answer).toMatchObject({ status: 'completed', n: 1 });
});
