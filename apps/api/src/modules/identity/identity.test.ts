import type { ClientSession } from 'mongodb';
import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { setNow } from '../../clock.ts';
import { migrate } from '../../data/migrations.ts';
import { system, together } from '../../data/repository.ts';
import { newId } from '../../ids.ts';
import { newPhone, PASSWORD, PIN, signInServer } from '../../test/people.ts';
import { ORIGIN, testDatabase } from '../../test/server.ts';
import { identityRepo } from './repo.ts';

const database = await testDatabase();
const { db } = database;
await migrate(db);
const { server, person, joins, giveCode } = await signInServer(database);
const phone = (headers?: Record<string, string>) => newPhone(server, headers);

beforeAll(() => setNow());
afterEach(() => setNow());
afterAll(async () => {
  await server.close();
  await database.close();
});

const HOUR = 3_600_000;
const devicesOf = async (_id: string) => (await system(db, 'users').findOne({ _id }))?.devices;
const inHours = (hours: number) => setNow(new Date(Date.now() + hours * HOUR));
const attributes = (cookies: string[], name: string) => cookies.find((line) => line.startsWith(`${name}=`)) ?? '';

describe('signing in', () => {
  test('with the ID and the PIN: Me, and two cookies that no script can read', async () => {
    const { login, userId, membershipId, centreId } = await person();
    const mine = phone();
    const { status, answer, cookies } = await mine.signIn(login);
    expect(status).toBe(200);
    expect(answer).toMatchObject({
      ...{ id: userId, name: 'आशा पवार', kind: 'person', unread: 0, sharedPhone: false },
      active: { id: membershipId, centre: `Centre ${centreId.slice(-4)}`, roles: ['trainee'] },
      settings: { language: 'en', theme: 'auto', autoSend: true },
    });
    expect(answer.allowed).toContain('attempts.start');
    expect(answer.allowed).not.toContain('batches.create');
    for (const name of ['cs_session', 'cs_device']) {
      const line = attributes(cookies, name);
      for (const part of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/']) expect(line).toContain(part);
    }
    expect((await mine.get('/me')).answer).toEqual(answer);
  });

  test('Me says which secret somebody has: it goes with the login, not with the role', async () => {
    const given = [
      [{}, 'pin'],
      [{ roles: ['trainer'] }, 'pin'],
      [{ login: 'me-trainee@example.org', secret: PASSWORD }, 'password'],
      [{ login: 'me-trainer@example.org', secret: PASSWORD, roles: ['trainer'] }, 'password'],
    ] as const;
    for (const [who, secret] of given) {
      const roles = 'roles' in who ? [...who.roles] : undefined;
      const { login } = await person({ ...who, ...(roles ? { roles } : { roles: ['trainee'] }) });
      const mine = phone();
      expect((await mine.signIn(login, 'secret' in who ? who.secret : PIN)).answer.secret, login).toBe(secret);
      expect((await mine.get('/me')).answer.secret, login).toBe(secret);
    }
  });

  test('neither the token, the device nor the PIN is in the database', async () => {
    const { login, userId } = await person();
    const mine = phone();
    await mine.signIn(login);
    const saved = JSON.stringify([
      await system(db, 'sessions').find({ userId }).toArray(),
      await system(db, 'users').find({ _id: userId }).toArray(),
      await db.collection('audit').find({ actorId: userId }).toArray(),
    ]);
    expect(mine.jar.size).toBe(2);
    for (const secret of [...mine.jar.values(), PIN]) expect(saved).not.toContain(secret);
    expect(saved).toContain('$argon2id$v=19$m=19456,t=2,p=1$');
    expect(saved).toContain('"action":"auth.signIn"');
  });

  test('a wrong ID and a wrong PIN give the same answer in the same time', async () => {
    const { login } = await person();
    const invited = await person({ code: 'ABC234' });
    const time = async (id: string, secret: string) => {
      const visitor = phone({ 'x-caresim-visitor': newId() });
      const start = performance.now();
      const { status, answer } = await visitor.signIn(id, secret);
      return { ms: performance.now() - start, answer: { status, ...answer, requestId: '' } };
    };
    const kinds = { pin: [login, '482916'], id: ['NOBODY-0001', PIN], notYet: [invited.login, PIN] } as const;
    const times: Record<string, number[]> = { pin: [], id: [], notYet: [] };
    const answers = new Set<string>();
    // In turns, so that whatever else the computer does touches all three alike.
    for (let round = 0; round < 18; round++) {
      setNow(new Date(Date.now() + round * 24 * HOUR)); // The locks and limits are not the question here.
      for (const [kind, [id, secret]] of Object.entries(kinds)) {
        const { ms, answer } = await time(id, secret);
        times[kind]?.push(ms);
        answers.add(JSON.stringify(answer));
      }
    }
    expect(answers.size).toBe(1);
    expect([...answers][0]).toContain('BAD_CREDENTIALS');
    const middle = (all: number[] = []) => all.sort((a, b) => a - b)[Math.floor(all.length / 2)] ?? 0;
    const [pin, id, notYet] = [middle(times.pin), middle(times.id), middle(times.notYet)];
    console.log(
      `Median ms: wrong PIN ${pin.toFixed(1)}, wrong ID ${id.toFixed(1)}, not yet active ${notYet.toFixed(1)}`,
    );
    expect(Math.abs(pin - id)).toBeLessThan(20);
    expect(Math.abs(pin - notYet)).toBeLessThan(20);
  }, 30_000);

  test('an email in capital letters is the same email', async () => {
    await person({ login: 'kavita@example.org', roles: ['trainer'] });
    expect((await phone().signIn('Kavita@Example.org')).status).toBe(200);
  });

  test.each([
    ['a trainee', {}, {}, 30 * 24],
    ['a trainee on a shared phone', {}, { sharedPhone: true }, 12],
    ['staff', { roles: ['trainer' as const] }, {}, 12],
    ['someone with an email', { login: 'asha@example.org' }, {}, 12],
    ['the operator', { login: 'tanuj@example.org', operator: true }, {}, 12],
  ])('the session of %s ends in time', async (_, given, choice, hours) => {
    const { login } = await person(given);
    const mine = phone();
    const start = Date.now();
    const { answer, cookies } = await mine.signIn(login, PIN, choice);
    expect(answer.sharedPhone).toBe('sharedPhone' in choice);
    const ends = Date.parse(/Expires=([^;]+)/.exec(attributes(cookies, 'cs_session'))?.[1] ?? '');
    expect(Math.abs(ends - start - hours * HOUR)).toBeLessThan(5000);
    inHours(hours - 0.1);
    expect((await mine.get('/me')).status).toBe(200);
    inHours(hours + 0.1);
    expect((await mine.get('/me')).answer.code).toBe('UNAUTHENTICATED');
  });

  test('a trainee who becomes a trainer loses the long session', async () => {
    const { login, membershipId } = await person();
    const mine = phone();
    await mine.signIn(login);
    inHours(13);
    expect((await mine.get('/me')).status).toBe(200);
    const roles = { $set: { roles: ['trainee', 'trainer'] } };
    await db.collection<{ _id: string }>('memberships').updateOne({ _id: membershipId }, roles);
    expect((await mine.get('/me')).status).toBe(401);
  });

  test('on one phone, the next person ends the session of the one before', async () => {
    const [first, second] = [await person(), await person()];
    const shared = phone();
    await shared.signIn(first.login);
    const before = shared.jar.get('cs_session') ?? '';
    await shared.signIn(second.login);
    expect((await shared.get('/me')).answer.id).toBe(second.userId);
    expect(await system(db, 'sessions').countDocuments({ userId: first.userId })).toBe(0);
    const thief = phone();
    thief.jar.set('cs_session', before);
    expect((await thief.get('/me')).status).toBe(401);
  });
});

describe('two things at once', () => {
  const repo = identityRepo(db);
  const inOne = <T>(work: (options: { session: ClientSession }) => Promise<T>) =>
    together(database.client, (session) => work({ session }));

  test('pressing the button twice leaves one session', async () => {
    const { login, userId } = await person();
    const mine = phone();
    await mine.signIn(login);
    await Promise.all([mine.signIn(login), mine.signIn(login), mine.signIn(login)]);
    expect(await system(db, 'sessions').countDocuments({ userId })).toBe(1);
  });

  test('a PIN that changed while the old one was being checked: the old one does not get in', async () => {
    const { userId } = await person();
    const before = await repo.user(userId);
    if (!before?.secretHash) throw new Error('no user');
    const { secretHash } = before;
    expect(await inOne((o) => repo.remember(before, 'phone', o))).toBe(true);
    expect(await inOne((o) => repo.changeSecret(userId, secretHash, 'new', 'phone', o))).toBe(true);
    expect(await inOne((o) => repo.remember(before, 'thief', o))).toBe(false);
    expect(await inOne((o) => repo.changeSecret(userId, secretHash, 'other', 'thief', o))).toBe(false);
    expect(await repo.user(userId)).toMatchObject({ secretHash: 'new', devices: ['phone'] });
  });

  const x = { secretHash: 'x', trainerMayKnowSecret: false };

  test('a PIN that was reset while it was being checked does not get in', async () => {
    const { userId } = await person();
    const before = await repo.user(userId);
    if (!before) throw new Error('no user');
    expect(await inOne((o) => repo.endSecret(userId, 'centre', o))).toBe(true);
    expect(await inOne((o) => repo.remember(before, 'thief', o))).toBe(false);
  });

  test('INV-09: a secret that one centre ended is not set by a code of another', async () => {
    const { userId } = await person();
    await inOne((o) => repo.endSecret(userId, 'centre', o));
    expect(await inOne((o) => repo.setSecret(userId, { endedBy: 'other' }, x, 'thief', o))).toBeNull();
    expect(await inOne((o) => repo.setSecret(userId, 'first', x, 'thief', o))).toBeNull();
    expect(await inOne((o) => repo.setSecret(userId, { endedBy: 'centre' }, x, 'own', o))).toMatchObject(x);
    expect((await repo.user(userId))?.secretEndedBy).toBeUndefined();
  });

  test('no code of a centre gives the operator a secret, or ends it', async () => {
    const { userId } = await person({ login: 'operator@example.org', operator: true });
    for (const change of [
      { $unset: { secretHash: 1 as const } },
      { $set: { secretEndedAt: new Date(), secretEndedBy: 'centre' } },
    ]) {
      await system(db, 'users').updateOne({ _id: userId }, change);
      for (const after of ['first', { endedBy: 'centre' }] as const)
        expect(await inOne((o) => repo.setSecret(userId, after, x, 'thief', o))).toBeNull();
    }
    expect(await inOne((o) => repo.endSecret(userId, 'centre', o))).toBe(false);
  });

  test('a sign-in that cannot be recorded does not happen', async () => {
    const record = async () => {
      throw new Error('the audit log is gone');
    };
    const own = await signInServer(database, { audit: { record } });
    const { login, userId } = await own.person({ login: 'AUDIT-0001' });
    const mine = newPhone(own.server);
    expect((await mine.signIn(login)).answer.code).toBe('INTERNAL');
    expect(mine.jar.has('cs_session')).toBe(false);
    expect(await system(db, 'sessions').countDocuments({ userId })).toBe(0);
    expect((await repo.user(userId))?.devices).toBeUndefined();
    await own.server.close();
  });
});

describe('the first time', () => {
  const activate = (login: string, more = {}) =>
    phone().post('/auth/activate', { login, code: 'ABC234', newSecret: '730164', adultConfirmed: true, ...more });

  test('a code gives a PIN of one’s own, once', async () => {
    const { login, membershipId, userId } = await person({ code: 'ABC234' });
    expect((await phone().signIn(login)).answer.code).toBe('BAD_CREDENTIALS');
    const { status, answer } = await activate(login, { code: 'abc 234' });
    expect([status, answer.active.id]).toEqual([200, membershipId]);
    expect((await phone().signIn(login, '730164')).status).toBe(200);
    expect((await activate(login)).answer.code).toBe('CODE_INVALID');
    expect((await system(db, 'users').findOne({ _id: userId }))?.adultConfirmedAt).toBeInstanceOf(Date);
  });

  test('two at once: one of them gets in', async () => {
    const { login } = await person({ code: 'ABC234' });
    const both = await Promise.all([activate(login), activate(login)]);
    expect(both.map(({ status }) => status).sort()).toEqual([200, 401]);
  });

  test('wrong, old, or for another ID: the same answer', async () => {
    const [invited, old] = [
      await person({ code: 'ABC234' }),
      await person({ code: 'ABC234', until: new Date(Date.now() - 1) }),
    ];
    for (const [login, code] of [
      [invited.login, 'ABC235'],
      [old.login, 'ABC234'],
      ['NOBODY-0001', 'ABC234'],
    ] as const) {
      const { status, answer } = await activate(login, { code });
      expect([status, answer.code]).toEqual([401, 'CODE_INVALID']);
    }
  });

  test('a wrong code takes as long for an ID that does not exist', async () => {
    const { login } = await person({ code: 'ABC234' });
    const times: Record<string, number[]> = { [login]: [], 'NOBODY-0002': [] };
    for (let round = 0; round < 12; round++) {
      for (const id of Object.keys(times)) {
        const start = performance.now();
        await activate(id, { code: 'ABC235' });
        times[id]?.push(performance.now() - start);
      }
      setNow(new Date(Date.now() + round * HOUR));
    }
    const [real = 0, invented = 0] = Object.values(times).map((all) => all.sort((a, b) => a - b)[6]);
    expect(Math.abs(real - invented)).toBeLessThan(20);
    expect(invented).toBeGreaterThan(20); // Hashing a PIN takes about 50 ms here.
  });

  test('an easy PIN is refused, and the code still works', async () => {
    const { login } = await person({ code: 'ABC234' });
    for (const newSecret of ['111111', '123456', '987654', '121212', '123123']) {
      const { answer } = await activate(login, { newSecret });
      expect([newSecret, answer.code]).toEqual([newSecret, 'VALIDATION_FAILED']);
      expect(answer.details.fields).toEqual([{ field: 'newSecret', problem: 'too_easy' }]);
    }
    expect((await activate(login, { newSecret: 'a long password' })).answer.code).toBe('VALIDATION_FAILED');
    expect((await activate(login)).status).toBe(200);
  });

  test('after a reset, everyone who was signed in is out', async () => {
    const who = await person();
    const { login, userId } = who;
    const old = phone();
    await old.signIn(login);
    const before = await devicesOf(userId);
    await giveCode(who, 'ABC234', { resets: true });
    expect((await activate(login)).status).toBe(200);
    expect((await old.get('/me')).status).toBe(401);
    expect(await devicesOf(userId)).toHaveLength(1);
    expect(await devicesOf(userId)).not.toEqual(before);
    expect((await phone().signIn(login)).answer.code).toBe('BAD_CREDENTIALS');
  });
});

describe('one’s own account', () => {
  test('signing out ends the session on the server too', async () => {
    const { login } = await person();
    const mine = phone();
    await mine.signIn(login);
    const token = mine.jar.get('cs_session') ?? '';
    expect((await mine.post('/auth/sign-out')).status).toBe(204);
    expect(mine.jar.has('cs_session')).toBe(false);
    expect(mine.jar.has('cs_device')).toBe(true);
    mine.jar.set('cs_session', token);
    expect((await mine.get('/me')).status).toBe(401);
  });

  test('settings are kept, and a language that is not ready is refused', async () => {
    const { login } = await person();
    const mine = phone();
    await mine.signIn(login);
    const { answer } = await mine.call('PATCH', '/me', { language: 'en', sound: false });
    expect(answer.settings).toMatchObject({ language: 'en', sound: false, motion: 'full' });
    await mine.call('PATCH', '/me', { sound: true });
    expect((await mine.get('/me')).answer.settings).toMatchObject({ language: 'en', sound: true });
    // The first three have a pack without words in it yet.
    for (const language of ['hi', 'hi-Latn', 'mr', 'ta']) {
      const refused = await mine.call('PATCH', '/me', { language, sound: false });
      expect([refused.status, refused.answer.code], language).toEqual([409, 'LANGUAGE_NOT_READY']);
    }
    expect((await mine.get('/me')).answer.settings).toMatchObject({ language: 'en', sound: true });
    expect((await mine.call('PATCH', '/me', {})).status).toBe(200);
  });

  test('somebody who chose a language that is not ready reads English, without a mark', async () => {
    const { login, userId } = await person();
    const mine = phone();
    await mine.signIn(login);
    const wish = { $set: { settings: { language: 'mr' } } };
    await db.collection<{ _id: string }>('users').updateOne({ _id: userId }, wish);
    const refused = await mine.call('PATCH', '/me', { language: 'mr' });
    expect(refused.answer.message).toBe('This language is not ready yet. Choose another.');
    // What they wished for is kept, for the day it is ready.
    expect((await mine.get('/me')).answer.settings.language).toBe('mr');
  });

  test('someone in two centres switches, on this device only, and never into a centre that is not theirs', async () => {
    const me = await person();
    const second = { userId: me.userId, centreId: newId(), membershipId: newId(), roles: ['trainer' as const] };
    await joins(second);
    const stranger = await person();
    const [mine, other] = [phone(), phone()];
    await mine.signIn(me.login);
    expect((await other.signIn(me.login)).answer.memberships).toHaveLength(2);
    const { answer } = await mine.post('/me/membership', { membershipId: second.membershipId });
    expect(answer.active).toMatchObject({ id: second.membershipId, roles: ['trainer'] });
    expect(answer.allowed).toContain('scenarios.create');
    expect(answer.allowed).not.toContain('me.share');
    expect((await other.get('/me')).answer.active.id).toBe(me.membershipId);
    const refused = await mine.post('/me/membership', { membershipId: stranger.membershipId });
    expect(refused.answer.code).toBe('NOT_FOUND');
    expect((await mine.post('/me/membership', { role: 'manager' })).answer.code).toBe('FORBIDDEN');
  });

  test('removed from a centre: nothing of it is left on the next call', async () => {
    const { login, membershipId } = await person({ roles: ['manager'] });
    const mine = phone();
    await mine.signIn(login);
    const removed = { $set: { status: 'removed' } };
    await db.collection<{ _id: string }>('memberships').updateOne({ _id: membershipId }, removed);
    const { answer } = await mine.get('/me');
    expect([answer.memberships, answer.active]).toEqual([[], undefined]);
    expect(answer.allowed).toContain('me.export');
    expect(answer.allowed).not.toContain('people.list');
  });

  test('a new PIN: other devices are signed out and forgotten, this one stays', async () => {
    const { login, userId } = await person();
    const [mine, other] = [phone(), phone()];
    await mine.signIn(login);
    const own = await devicesOf(userId);
    await other.signIn(login);
    expect(await devicesOf(userId)).toHaveLength(2);
    const change = (current: string, next: string) => mine.post('/me/secret', { current, next });
    const wrong = await change('000001', '730164');
    expect([wrong.status, wrong.answer.code]).toEqual([401, 'BAD_CREDENTIALS']);
    expect((await change(PIN, '654321')).answer.details.fields[0]).toEqual({ field: 'next', problem: 'too_easy' });
    expect((await other.get('/me')).status).toBe(200);
    expect((await change(PIN, '730164')).status).toBe(204);
    expect(await devicesOf(userId)).toEqual(own);
    expect((await mine.get('/me')).status).toBe(200);
    expect((await other.get('/me')).status).toBe(401);
    expect((await phone().signIn(login)).status).toBe(401);
    expect((await phone().signIn(login, '730164')).status).toBe(200);
  });

  test('the devices, and signing one of them out', async () => {
    const { login } = await person();
    const [mine, laptop] = [phone(), phone({ 'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/140 Edg/140' })];
    await laptop.signIn(login);
    await mine.signIn(login);
    const { items } = (await mine.get('/me/sessions')).answer;
    expect(items.map((i: { device: string; current: boolean }) => [i.device, i.current])).toEqual([
      ['Chrome, Android', true],
      ['Edge, Windows', false],
    ]);
    expect((await mine.post(`/me/sessions/${items[1].id}/end`)).status).toBe(204);
    expect((await laptop.get('/me')).status).toBe(401);
    expect((await mine.post(`/me/sessions/${items[1].id}/end`)).answer.code).toBe('NOT_FOUND');
    const stranger = phone();
    await stranger.signIn((await person()).login);
    expect((await stranger.post(`/me/sessions/${items[0].id}/end`)).answer.code).toBe('NOT_FOUND');
    expect((await mine.get('/me')).status).toBe(200);
  });
});

describe('calls that did not come from our pages', () => {
  test('without the anti-forgery value, with an old one, or with another person’s', async () => {
    const [mine, other] = [phone(), phone()];
    await mine.signIn((await person()).login);
    const theirs = (await other.signIn((await person()).login)).answer.antiForgery;
    for (const value of ['', 'x', theirs]) {
      const { status, answer } = await mine.post('/auth/sign-out', undefined, { 'x-anti-forgery': value });
      expect([status, answer.code, answer.retry]).toEqual([403, 'CSRF_FAILED', 'once']);
    }
    expect((await mine.get('/me')).status).toBe(200);
  });

  test('from another website, signing in included', async () => {
    const { login } = await person();
    const mine = phone();
    await mine.signIn(login);
    for (const origin of ['https://evil.test', `${ORIGIN}.evil.test`, 'null', '']) {
      expect((await mine.post('/auth/sign-out', undefined, { origin })).answer.code).toBe('CSRF_FAILED');
      const signIn = await phone({ origin }).signIn(login);
      expect([signIn.answer.code, signIn.cookies]).toEqual(['CSRF_FAILED', []]);
    }
  });

  test('someone still signed in does not stop the next from signing in', async () => {
    const mine = phone();
    await mine.signIn((await person()).login);
    const { login, userId } = await person();
    const { answer } = await mine.post('/auth/sign-in', { login, secret: PIN }, { 'x-anti-forgery': '' });
    expect(answer.id).toBe(userId);
  });
});
