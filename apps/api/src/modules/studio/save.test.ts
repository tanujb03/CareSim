import { createHash } from 'node:crypto';
import type { ScenarioContent } from '@caresim/contracts';
import { afterAll, describe, expect, test } from 'vitest';
import type { AttemptDoc, VersionDoc } from '../../data/collections.ts';
import { migrate } from '../../data/migrations.ts';
import { scoped } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import { newId } from '../../ids.ts';
import { centreTools } from '../../test/centre.ts';
import { signInServer } from '../../test/people.ts';
import { BATH } from '../../test/practice.ts';
import { testDatabase } from '../../test/server.ts';
import { saveScenario, WITHOUT_GOALS } from '../../test/studio.ts';
import { createChecks } from './checks.ts';
import { createStudio } from './service.ts';

const database = await testDatabase();
const { db, client } = database;
await migrate(db);
const { server, person } = await signInServer(database);
const { staff, saved, newVisitor } = centreTools({ db, server, person });
afterAll(async () => {
  await server.close();
  await database.close();
});

const docOf = (_id: string) => db.collection<VersionDoc>('scenarioVersions').findOne({ _id });
const other = (content: ScenarioContent): ScenarioContent => ({
  ...content,
  text: { ...content.text, en: { ...content.text.en, title: 'Changed' } },
});
/** One person with every role that can touch a scenario, and one version. */
async function own(more: Partial<VersionDoc> = {}) {
  const who = await staff(['trainer', 'reviewer', 'manager']);
  const version = await saveScenario(db, { centreId: who.centreId, authorId: newId(), ...more });
  const path = `/scenarios/${version.scenarioId}/versions/${version.n}`;
  return { ...who, version, path };
}

describe('saving a draft', () => {
  test('two people at once: the second hears who, when, and what to load', async () => {
    const { phone, path, version, centreId } = await own({ status: 'draft', content: WITHOUT_GOALS });
    const ravi = await staff(['trainer'], { centreId, name: 'Ravi Kulkarni' });
    const first = await ravi.phone.call('PUT', path, { rev: 0, content: other(WITHOUT_GOALS) });
    expect([first.status, first.answer.rev, first.answer.content.text.en.title]).toEqual([200, 1, 'Changed']);
    const late = await phone.call('PUT', path, { rev: 0, content: WITHOUT_GOALS });
    expect([late.status, late.answer.code]).toEqual([409, 'EDIT_CONFLICT']);
    expect(late.answer.details).toMatchObject({ rev: 1, by: { id: ravi.membershipId, name: 'Ravi Kulkarni' } });
    expect((await docOf(version._id))?.content.text.en?.title).toBe('Changed');
    // The list shows the new title. Everybody who saved is a writer from then on.
    expect((await phone.get(`/scenarios/${version.scenarioId}`)).answer.title.en).toBe('Changed');
    expect((await docOf(version._id))?.writerIds).toContain(ravi.userId);
  });

  test('a goal of another centre is as unknown as one that does not exist, and nothing is saved (INV-09)', async () => {
    const { phone, path, version, centreId } = await own({ status: 'draft', content: WITHOUT_GOALS });
    const goal = async (of: string) => {
      const _id = newId();
      await db
        .collection<{ _id: string }>('goals')
        .insertOne({ _id, ...{ centreId: of, text: { en: 'Goal' }, active: true } });
      return _id;
    };
    const save = (id: string, kind = 'centre') =>
      phone.call('PUT', path, { rev: 0, content: { ...WITHOUT_GOALS, criteria: [{ id, kind }] } });
    const mine = await goal(centreId);
    const answers = [
      await save(await goal(newId())),
      await save(newId()),
      await save(newId(), 'official'),
      await save(mine, 'official'),
    ];
    for (const { answer } of answers) {
      expect(answer.code).toBe('VALIDATION_FAILED');
      expect(answer.details).toEqual({ fields: [{ field: 'content.criteria.0.id', problem: 'unknown' }] });
    }
    expect((await docOf(version._id))?.rev).toBe(0);
    expect((await save(mine)).status).toBe(200);
  });

  test('saving a draft and throwing it away end the visits that try it out, and nothing else does (SDD 5.3)', async () => {
    const ended: string[] = [];
    const studio = createStudio({ client, db, endPreviews: async (_, id) => void ended.push(id) });
    const audit = { record: async () => undefined, nothingChanged: () => undefined };
    const { userId, centreId } = await own();
    const caller = { userId, centreId, roles: ['trainer', 'reviewer', 'manager'] as const };
    const having = (status: VersionDoc['status'], authorId = userId) =>
      saveScenario(db, { centreId, authorId, status });
    const [a, b, c, d, e] = [
      await having('draft'),
      await having('approved'),
      await having('published'),
      await having('draft'),
      await having('suspended', newId()),
    ];
    await studio.versions.save(caller, a.scenarioId, 1, { rev: 0, content: WITHOUT_GOALS });
    await studio.versions.publish(caller, b.scenarioId, 1, audit);
    await studio.versions.suspend(caller, c.scenarioId, 1, 'A joke', audit);
    await studio.versions.discard(caller, d.scenarioId, 1, audit);
    await studio.versions.restore(caller, e.scenarioId, 1, 'It is none', audit);
    expect(ended).toEqual([a, d].map(({ _id }) => _id));
  });
});

test('a try-out is over once its draft is saved, and a free visit of the open version goes on', async () => {
  const { phone, userId, centreId, version } = await own();
  const trainee = await person({ centreId });
  const free = newVisitor();
  await free.signIn(trainee.login);
  const { scenarioId } = version;
  const draft = (await phone.post(`/scenarios/${scenarioId}/versions`, { from: 1 })).answer;
  const start = async (who: typeof phone, more: object) => {
    const { status, answer } = await who.post('/attempts', { id: newId(), language: 'en', ...more });
    expect(status).toBe(201);
    return answer.id as string;
  };
  const tryOut = await start(phone, { kind: 'preview', versionId: draft.id });
  const visit = await start(free, { kind: 'free', scenarioId });
  const statusOf = async (_id: string) => (await saved('attempts', _id))?.status;
  // A save that is refused ends nothing.
  const path = `/scenarios/${scenarioId}/versions/2`;
  expect((await phone.call('PUT', path, { rev: draft.rev + 1, content: WITHOUT_GOALS })).status).toBe(409);
  expect(await statusOf(tryOut)).toBe('active');
  expect((await phone.call('PUT', path, { rev: draft.rev, content: WITHOUT_GOALS })).status).toBe(200);
  expect([await statusOf(tryOut), await statusOf(visit)]).toEqual(['abandoned', 'active']);
  // Another one can be started at once, and is over when the draft is thrown away.
  // What was saved has no goals, so it could not be tried out. The draft gets its old contents back.
  await db.collection<VersionDoc>('scenarioVersions').updateOne({ _id: draft.id }, { $set: { content: BATH } });
  const second = await start(phone, { kind: 'preview', versionId: draft.id });
  expect((await phone.confirmed('versions.discard', scenarioId, undefined, {}, 2)).status).toBe(204);
  expect([await statusOf(second), await statusOf(visit), userId === trainee.userId]).toEqual([
    'abandoned',
    'active',
    false,
  ]);
});

test('a try-out and a save at the same moment, twenty times: none that is open holds an older draft', {
  timeout: 60_000,
}, async () => {
  const goal = newId();
  const rubric = BATH.rubric.slice(0, 1).map((one) => ({ ...one, criterionId: goal }));
  const at = (trust: number): ScenarioContent => ({
    ...{ ...BATH, criteria: [{ id: goal, kind: 'centre' }], rubric },
    vars: BATH.vars.map((one) => (one.id === 'trust' ? { ...one, start: trust } : one)),
  });
  const { phone, path, version, centreId } = await own({ status: 'draft', content: at(1) });
  await db
    .collection<{ _id: string }>('goals')
    .insertOne({ _id: goal, ...{ centreId, text: { en: 'Goal' }, active: true } });
  const asked = { kind: 'preview', language: 'en', versionId: version._id };
  for (let i = 0; i < 20; i++) {
    const trust = 2 + (i % 2);
    const [begun, kept] = await Promise.all([
      phone.post('/attempts', { ...asked, id: newId() }),
      phone.call('PUT', path, { rev: i, content: at(trust) }),
    ]);
    expect([begun.status, kept.status]).toEqual([201, 200]);
    const open = await db
      .collection<AttemptDoc>('attempts')
      .find({ versionId: version._id, status: 'active' })
      .toArray();
    // It was ended by the save, or it began after it.
    expect(open.map(({ state }) => state.vars.trust)).toEqual(open.map(() => trust));
  }
});

describe('INV-04: a published version never changes', () => {
  const STATES = ['in_review', 'approved', 'published', 'suspended', 'retired'] as const;

  test.each(STATES)('no route changes the contents of one that is %s', async (status) => {
    const { phone, path, version } = await own({ status });
    const before = await docOf(version._id);
    const { scenarioId } = version;
    expect((await phone.call('PUT', path, { rev: 0, content: other(BATH) })).answer).toMatchObject({
      ...{ code: 'INVALID_STATE', details: { status } },
    });
    const all = [
      ['decide', { rev: 0, decision: 'approve', reason: 'Yes', languages: ['en', 'hi', 'mr'] }],
      ['decide', { rev: 0, decision: 'return', reason: 'No', languages: [] }],
      ['publish'],
      ['suspend', { reason: 'A joke' }],
      ['restore', { reason: 'It is none' }],
      ['retire'],
      ['discard'],
    ] as const;
    for (const [act, body] of all) await phone.confirmed(`versions.${act}`, scenarioId, body);
    await phone.post(`${path}/submit`, {});
    await phone.post(`${path}/check`);
    await phone.post(`/scenarios/${scenarioId}/versions`, { from: 1 });
    const after = await docOf(version._id);
    expect(after?.content).toEqual(before?.content);
    if (status !== 'in_review' && status !== 'approved') {
      expect(after?.languages).toEqual(before?.languages);
      expect(['draft', 'in_review', 'approved']).not.toContain(after?.status);
    }
  });

  test.each(['published', 'suspended', 'retired'] as const)(
    'nor does the repository, for one that is %s',
    async (status) => {
      const { userId, centreId, version } = await own({ status, fingerprint: 'f' });
      const before = await docOf(version._id);
      const scope = createScopes(db).centre({ userId, centreId, roles: ['trainer'] });
      const versions = scoped(db, 'scenarioVersions');
      const refused = [
        { content: other(BATH) },
        { languages: [] },
        { fingerprint: 'g' },
        { decisions: [] },
        { n: 2 },
        { scenarioId: newId() },
        { status: 'draft' as const },
        { status: 'in_review' as const },
        { status: 'approved' as const },
        { status: 'suspended' as const, content: other(BATH) },
      ];
      for (const changes of refused) {
        await expect(versions.edit(scope, version._id, 0, changes)).rejects.toThrow('FORBIDDEN');
        await expect(versions.note(scope, version._id, changes)).rejects.toThrow('NOT_FOUND');
        expect(await versions.noteIf(scope, version._id, {}, changes)).toBeUndefined();
        expect(await versions.noteAll(scope, {}, changes)).toBe(0);
      }
      expect(await versions.noteIf(scope, version._id, {}, {}, { without: ['fingerprint'] })).toBeUndefined();
      expect(await versions.noteAll(scope, {}, {}, { without: ['content'] })).toBe(0);
      expect(await client.withSession((session) => versions.erase(scope, { _id: version._id }, { session }))).toBe(0);
      await client.withSession((session) =>
        expect(versions.replaced(scope, version._id, { session })).rejects.toThrow('NOT_FOUND'),
      );
      // A part of the contents, by the name the database knows it under.
      const part = { 'content.text.en.title': 'Changed' } as Partial<VersionDoc>;
      await expect(versions.note(scope, version._id, part)).rejects.toThrow('NOT_FOUND');
      expect(await docOf(version._id)).toEqual(before);
      // Pausing and retiring are still possible, or this would prove nothing.
      expect((await versions.edit(scope, version._id, 0, { status: 'retired' })).status).toBe('retired');
    },
  );

  test('publishing writes down the fingerprint of exactly these contents, whatever the order of their parts', async () => {
    const { phone, version } = await own({ status: 'approved' });
    const { answer } = await phone.confirmed('versions.publish', version.scenarioId);
    const inOrder = (value: unknown): unknown =>
      Array.isArray(value)
        ? value.map(inOrder)
        : value && typeof value === 'object'
          ? Object.fromEntries(
              Object.entries(value)
                .sort(([a], [b]) => (a < b ? -1 : 1))
                .map(([k, v]) => [k, inOrder(v)]),
            )
          : value;
    const expected = createHash('sha256')
      .update(JSON.stringify(inOrder(BATH)))
      .digest('hex');
    expect([answer.status, answer.fingerprint]).toEqual(['published', expected]);
    expect(await saved('scenarioVersions', version._id)).toMatchObject({ fingerprint: expected });
  });
});

test('a save says what is seen at once, and that this is not the whole check', async () => {
  const { phone, path, version } = await own({ status: 'draft', content: WITHOUT_GOALS });
  expect((await phone.get(path)).answer.findingsAre).toBeUndefined(); // Nobody has looked yet.
  const endings = BATH.endings.map((one) => ({ ...one, main: true }));
  const { answer } = await phone.call('PUT', path, { rev: 0, content: { ...WITHOUT_GOALS, endings } });
  expect(answer.findingsAre).toBe('quick');
  expect(answer.findings.map((one: { code: string }) => one.code)).toContain('CHK-18');
  await db.collection<VersionDoc>('scenarioVersions').updateOne({ _id: version._id }, { $set: { content: BATH } });
  const sent = (await phone.post(`${path}/submit`, { note: 'Please check the ending' })).answer;
  expect([sent.findingsAre, sent.note]).toEqual(['full', 'Please check the ending']);
});

describe('the server checks for itself', () => {
  /** Offering to come back wins at once: CHK-16 and CHK-17. */
  const tooEasy: ScenarioContent = {
    ...BATH,
    rules: [
      ...BATH.rules,
      { id: 'too_easy', on: 'greeted', do: [{ end: BATH.endings.find((one) => one.main)?.id ?? '' }] },
    ],
  };

  test.each([
    ['submit', 'draft'],
    ['publish', 'approved'],
  ] as const)('%s refuses a scenario with an error, and says which', async (act, status) => {
    // Another version of the page may have said that all is well.
    const { phone, path, version } = await own({ status, content: tooEasy });
    const { answer } =
      act === 'submit'
        ? await phone.post(`${path}/submit`, {})
        : await phone.confirmed('versions.publish', version.scenarioId);
    expect(answer.code).toBe('CHECKER_FAILED');
    expect(answer.details.findings.map((one: { code: string }) => one.code)).toContain('CHK-16');
    expect((await docOf(version._id))?.status).toBe(status);
  });

  test('what was checked is what is sent: somebody saves while the check runs', async () => {
    const { userId, centreId, version } = await own({ status: 'draft' });
    await db.collection<VersionDoc>('scenarioVersions').updateOne({ _id: version._id }, { $set: { authorId: userId } });
    let runs = 0;
    const real = createChecks();
    const studio = createStudio({
      ...{ client, db },
      check: async (content, approved) => {
        const report = await real(content, approved);
        if (++runs === 1)
          await db
            .collection<VersionDoc>('scenarioVersions')
            .updateOne({ _id: version._id }, { $set: { content: tooEasy }, $inc: { rev: 1 } });
        return report;
      },
    });
    const audit = { record: async () => undefined, nothingChanged: () => undefined };
    const caller = { userId, centreId, roles: ['trainer'] as const };
    await expect(studio.versions.submit(caller, version.scenarioId, 1, undefined, audit)).rejects.toThrow(
      'CHECKER_FAILED',
    );
    expect([runs, (await docOf(version._id))?.status]).toEqual([2, 'draft']);
  });

  test('checks wait for each other, in turn, and too many are asked to come back', async () => {
    const order: string[] = [];
    let running = 0;
    const check = createChecks({
      mostWaiting: 2,
      run: async (content) => {
        expect(++running).toBe(1);
        await new Promise((resolve) => setTimeout(resolve, 5));
        running--;
        order.push(String(content.meta.setting));
        if (content.meta.setting === 'a') throw new Error('It broke');
        return { ok: true, findings: [], size: 1, ignored: [], ms: 1, engine: '1' };
      },
    });
    const one = (setting: string) => check({ ...BATH, meta: { ...BATH.meta, setting } }, []);
    const all = await Promise.allSettled(['a', 'b', 'c', 'd'].map(one));
    expect(all.map(({ status }) => status)).toEqual(['rejected', 'fulfilled', 'fulfilled', 'rejected']);
    expect(all[3]).toMatchObject({ reason: { code: 'RATE_LIMITED', retryAfter: 10 } });
    expect(order).toEqual(['a', 'b', 'c']);
    // Visitors of the demo have two places, whatever they ask, and the others stay free for those who work here.
    const guest = (setting: string) => check({ ...BATH, meta: { ...BATH.meta, setting } }, [], { byGuest: true });
    const mixed = await Promise.allSettled([guest('f'), guest('g'), guest('h'), one('i')]);
    expect(mixed.map(({ status }) => status)).toEqual(['fulfilled', 'fulfilled', 'rejected', 'fulfilled']);
    // One that broke gives its place back.
    await one('e');
    expect(order.at(-1)).toBe('e');
  });
});
