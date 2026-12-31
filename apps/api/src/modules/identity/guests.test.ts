import type { RouteId } from '@caresim/contracts';
import { ROUTE_IDS, ROUTES } from '@caresim/contracts';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import type { Doc } from '../../data/demo.ts';
import { addGuestCentre, forgetGuest, GUEST_SCENARIO, guestPerson } from '../../data/guest-centre.ts';
import { COLLECTION_NAMES, migrate } from '../../data/migrations.ts';
import { system } from '../../data/repository.ts';
import { createLog } from '../../http/log.ts';
import { newId } from '../../ids.ts';
import { newPhone, PASSWORD, type Phone, signInServer } from '../../test/people.ts';
import { testDatabase } from '../../test/server.ts';
import { createDemo } from '../platform/demo.ts';
import { endGuestsAgain, guestEndWork } from '../platform/guest-end.ts';
import { createJobs } from '../platform/jobs.ts';

const { db, client, close } = await testDatabase();
/** The limits have tests of their own. Here one computer plays many visitors. */
const unlimited = {
  count: async () => undefined,
  tryOut: <T>(_: unknown, __: unknown, work: () => Promise<T>) => work(),
};
let own: Awaited<ReturnType<typeof signInServer>>;
beforeAll(async () => {
  await migrate(db);
  await addGuestCentre(db);
  own = await signInServer({ db, client }, { limiter: unlimited, demo: createDemo(db, 100_000) });
});
afterEach(() => vi.useRealTimers());
afterAll(async () => {
  await own.server.close();
  await close();
});

async function enter(role?: string) {
  const phone = newPhone(own.server);
  const { answer } = await phone.post('/auth/guest');
  const me = role ? (await phone.post('/me/membership', { role })).answer : answer;
  return { phone, me };
}
const as = (phone: Phone, role: string) => phone.post('/me/membership', { role });
const raw = (name: string) => db.collection<Doc>(name);
const visitOf = async (phone: Phone) => {
  const session = await system(db, 'sessions').findOne({}, { sort: { _id: -1 } });
  expect(phone.jar.get('cs_session')).toBeDefined();
  return session?._id ?? '';
};
/** Without what differs in every answer. */
const plain = ({ status, answer }: { status: number; answer?: Record<string, unknown> }) => {
  const { requestId: _, ...rest } = answer ?? {};
  return JSON.stringify({ status, rest });
};

/** A visit with Mr. Joshi, played to its end by the names of what the stand-in hears. */
async function visits(phone: Phone, lines = ['greeted', 'commanded', 'offered to return later']) {
  const id = newId();
  const { scenarioId } = GUEST_SCENARIO;
  const started = await phone.post('/attempts', { id, kind: 'demo', scenarioId, language: 'en' });
  expect(started.status).toBe(201);
  const key = { 'x-device-key': started.answer.deviceKey, 'x-device-no': '1' };
  const replies: string[] = [];
  for (const [i, text] of lines.entries()) {
    const sent = { turnId: newId(), n: i, text, input: 'text' };
    replies.push((await phone.post(`/attempts/${id}/turns`, sent, key)).text);
  }
  return { id, key, replies };
}
/** What the worker would do in a moment. */
const { debriefWork } = await import('../debrief/work.ts');
const { startAi } = await import('../../ai.ts');
const { readAiSettings } = await import('@caresim/ai');
const { memoryCounts } = await import('../../http/limits.ts');
const quiet = createLog('silent');
const ai = startAi({ settings: readAiSettings({}).settings, counts: memoryCounts(), log: quiet });
const jobs = createJobs({ client, db, kinds: { ...debriefWork({ db, ai }), ...guestEndWork(db) }, log: quiet });

describe('coming in', () => {
  test('one press, no account: a guest is a trainee of the demo centre for two hours, with the scenario to visit', async () => {
    const phone = newPhone(own.server);
    const { status, answer, cookies } = await phone.post('/auth/guest');
    expect(status).toBe(200);
    expect(answer).toMatchObject({
      ...{ kind: 'guest', name: 'Asha Pawar', demoScenarioId: GUEST_SCENARIO.scenarioId, unread: 0 },
      active: { centre: 'Shakti Training Centre', roles: ['trainee'] },
    });
    expect(answer).not.toHaveProperty('secret');
    expect(answer.allowed.filter((id: RouteId) => !ROUTES[id].guests)).toEqual([]);
    // Nothing that would recognise the browser later.
    expect(cookies.map((line) => line.split('=')[0])).toEqual(['cs_session']);
    const until = Date.parse(/Expires=([^;]+)/i.exec(cookies[0] ?? '')?.[1] ?? '');
    expect(Math.abs(until - Date.now() - 7_200_000)).toBeLessThan(5000);
  });

  test('a second press in the same browser is the same guest', async () => {
    const { phone, me } = await enter('manager');
    const { answer, cookies } = await phone.post('/auth/guest');
    expect(answer.antiForgery).toBe(me.antiForgery);
    expect(answer.active.roles).toEqual(['manager']);
    expect(cookies).toEqual([]);
  });

  test('whoever is signed in stays signed in', async () => {
    const { login } = await own.person();
    const phone = newPhone(own.server);
    await phone.signIn(login);
    expect((await phone.post('/auth/guest')).answer.code).toBe('FORBIDDEN');
    expect((await phone.get('/me')).answer.kind).toBe('person');
  });

  test('after two hours the guest is gone', async () => {
    const { phone } = await enter();
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 7_199_000 });
    expect((await phone.get('/me')).status).toBe(200);
    vi.setSystemTime(Date.now() + 2000);
    expect((await phone.get('/me')).answer.code).toBe('UNAUTHENTICATED');
  });

  test('without the demo in the settings nobody comes in', async () => {
    const closed = await signInServer({ db, client });
    expect((await newPhone(closed.server).post('/auth/guest')).answer.code).toBe('DEMO_LIMIT');
    await closed.server.close();
  });

  test('the visits of a day have a total for everybody, and whoever comes after it still gets in and looks around', async () => {
    await system(db, 'limits').deleteMany({});
    const small = await signInServer({ db, client }, { limiter: unlimited, demo: createDemo(db, 2) });
    const phones = [newPhone(small.server), newPhone(small.server), newPhone(small.server)] as const;
    for (const phone of phones) await phone.post('/auth/guest');
    const start = async (phone: Phone) => {
      const { scenarioId } = GUEST_SCENARIO;
      return (await phone.post('/attempts', { id: newId(), kind: 'demo', scenarioId, language: 'en' })).answer.code;
    };
    expect([await start(phones[0]), await start(phones[0]), await start(phones[1])]).toEqual([
      ...[undefined, undefined],
      'DEMO_LIMIT',
    ]);
    // Reviewing needs no AI.
    await as(phones[2], 'trainer');
    expect((await phones[2].get('/review/queue')).answer.items).not.toHaveLength(0);
    // Guests have a number of their own.
    await system(db, 'limits').updateOne({ who: 'guests' }, { $set: { count: 299 } });
    const late = [newPhone(small.server), newPhone(small.server)] as const;
    expect((await late[0].post('/auth/guest')).status).toBe(200);
    expect((await late[1].post('/auth/guest')).answer.code).toBe('DEMO_LIMIT');
    await small.server.close();
  });

  test('one guest cannot use up the visits of the day', async () => {
    await system(db, 'limits').deleteMany({});
    const start = async (phone: Phone) => {
      const { scenarioId } = GUEST_SCENARIO;
      return (await phone.post('/attempts', { id: newId(), kind: 'demo', scenarioId, language: 'en' })).answer.code;
    };
    const { phone } = await enter();
    const many: unknown[] = [];
    for (let n = 0; n < 11; n++) many.push(await start(phone));
    expect(many).toEqual([...Array(10).fill(undefined), 'DEMO_LIMIT']);
    // Not by many at once, not with an ID that is taken, and not as a trainer who tries a scenario out.
    const { phone: quick } = await enter();
    const at = await Promise.all(Array.from({ length: 14 }, () => start(quick)));
    expect(at.filter((code) => code === 'DEMO_LIMIT')).toHaveLength(4);
    await as(quick, 'trainer');
    const { id: versionId } = (await quick.get(`/scenarios/${GUEST_SCENARIO.scenarioId}/versions/1`)).answer;
    const preview = { id: newId(), kind: 'preview', versionId, language: 'en' };
    expect((await quick.post('/attempts', preview)).answer.code).toBe('DEMO_LIMIT');
    expect((await system(db, 'limits').findOne({ who: 'visits' }))?.count).toBeLessThanOrEqual(20);
  });

  test('30 guests a day from one address, and the address itself is nowhere: not in the database and not in the log', async () => {
    await system(db, 'limits').deleteMany({});
    const { createLimiter, savedCounts } = await import('../../http/limits.ts');
    const counts = savedCounts(system(db, 'limits'));
    const limiter = createLimiter(memoryCounts(), counts, 'test');
    const real = await signInServer({ db, client }, { limiter, demo: createDemo(db, 1000) });
    const from = { 'x-caresim-visitor': '203.0.113.77' };
    let last: unknown;
    for (let n = 0; n < 31; n++) last = (await newPhone(real.server, from).post('/auth/guest')).answer.code;
    expect(last).toBe('DEMO_LIMIT');
    // And 30 visits, whoever of them begins them.
    const elsewhere = { 'x-caresim-visitor': '203.0.113.78' };
    const codes: unknown[] = [];
    for (const phone of [1, 2, 3, 4].map(() => newPhone(real.server, elsewhere))) {
      await phone.post('/auth/guest');
      for (let n = 0; n < 8; n++) {
        const visit = { id: newId(), kind: 'demo', scenarioId: GUEST_SCENARIO.scenarioId, language: 'en' };
        codes.push((await phone.post('/attempts', visit)).answer.code);
      }
    }
    expect(codes.filter((code) => code === undefined)).toHaveLength(30);
    const saved = await Promise.all(COLLECTION_NAMES.map((name) => raw(name).find({}).toArray()));
    expect(JSON.stringify([saved, real.server.lines])).not.toMatch(/203\.0\.113|127\.0\.0\.1/);
    await real.server.close();
    await system(db, 'limits').deleteMany({});
  });
});

describe('the people of the demo', () => {
  test('nobody can sign in as one of them, set a secret or recover one', async () => {
    const people = await raw('users').find({ madeUp: true }).toArray();
    expect(people.length).toBeGreaterThan(60);
    expect(people.filter((one) => 'secretHash' in one)).toEqual([]);
    // Of staff, not even the address could be typed, or invited by a real centre.
    const kavita = String((await raw('users').findOne({ _id: guestPerson('trainer').userId }))?.login);
    expect((await newPhone(own.server).signIn(kavita, PASSWORD)).answer.code).toBe('VALIDATION_FAILED');
    const { userId, membershipId } = guestPerson('trainee');
    const login = 'DEMO-0417';
    expect((await raw('users').findOne({ _id: userId }))?.login).toBe(login);
    expect((await newPhone(own.server).signIn(login)).answer.code).toBe('BAD_CREDENTIALS');
    // Even with a code, however it came about.
    const invited = {
      userId,
      centreId: newId(),
      membershipId: newId(),
      roles: ['trainee' as const],
      status: 'invited',
    };
    await own.joins(invited);
    await own.giveCode({ ...invited, login }, 'ABC234');
    expect((await newPhone(own.server).activate(login, 'ABC234')).answer.code).toBe('CODE_INVALID');
    await raw('memberships').deleteOne({ _id: invited.membershipId });
    expect((await raw('memberships').findOne({ _id: membershipId }))?.status).toBe('active');
  });

  test('a guest is Asha, Kavita, Neha or Sameer, and nobody else', async () => {
    const { phone } = await enter();
    const names: unknown[] = [];
    for (const role of ['trainee', 'trainer', 'reviewer', 'manager']) names.push((await as(phone, role)).answer.name);
    expect(names).toEqual(['Asha Pawar', 'Kavita Deshmukh', 'Neha Joglekar', 'Sameer Patil']);
    for (const role of ['operator', 'assessor', 'supervisor'])
      expect((await as(phone, role)).answer.code).toBe('FORBIDDEN');
    const { login } = await own.person();
    const real = newPhone(own.server);
    await real.signIn(login);
    expect((await as(real, 'manager')).answer.code).toBe('FORBIDDEN');
  });
});

describe('INV-22: two guests at the same time', () => {
  test('INV-22: settings, consents and sign-ins of one guest are not those of the other, who is the same person', async () => {
    const [{ phone: a }, { phone: b }] = [await enter(), await enter()];
    const before = plain(await b.get('/me/consents'));
    await a.call('PATCH', '/me', { theme: 'evening', sound: false });
    const [voice] = (await a.get('/me/consents')).answer.items;
    const agrees = { purpose: voice.purpose, wordingVersion: voice.wordingVersion, language: 'en' };
    expect((await a.confirmed('me.giveConsent', '', agrees)).status).toBe(201);
    expect((await a.get('/me')).answer.needsConsent).not.toContain(voice.purpose);
    expect((await b.get('/me')).answer.needsConsent).toContain(voice.purpose);
    expect((await a.get('/me')).answer.settings).toMatchObject({ theme: 'evening', sound: false });
    expect((await b.get('/me')).answer.settings).toMatchObject({ theme: 'auto', sound: true });
    expect(plain(await b.get('/me/consents'))).toBe(before);
    const [mine] = (await a.get('/me/sessions')).answer.items;
    expect((await b.get('/me/sessions')).answer.items).toHaveLength(1);
    expect((await b.post(`/me/sessions/${mine.id}/end`)).answer.code).toBe('NOT_FOUND');
    expect((await a.get('/me')).status).toBe(200);
  });

  test('INV-22: whatever one guest does in every role, the other finds every page as before, and nothing prepared changes', async () => {
    const { phone: b } = await enter('trainer');
    const visitB = await visitOf(b);
    const pages = ROUTE_IDS.filter(
      (id) => ROUTES[id].guests && ROUTES[id].method === 'GET' && !ROUTES[id].path.includes(':'),
    );
    const seen = async () => {
      const all: string[] = [];
      for (const role of ['trainee', 'trainer', 'reviewer', 'manager']) {
        await as(b, role);
        for (const id of pages) all.push(`${role} ${id} ${plain(await b.get(ROUTES[id].path.replace('/api/v1', '')))}`);
      }
      return all;
    };
    const prepared = async () => {
      const all = COLLECTION_NAMES.filter((name) => !['sessions', 'limits', 'jobs'].includes(name)).map((name) =>
        raw(name)
          .find({ guestVisit: { $in: [null as never, visitB] } })
          .sort({ _id: 1 })
          .toArray(),
      );
      return JSON.stringify(await Promise.all(all));
    };
    const [pagesBefore, before] = [await seen(), await prepared()];
    expect(pagesBefore.filter((page) => page.includes('"status":200')).length).toBeGreaterThan(20);
    // Nothing that a guest can open is broken.
    expect(pagesBefore.filter((page) => /"status":5/.test(page))).toEqual([]);

    const { phone: a } = await enter();
    const ok = async (answer: Promise<{ status: number; text: string; answer: ReturnType<typeof JSON.parse> }>) => {
      const got = await answer;
      expect(got.status, got.text).toBeLessThan(300);
      return got.answer;
    };
    const visit = await visits(a);
    await jobs.runDue();
    await ok(a.call('PUT', `/attempts/${visit.id}/self-rating`, { answer: 2 }));
    const { points } = await ok(a.get(`/attempts/${visit.id}/debrief`));
    await ok(
      a.post(`/attempts/${visit.id}/disagreements`, { id: newId(), about: { pointId: points[0].id }, note: 'No.' }),
    );
    await ok(as(a, 'trainer'));
    const queue = (await ok(a.get('/review/queue?show=waiting'))).items;
    expect(queue.map((one: { attemptId: string }) => one.attemptId)).toContain(visit.id);
    for (const { attemptId } of queue) {
      await ok(a.get(`/review/attempts/${attemptId}`));
      await ok(a.post(`/review/attempts/${attemptId}/comments`, { id: newId(), text: 'Well done.' }));
      const { rev } = await ok(a.get(`/review/attempts/${attemptId}`));
      await ok(a.confirmed('review.complete', attemptId, { rev, strengths: [] }));
    }
    const [batch] = (await ok(a.get('/batches'))).items;
    const { scenarioId } = GUEST_SCENARIO;
    const settings = { mode: 'guided', languages: ['en'], inputs: 'both', due: '2099-12-01', camera: 'off' };
    const work = {
      id: newId(),
      scenarioId,
      version: 1,
      batchId: batch.id,
      ...settings,
      supervised: false,
      hints: true,
    };
    const set = await ok(a.post('/assignments', work));
    await ok(a.confirmed('assignments.open', set.id));
    await ok(a.post('/goals', { id: newId(), text: { en: 'Ours' }, criterionIds: [] }));
    await ok(a.post('/scenarios', { id: newId(), title: { en: 'A new one' } }));
    const { id: versionId } = await ok(a.get(`/scenarios/${scenarioId}/versions/1`));
    await ok(a.post('/attempts', { id: newId(), kind: 'preview', versionId, language: 'en' }));
    await ok(as(a, 'reviewer'));
    const waits = (await ok(a.get('/scenarios?status=in_review'))).items[0];
    const { rev } = await ok(a.get(`/scenarios/${waits.id}/versions/1`));
    const decision = { rev, decision: 'return', reason: 'The endings.', languages: [] };
    await ok(a.confirmed('versions.decide', waits.id, decision));
    await ok(as(a, 'manager'));
    await ok(
      a.post('/batches', { id: newId(), name: 'Mine', frameworkId: batch.framework.id, trainerIds: [], memberIds: [] }),
    );

    expect(await prepared()).toBe(before);
    const after = await seen();
    for (const [i, page] of after.entries()) expect(page).toBe(pagesBefore[i]);

    // Everything of that guest, tried by its ID on every route that takes one, in every role.
    const theirs: string[] = [];
    for (const name of COLLECTION_NAMES)
      for (const { _id } of await raw(name)
        .find({ guestVisit: { $nin: [null as never, visitB] } })
        .limit(2)
        .toArray())
        if (!_id.includes(':')) theirs.push(_id); // Not that of feedback, which no address can hold.
    expect(theirs.length).toBeGreaterThan(15);
    const inPath = ROUTE_IDS.filter(
      (id) => ROUTES[id].guests && ROUTES[id].method === 'GET' && ROUTES[id].path.includes(':'),
    );
    for (const role of ['trainee', 'trainer', 'reviewer', 'manager']) {
      await as(b, role);
      for (const id of inPath) {
        const at = (one: string) =>
          b.get(
            ROUTES[id].path.replace('/api/v1', '').replace(':n', '1').replace(/:\w+/, one).replace(/:\w+/, newId()),
          );
        const nothing = plain(await at(newId()));
        const all = await Promise.all(theirs.map(async (one) => plain(await at(one))));
        expect(new Set(all), `${role} ${id}`).toEqual(new Set([nothing]));
      }
    }
  }, 60_000);

  test('the manager of the demo sees its staff, each with an email that nobody can ever have', async () => {
    const { phone } = await enter('manager');
    const { status, answer } = await phone.get('/people?role=trainer&limit=100');
    expect(status).toBe(200);
    const emails = answer.items.map(({ email }: { email?: string }) => email);
    expect(emails.length).toBeGreaterThan(0);
    for (const email of emails) expect(email).toMatch(/^[a-z.]+@demo\.invalid$/);
    // It only looks like one: what is saved is no email, so no centre can invite it.
    expect(await raw('users').countDocuments({ login: /invalid/ })).toBe(0);
  });

  test('INV-22: a guest who does something with a prepared visit has their own copy, and what is prepared for all is read-only', async () => {
    const { phone } = await enter('manager');
    const batches = (await phone.get('/batches')).answer.items;
    expect((await phone.call('PATCH', `/batches/${batches[0].id}`, { rev: 0, name: 'Mine now' })).answer.code).toBe(
      'FORBIDDEN',
    );
    await as(phone, 'trainer');
    const { scenarioId } = GUEST_SCENARIO;
    expect((await phone.confirmed('versions.suspend', scenarioId, { reason: 'No' })).status).toBeGreaterThanOrEqual(
      400,
    );
    expect((await raw('scenarios').findOne({ _id: scenarioId }))?.status).toBe('published');
  });
});

describe('INV-22: the same moment, the same person, two guests', () => {
  test('INV-22: two guests who try the same version each have a visit of their own', async () => {
    const [one, two] = [(await enter('trainer')).phone, (await enter('trainer')).phone];
    const { id: versionId } = (await one.get(`/scenarios/${GUEST_SCENARIO.scenarioId}/versions/1`)).answer;
    const begin = async (phone: Phone) => {
      const id = newId();
      const { status, answer } = await phone.post('/attempts', { id, kind: 'preview', versionId, language: 'en' });
      return { asked: id, status, id: answer.id };
    };
    const [first, second] = await Promise.all([begin(one), begin(two)]);
    expect([first.status, second.status]).toEqual([201, 201]);
    expect([first.id, second.id]).toEqual([first.asked, second.asked]);
    // The second has not ended the first.
    for (const _id of [first.id, second.id]) expect((await raw('attempts').findOne({ _id }))?.status).toBe('active');
  });

  test('a guest for six minutes: nobody of the demo centre was seen', async () => {
    const { phone } = await enter();
    const { membershipId } = guestPerson('trainee');
    const before = await raw('memberships').findOne({ _id: membershipId });
    const visit = await visitOf(phone);
    const seenAt = async () => (await system(db, 'sessions').findOne({ _id: visit }))?.lastSeenAt.getTime() ?? 0;
    const first = await seenAt();
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 6 * 60_000 });
    expect((await phone.get('/me')).status).toBe(200);
    expect(await seenAt()).toBeGreaterThan(first);
    expect(await raw('memberships').findOne({ _id: membershipId })).toEqual(before);
  });
});

test('the AI looks at the visit of a guest only when that guest opens the feedback, and once', async () => {
  const { phone } = await enter();
  const { id } = await visits(phone);
  const asked = () => system(db, 'jobs').countDocuments({ kind: 'debrief.ai', 'payload.attemptId': id });
  await jobs.runDue();
  // The part by the rules is there, and no call was spent on it.
  expect(await raw('debriefs').findOne({ attemptId: id })).toHaveProperty('byRules');
  expect(await asked()).toBe(0);
  await phone.get(`/attempts/${id}/debrief`);
  expect(await asked()).toBe(1);
  await phone.get(`/attempts/${id}/debrief`);
  expect(await asked()).toBe(1);
});

describe('the end of a guest', () => {
  const holds = async (guestVisit: string) => {
    const all = await Promise.all(COLLECTION_NAMES.map((name) => raw(name).find({ guestVisit }).toArray()));
    return all.flat().length;
  };

  test('everything they made is deleted, also if the server slept, and nothing of anybody else', async () => {
    const { phone: first } = await enter('trainer');
    const gone = await visitOf(first);
    await as(first, 'trainee');
    await visits(first);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 3_600_000 });
    const { phone: second } = await enter('trainer');
    const stays = await visitOf(second);
    const [hers, all] = [await holds(stays), await raw('memberships').countDocuments()];
    expect(await holds(gone)).toBeGreaterThan(hers);
    // Not a minute early.
    vi.setSystemTime(Date.now() + 3_599_000);
    await jobs.runDue();
    expect(await holds(gone)).toBeGreaterThan(hers);
    // The server slept for 40 minutes more.
    vi.setSystemTime(Date.now() + 2_400_000);
    await jobs.runDue();
    expect(await holds(gone)).toBe(0);
    expect(JSON.stringify(await system(db, 'jobs').find().toArray())).not.toContain(gone);
    expect(await system(db, 'sessions').findOne({ _id: gone })).toBeNull();
    expect(await holds(stays)).toBe(hers);
    expect(await raw('memberships').countDocuments()).toBe(all);
  });

  test('a deletion that failed five times is done after the next start', async () => {
    const { phone } = await enter('trainer');
    const gone = await visitOf(phone);
    const _id = `guest.end:${gone}`;
    await system(db, 'jobs').updateOne({ _id }, { $set: { status: 'failed', tries: 5 } });
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 3 * 3_600_000 });
    await jobs.runDue();
    expect(await holds(gone)).toBeGreaterThan(0);
    await endGuestsAgain(db);
    await jobs.runDue();
    expect(await holds(gone)).toBe(0);
    expect(await system(db, 'jobs').findOne({ _id })).toBeNull();
  });

  test.each([undefined, null, '', { $exists: true }])(
    'without the ID of a guest nothing is deleted: %j',
    async (whom) => {
      const count = async () => Promise.all(COLLECTION_NAMES.map((name) => raw(name).countDocuments()));
      const before = await count();
      await client.withSession(async (session) => {
        await expect(forgetGuest(db, whom, 'guest.end:', session)).rejects.toThrow('Which guest?');
      });
      expect(await count()).toEqual(before);
    },
  );
});
