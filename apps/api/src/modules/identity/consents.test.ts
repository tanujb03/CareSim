import { request } from 'node:http';
import { type Consent, type ErrorCode, Purpose, ROUTE_IDS, ROUTES, type RouteEntry } from '@caresim/contracts';
import { CONSENT_WORDING } from '@caresim/lang';
import { afterAll, afterEach, expect, test, vi } from 'vitest';
import { setNow } from '../../clock.ts';
import { createAudit } from '../../data/audit.ts';
import { migrate } from '../../data/migrations.ts';
import { createHandlers } from '../../handlers.ts';
import { NEEDS_CONSENT } from '../../http/consent.ts';
import type { Handlers } from '../../http/router.ts';
import type { Session } from '../../http/session.ts';
import { newId } from '../../ids.ts';
import { result } from '../../test/centre.ts';
import { newPhone, type Phone, signInServer } from '../../test/people.ts';
import { EDGE, ORIGIN, testDatabase, testServer } from '../../test/server.ts';

const database = await testDatabase();
const { db, client } = database;
await migrate(db);
const { server: signingIn, identity, person } = await signInServer(database);

/** Stands in for the speech route until S4-04 builds it. Everything before it, the check too, is the real one. */
const hear = vi.fn(async () => ({ text: 'नमस्ते', unsure: [], noise: 'ok' as const }));
const handlers: Handlers = { ...createHandlers({ client, db, identity }), 'speech.toText': hear };
const { findSession, ownDevice, confirmations, consents } = identity;
const parts = { findSession, ownDevice, confirmations, mustConsent: consents.mustHave, audit: createAudit(db) };
const server = await testServer({ handlers, ...parts });
afterEach(() => setNow());
afterAll(async () => {
  await Promise.all([server.close(), signingIn.close()]);
  await database.close();
});

async function signedIn() {
  const who = await person();
  const phone = newPhone(server);
  await phone.signIn(who.login);
  return { ...who, phone };
}
const speak = (phone: Phone) => phone.post('/speech/text?language=mr&use=practice', 'sound');
const give = (phone: Phone, purpose: Purpose, more = {}) =>
  phone.confirmed('me.giveConsent', '', { purpose, wordingVersion: CONSENT_WORDING[purpose], language: 'en', ...more });
const withdraw = (phone: Phone, purpose: Purpose) => phone.confirmed('me.withdrawConsent', purpose);
const listed = async (phone: Phone, purpose: Purpose): Promise<Consent> =>
  (await phone.get('/me/consents')).answer.items.find((one: Consent) => one.purpose === purpose);
const entriesOf = (actorId: string) =>
  db.collection('audit').find({ actorId, 'target.kind': 'consent' }).sort({ _id: 1 }).toArray();

test('withdrawing voice in the middle of a session: the next voice call is refused', async () => {
  const { phone } = await signedIn();
  const never = await speak(phone);
  expect([...result(never), never.answer.details]).toEqual([403, 'CONSENT_REQUIRED', { purpose: 'voice' }]);
  expect(hear).not.toHaveBeenCalled();

  expect((await give(phone, 'voice')).status).toBe(201);
  expect((await speak(phone)).status).toBe(200);
  const taken = await withdraw(phone, 'voice');
  expect([taken.status, taken.answer.stops]).toEqual([
    200,
    ['Talking on a visit and to the Copilot. You can still type.'],
  ]);
  const refused = await speak(phone);
  expect([...result(refused), refused.answer.details]).toEqual([403, 'CONSENT_REQUIRED', { purpose: 'voice' }]);
  expect(hear).toHaveBeenCalledTimes(1);
  // The rest of the session goes on, and giving it again is as easy.
  expect((await phone.get('/me')).status).toBe(200);
  await give(phone, 'voice');
  expect((await speak(phone)).status).toBe(200);
});

test('nothing is agreed to at first, and each purpose stands alone', async () => {
  const { phone } = await signedIn();
  const { items } = (await phone.get('/me/consents')).answer;
  expect(items.map((one: Consent) => [one.purpose, one.wordingVersion, one.given])).toEqual(
    Purpose.options.map((purpose) => [purpose, CONSENT_WORDING[purpose], undefined]),
  );
  expect((await phone.get('/me')).answer.needsConsent).toEqual(Purpose.options);
  const start = Date.parse('2026-12-24T10:00:00.000Z');
  setNow(new Date(start));
  const given = await give(phone, 'movement_camera');
  expect(given.answer).toMatchObject({ purpose: 'movement_camera', given: '2026-12-24T10:00:00.000Z' });
  expect((await phone.get('/me')).answer.needsConsent).toEqual(
    Purpose.options.filter((one) => one !== 'movement_camera'),
  );
  expect(result(await speak(phone))).toEqual([403, 'CONSENT_REQUIRED']);
  setNow(new Date(start + 60_000));
  await give(phone, 'voice');
  await withdraw(phone, 'movement_camera');
  expect((await phone.get('/me')).answer.needsConsent).not.toContain('voice');
  expect(await listed(phone, 'movement_camera')).toMatchObject({
    ...{ given: '2026-12-24T10:00:00.000Z', withdrawn: '2026-12-24T10:01:00.000Z' },
  });
});

test('each time is kept and recorded once, with the words and the language that were read', async () => {
  const { phone, userId } = await signedIn();
  await db.collection<{ _id: string }>('users').updateOne({ _id: userId }, { $set: { settings: { language: 'mr' } } });
  // Marathi is not ready yet, so English is what was read.
  expect((await listed(phone, 'voice')).text).toMatch(/^When you hold to talk/);
  const first = await give(phone, 'voice', { language: 'mr' });
  expect((await give(phone, 'voice', { language: 'mr' })).answer).toEqual(first.answer);
  await withdraw(phone, 'voice');
  const again = await withdraw(phone, 'voice');
  expect([again.status, again.answer.consent.withdrawn]).toEqual([200, expect.any(String)]);
  await give(phone, 'voice');
  const kept = await db.collection('consents').find({ userId }).sort({ _id: 1 }).toArray();
  expect(kept.map(({ language, wordingVersion, withdrawn }) => [language, wordingVersion, Boolean(withdrawn)])).toEqual(
    [
      ['en', CONSENT_WORDING.voice, true],
      ['en', CONSENT_WORDING.voice, false],
    ],
  );
  expect((await entriesOf(userId)).map(({ action, target, after }) => [action, target.id, after])).toEqual([
    ['me.giveConsent', 'voice', { given: true, wordingVersion: CONSENT_WORDING.voice, language: 'en' }],
    ['me.withdrawConsent', 'voice', { given: false }],
    ['me.giveConsent', 'voice', { given: true, wordingVersion: CONSENT_WORDING.voice, language: 'en' }],
  ]);
  // Taking back what was never given is no mistake, and leaves nothing behind.
  const other = await signedIn();
  expect((await withdraw(other.phone, 'start_photo')).answer.consent).not.toHaveProperty('withdrawn');
  expect(await entriesOf(other.userId)).toEqual([]);
});

test('a consent to older words no longer counts, and can still be taken back', async () => {
  const { phone, userId } = await signedIn();
  await give(phone, 'voice');
  // As if the words had changed since.
  await db.collection('consents').updateOne({ userId }, { $set: { wordingVersion: 0 } });
  expect(result(await speak(phone))).toEqual([403, 'CONSENT_REQUIRED']);
  expect(await listed(phone, 'voice')).not.toHaveProperty('given');
  expect((await phone.get('/me')).answer.needsConsent).toContain('voice');
  await withdraw(phone, 'voice');
  expect(await db.collection('consents').countDocuments({ userId, withdrawn: { $exists: false } })).toBe(0);
  // A page that was left open cannot agree to words that are not the current ones.
  for (const wrong of [{ wordingVersion: 1 }, { wordingVersion: 3 }, { language: 'fr' }])
    expect(result(await give(phone, 'voice', wrong))).toEqual([400, 'VALIDATION_FAILED']);
  expect(result(await phone.confirmed('me.withdrawConsent', 'everything'))).toEqual([400, 'VALIDATION_FAILED']);
});

test('INV-10: giving and taking back need a person, and the Copilot can do neither', async () => {
  const { phone, userId } = await signedIn();
  const body = { purpose: 'voice', wordingVersion: CONSENT_WORDING.voice, language: 'en' };
  for (const [path, sent] of [
    ['/me/consents', body],
    ['/me/consents/voice/withdraw', undefined],
  ] as const) {
    expect(result(await phone.post(path, sent))).toEqual([428, 'CONFIRMATION_REQUIRED']);
    const copilot = { 'x-acting': 'copilot', 'x-confirm': 'any' };
    expect(result(await phone.post(path, sent, copilot))).toEqual([403, 'COPILOT_FORBIDDEN']);
  }
  expect(await db.collection('consents').countDocuments({ userId })).toBe(0);
});

test('a consent is one person’s, in every centre they work in', async () => {
  const [one, two] = [await signedIn(), await signedIn()];
  await give(one.phone, 'voice');
  expect((await speak(two.phone)).status).toBe(403);
  await withdraw(two.phone, 'voice');
  expect((await speak(one.phone)).status).toBe(200);
  const as = (more: Partial<Session> = {}): Session => ({ userId: one.userId, roles: ['trainee'], ...more });
  await expect(consents.mustHave(as({ centreId: newId() }), 'voice')).resolves.toBeUndefined();
  await expect(consents.mustHave(as({ userId: two.userId }), 'voice')).rejects.toMatchObject({
    code: 'CONSENT_REQUIRED',
  });
});

test('every route that can answer CONSENT_REQUIRED is asked for by the router, or asks for itself', () => {
  const lists = (id: (typeof ROUTE_IDS)[number]) =>
    ((ROUTES[id] as RouteEntry).errors as readonly ErrorCode[]).includes('CONSENT_REQUIRED');
  // These two need the camera only if the assignment says so (S3-02, S3-03).
  const itself = ['attempts.start', 'attempts.move'];
  expect(ROUTE_IDS.filter(lists).sort()).toEqual([...Object.keys(NEEDS_CONSENT), ...itself].sort());
});

test('taking back wins over a giving that is still being saved, and two givings are one', async () => {
  const { phone, userId } = await signedIn();
  const by: Session = { userId, roles: ['trainee'] };
  const quiet = { nothingChanged: () => undefined };
  const body = { purpose: 'voice', wordingVersion: CONSENT_WORDING.voice, language: 'en' } as const;
  // Giving stops just before it is saved, and taking back is asked for in that moment.
  const [reached, goOn] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  const slow = {
    ...quiet,
    record: async () => {
      reached.resolve();
      await goOn.promise;
    },
  };
  const giving = consents.give(by, body, slow);
  await reached.promise;
  const taking = consents.withdraw(by, 'voice', { ...quiet, record: async () => undefined });
  setTimeout(goOn.resolve, 150);
  await Promise.all([giving, taking]);
  expect(result(await speak(phone))).toEqual([403, 'CONSENT_REQUIRED']);

  await Promise.all([give(phone, 'start_photo'), give(phone, 'start_photo')]);
  expect(await db.collection('consents').countDocuments({ userId, purpose: 'start_photo' })).toBe(1);
  expect(await entriesOf(userId)).toHaveLength(1);
});

test('a recording that was on its way when the consent was taken back is not used', async () => {
  const { phone } = await signedIn();
  await give(phone, 'voice');
  const before = hear.mock.calls.length;
  const { port } = new URL(server.address);
  const cookie = [...phone.jar].map(([name, value]) => `${name}=${value}`).join('; ');
  const { antiForgery } = (await phone.get('/me')).answer;
  const headers = { cookie, origin: ORIGIN, 'x-caresim-edge': EDGE, 'x-anti-forgery': antiForgery };
  const path = '/api/v1/speech/text?language=mr&use=practice';
  const sending = request({ host: '127.0.0.1', port, method: 'POST', path, headers });
  const status = new Promise((resolve) => sending.on('response', (res) => resolve(res.statusCode)));
  sending.write('first half');
  await new Promise((resolve) => setTimeout(resolve, 200));
  await withdraw(phone, 'voice');
  sending.end('second half');
  expect(await status).toBe(403);
  expect(hear.mock.calls.length).toBe(before);
});

test('a guest agrees for their own visit, and never has a prepared consent (INV-22)', async () => {
  const { phone, userId } = await signedIn();
  await give(phone, 'voice');
  const guest: Session = { userId, roles: ['trainee'], guestVisit: newId() };
  const quiet = { nothingChanged: () => undefined, record: async () => undefined };
  const refused = { code: 'CONSENT_REQUIRED' };
  await expect(consents.mustHave(guest, 'voice')).rejects.toMatchObject(refused);
  await consents.give(guest, { purpose: 'voice', wordingVersion: CONSENT_WORDING.voice, language: 'en' }, quiet);
  await expect(consents.mustHave(guest, 'voice')).resolves.toBeUndefined();
  await consents.withdraw(guest, 'voice', quiet);
  await expect(consents.mustHave(guest, 'voice')).rejects.toMatchObject(refused);
  expect((await speak(phone)).status).toBe(200);
});
