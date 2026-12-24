import { createHash } from 'node:crypto';
import { ROUTE_IDS, ROUTES, type RouteId } from '@caresim/contracts';
import { afterAll, afterEach, beforeEach, describe, expect, test } from 'vitest';
import { setNow } from '../../clock.ts';
import { migrate } from '../../data/migrations.ts';
import { system } from '../../data/repository.ts';
import { createHandlers } from '../../handlers.ts';
import { createLimiter, memoryCounts } from '../../http/limits.ts';
import { newId } from '../../ids.ts';
import { newPhone, type Phone, signInServer } from '../../test/people.ts';
import { testDatabase } from '../../test/server.ts';

const database = await testDatabase();
await migrate(database.db);
const first = await signInServer(database);
await first.server.close();

// The critical routes are built in later chapters. These stand in for two of them, behind the real check.
let reached: string[] = [];
const { server, person, joins } = await signInServer(database, {
  limiter: { ...createLimiter(memoryCounts(), memoryCounts(), 'k'), count: async () => undefined },
  handlers: {
    ...createHandlers({ db: database.db, identity: first.identity }),
    'me.giveConsent': async ({ body, audit }) => {
      reached.push(body.purpose);
      audit.nothingChanged();
      return { purpose: body.purpose, wordingVersion: 1, text: 'x' };
    },
    'me.withdrawConsent': async ({ params, audit }) => {
      reached.push(params.purpose);
      audit.nothingChanged();
      return { consent: { purpose: params.purpose, wordingVersion: 1, text: 'x' }, stops: [] };
    },
  },
});
afterEach(() => setNow());
afterAll(async () => {
  await server.close();
  await database.close();
});

const PATH = '/me/consents';
const CONTENTS = '{"purpose":"voice","wordingVersion":1,"language":"mr"}';
const sha = (contents: string) => createHash('sha256').update(contents).digest('hex');
const ask = (phone: Phone, given: { route?: RouteId; path?: string; contents?: string } = {}) => {
  const { route = 'me.giveConsent', path = PATH, contents = CONTENTS } = given;
  return phone.post('/confirmations', { route, path: `/api/v1${path}`, bodyHash: sha(contents) });
};
const give = (phone: Phone, code: string | undefined, contents = CONTENTS, headers = {}) =>
  phone.post(PATH, contents, { ...(code === undefined ? {} : { 'x-confirm': code }), ...headers });
const signedIn = async () => {
  const [who, phone] = [await person(), newPhone(server)];
  await phone.signIn(who.login);
  return { ...who, phone };
};
const GIVEN = 201;
const INVALID = [403, 'CONFIRMATION_INVALID'];
const result = ({ status, answer }: { status: number; answer?: { code?: string } }) => [status, answer?.code];

let me: Awaited<ReturnType<typeof signedIn>>;
beforeEach(async () => {
  me = await signedIn();
  reached = [];
});

describe('INV-10: a critical action needs the click of a person', () => {
  test('with a code it works, once', async () => {
    const { status, answer } = await ask(me.phone);
    expect(status).toBe(201);
    expect(Date.parse(answer.expiresAt) - Date.now()).toBeGreaterThan(115_000);
    expect((await give(me.phone, answer.code)).status).toBe(GIVEN);
    expect(result(await give(me.phone, answer.code))).toEqual(INVALID);
    expect(reached).toEqual(['voice']);
  });

  test('sent twice at once, it happens once', async () => {
    const { code } = (await ask(me.phone)).answer;
    const both = await Promise.all([give(me.phone, code), give(me.phone, code)]);
    expect(both.map(({ status }) => status).sort()).toEqual([GIVEN, 403]);
    expect(reached).toHaveLength(1);
  });

  test('without a code, or with a made-up one', async () => {
    expect(result(await give(me.phone, undefined))).toEqual([428, 'CONFIRMATION_REQUIRED']);
    for (const code of ['x', 'a'.repeat(43)]) expect(result(await give(me.phone, code))).toEqual(INVALID);
    expect(reached).toEqual([]);
  });

  test('after two minutes it is too late', async () => {
    const start = Date.now();
    setNow(new Date(start));
    const [early, late] = [(await ask(me.phone)).answer.code, (await ask(me.phone)).answer.code];
    setNow(new Date(start + 119_000));
    expect((await give(me.phone, early)).status).toBe(GIVEN);
    setNow(new Date(start + 120_000));
    expect(result(await give(me.phone, late))).toEqual(INVALID);
  });

  test('the code of another person, or of the same person on another device', async () => {
    const other = await signedIn();
    const laptop = newPhone(server);
    await laptop.signIn(me.login);
    for (const phone of [other.phone, laptop]) {
      const { code } = (await ask(phone)).answer;
      expect(result(await give(me.phone, code))).toEqual(INVALID);
    }
    expect(reached).toEqual([]);
  });

  test('a code asked for in another centre', async () => {
    const second = { userId: me.userId, centreId: newId(), membershipId: newId(), roles: ['manager' as const] };
    await joins(second);
    const { code } = (await ask(me.phone)).answer;
    await me.phone.post('/me/membership', { membershipId: second.membershipId });
    expect(result(await give(me.phone, code))).toEqual(INVALID);
  });

  test('another target', async () => {
    const path = (purpose: string) => `/me/consents/${purpose}/withdraw`;
    const withdraw = async (asked: string, sent: string) => {
      const { code } = (await ask(me.phone, { route: 'me.withdrawConsent', path: path(asked), contents: '' })).answer;
      return me.phone.post(path(sent), undefined, { 'x-confirm': code });
    };
    expect(result(await withdraw('voice', 'start_photo'))).toEqual(INVALID);
    expect(reached).toEqual([]);
    expect((await withdraw('voice', 'voice')).status).toBe(200);
  });

  test('another route', async () => {
    const { code } = (await ask(me.phone, { route: 'me.withdrawConsent' })).answer;
    expect(result(await give(me.phone, code))).toEqual(INVALID);
    expect((await ask(me.phone, { route: 'me.update' })).answer.code).toBe('VALIDATION_FAILED');
  });

  test('one changed letter in the contents, even one that means nothing', async () => {
    for (const contents of [CONTENTS.replace('"mr"', '"hi"'), `${CONTENTS} `]) {
      const { code } = (await ask(me.phone)).answer;
      expect(result(await give(me.phone, code, contents))).toEqual(INVALID);
    }
    expect(reached).toEqual([]);
  });

  test('from the Copilot: refused with a good code, and it cannot ask for one', async () => {
    const { code } = (await ask(me.phone)).answer;
    const refused = [403, 'COPILOT_FORBIDDEN'];
    for (const mark of ['copilot', 'Copilot', 'x'])
      expect(result(await give(me.phone, code, CONTENTS, { 'x-acting': mark }))).toEqual(refused);
    const asked = { route: 'me.giveConsent', path: `/api/v1${PATH}`, bodyHash: sha(CONTENTS) };
    expect(result(await me.phone.post('/confirmations', asked, { 'x-acting': 'copilot' }))).toEqual(refused);
    expect(reached).toEqual([]);
    // Refused at the door, so the person's own click still counts.
    expect((await give(me.phone, code)).status).toBe(GIVEN);
  });

  test('contents that are not right do not use the code up', async () => {
    const { code } = (await ask(me.phone)).answer;
    expect((await give(me.phone, code, '{')).answer.code).toBe('VALIDATION_FAILED');
    expect((await give(me.phone, code)).status).toBe(GIVEN);
  });

  test('neither the code nor a plain hash of the contents is saved', async () => {
    const { code } = (await ask(me.phone)).answer;
    const saved = JSON.stringify(await system(database.db, 'confirmations').find({ userId: me.userId }).toArray());
    expect(saved).toContain('me.giveConsent');
    expect(saved).not.toContain(code);
    expect(saved).not.toContain(sha(CONTENTS));
  });

  test('every critical route of the list needs one, and every route closed to the Copilot refuses it', async () => {
    const all = await signInServer(database, {
      handlers: Object.fromEntries(ROUTE_IDS.map((id) => [id, async () => reached.push(id)])),
      limiter: { ...createLimiter(memoryCounts(), memoryCounts(), 'k'), count: async () => undefined },
    });
    const roles = ['trainee', 'trainer', 'reviewer', 'manager', 'assessor', 'supervisor'] as const;
    const { login, userId } = await all.person({ roles: [...roles] });
    await system(database.db, 'users').updateOne({ _id: userId }, { $set: { operator: true } });
    // This server's own sign-in route is a stand-in too, so the phone signs in at the real one.
    const phone = newPhone(server);
    await phone.signIn(login);
    const { antiForgery } = (await phone.get('/me')).answer;
    const cookie = `cs_session=${phone.jar.get('cs_session')}`;
    const critical = ROUTE_IDS.filter((id) => ROUTES[id].critical);
    expect(critical).toHaveLength(25);
    for (const id of ROUTE_IDS.filter((id) => ROUTES[id].copilot !== 'allowed')) {
      const { method, path } = ROUTES[id];
      const call = (headers: Record<string, string>) => {
        const address = path.replace(/:\w+/g, () => newId());
        return all.server.call(address, { method, headers: { cookie, 'x-anti-forgery': antiForgery, ...headers } });
      };
      const { status, json } = await call({ 'x-acting': 'copilot', 'x-confirm': 'a'.repeat(43) });
      expect([id, status, json().code]).toEqual([id, 403, 'COPILOT_FORBIDDEN']);
    }
    expect(reached).toEqual([]);
    for (const id of critical) {
      const { method, path } = ROUTES[id];
      const address = path.replace(/:\w+/g, () => newId());
      const headers = { cookie, 'x-anti-forgery': antiForgery };
      const { status, json } = await all.server.call(address, { method, headers });
      expect([id, status, json().code]).toEqual([id, 428, 'CONFIRMATION_REQUIRED']);
      expect(ROUTES[id].roles).not.toContain('public');
      expect(ROUTES[id].copilot).not.toBe('allowed');
    }
    expect(reached).toEqual([]);
    await all.server.close();
  });
});
