import { afterAll, describe, expect, test } from 'vitest';
import type { AuditDoc, ScenarioDoc, VersionDoc } from '../../data/collections.ts';
import { migrate } from '../../data/migrations.ts';
import { newId } from '../../ids.ts';
import { centreTools } from '../../test/centre.ts';
import { type Phone, signInServer } from '../../test/people.ts';
import { BATH, saveAssignment } from '../../test/practice.ts';
import { testDatabase } from '../../test/server.ts';
import { saveScenario, WITHOUT_GOALS } from '../../test/studio.ts';

const database = await testDatabase();
const { db } = database;
await migrate(db);
const { server, person } = await signInServer(database);
const { staff, batch } = centreTools({ db, server, person });
afterAll(async () => {
  await server.close();
  await database.close();
});

const TITLE = { en: 'The bath', mr: 'आंघोळ' };
const confirmed = async (phone: Phone, act: string, { id, n }: { id: string; n: number }, body?: object) => {
  // Whoever decides has just read it.
  const read = act === 'decide' ? { rev: (await phone.get(`/scenarios/${id}/versions/${n}`)).answer.rev } : undefined;
  return phone.confirmed(`versions.${act}` as 'versions.publish', id, read ? { ...read, ...body } : body, {}, n);
};
const auditOf = (id: string) => db.collection<AuditDoc>('audit').find({ 'target.id': id }).sort({ _id: 1 }).toArray();
const versionsOf = (scenarioId: string) =>
  db.collection<VersionDoc>('scenarioVersions').find({ scenarioId }).sort({ n: 1 }).toArray();

/** A centre with a trainer and a reviewer, whose goals are those of scenario 1. */
async function centre() {
  const trainer = await staff(['trainer'], { name: 'Kavita Deshmukh' });
  const { centreId } = trainer;
  const reviewer = await staff(['reviewer'], { centreId, name: 'Neha Joglekar' });
  const manager = await staff(['manager'], { centreId, name: 'Sameer Patil' });
  const official = BATH.criteria
    .filter(({ kind }) => kind === 'official')
    .map(({ id }) => ({ id, text: 'As in the PDF' }));
  await db
    .collection<{ _id: string }>('frameworks')
    .updateOne(
      { _id: official[0]?.id ?? '' },
      { $setOnInsert: { code: 'Q6002', version: '2.0', units: [{ id: newId(), title: 'Unit', criteria: official }] } },
      { upsert: true },
    );
  return { trainer, reviewer, manager, centreId };
}
/** Its own copy of the goals. The IDs of the file would be those of the first centre that has them. */
async function bathFor(centreId: string) {
  const own = new Map(BATH.criteria.filter(({ kind }) => kind === 'centre').map(({ id }) => [id, newId()]));
  const goal = { text: { en: 'Asks before acting' }, criterionIds: [], active: true, rev: 0 };
  await db
    .collection<{ _id: string }>('goals')
    .insertMany([...own.values()].map((_id) => ({ _id, centreId, ...goal })));
  let text = JSON.stringify(BATH);
  for (const [from, to] of own) text = text.replaceAll(from, to);
  return JSON.parse(text) as typeof BATH;
}

describe('the life of a scenario, as the pages call it', () => {
  test('from an empty draft to published, and what each step leaves behind', async () => {
    const { trainer, reviewer, manager, centreId } = await centre();
    const id = newId();
    const made = await trainer.phone.post('/scenarios', { id, title: TITLE });
    expect([made.status, made.answer.title, made.answer.author.name]).toEqual([201, TITLE, 'Kavita Deshmukh']);
    expect(made.answer.versions).toEqual([{ n: 1, status: 'draft', updated: expect.any(String), mine: true }]);
    expect(made.answer.live).toBeUndefined();
    // The same request again gives the first result, and one scenario.
    const again = await trainer.phone.post('/scenarios', { id, title: TITLE });
    expect([again.status, again.answer]).toEqual([201, made.answer]);
    expect((await trainer.phone.post('/scenarios', { id, title: { en: 'Another' } })).answer.code).toBe('ID_IN_USE');
    expect(await versionsOf(id)).toHaveLength(1);

    const empty = (await trainer.phone.get(`/scenarios/${id}/versions/1`)).answer;
    expect(empty.content.text).toEqual({ en: { title: 'The bath' }, mr: { title: 'आंघोळ' } });
    expect(empty.languages).toEqual([
      { language: 'en', approved: false },
      { language: 'mr', approved: false },
    ]);
    const unfinished = await trainer.phone.post(`/scenarios/${id}/versions/1/submit`, {});
    expect(unfinished.answer.code).toBe('VALIDATION_FAILED');
    expect(unfinished.answer.details.fields).toContainEqual({ field: 'content.meta.setting', problem: 'needed' });

    const content = await bathFor(centreId);
    const saved = await trainer.phone.call('PUT', `/scenarios/${id}/versions/1`, { rev: empty.rev, content });
    expect([saved.status, saved.answer.rev]).toEqual([200, empty.rev + 1]);
    const sent = await trainer.phone.post(`/scenarios/${id}/versions/1/submit`, { note: 'Please check the ending' });
    expect([sent.status, sent.answer.status]).toEqual([200, 'in_review']);
    expect((await versionsOf(id))[0]?.note).toBe('Please check the ending');

    const back = { decision: 'return', reason: 'He gives in too soon', languages: [] };
    expect((await confirmed(reviewer.phone, 'decide', { id, n: 1 }, back)).answer.status).toBe('draft');
    expect((await trainer.phone.post(`/scenarios/${id}/versions/1/submit`, {})).answer.status).toBe('in_review');
    const yes = { decision: 'approve', reason: 'Safe to teach', languages: ['en', 'mr'] };
    const approved = (await confirmed(reviewer.phone, 'decide', { id, n: 1 }, yes)).answer;
    expect(approved.status).toBe('approved');
    expect(approved.languages).toEqual(
      ['en', 'hi', 'mr'].map((language) => ({ language, approved: language !== 'hi' })),
    );
    expect(approved.decisions.map((one: { decision: string; by: object }) => [one.decision, one.by])).toEqual([
      ['return', { id: reviewer.membershipId, name: 'Neha Joglekar' }],
      ['approve', { id: reviewer.membershipId, name: 'Neha Joglekar' }],
    ]);
    const published = (await confirmed(trainer.phone, 'publish', { id, n: 1 })).answer;
    expect([published.status, published.fingerprint]).toEqual(['published', expect.stringMatching(/^[0-9a-f]{64}$/)]);
    expect((await trainer.phone.get(`/scenarios/${id}`)).answer).toMatchObject({
      live: 1,
      title: { en: content.text.en?.title },
    });

    // Paused, started again, and a second version beside it.
    expect(
      (await confirmed(manager.phone, 'suspend', { id, n: 1 }, { reason: 'A joke at turn 4' })).answer.status,
    ).toBe('suspended');
    expect((await trainer.phone.get(`/scenarios/${id}`)).answer.live).toBeUndefined();
    expect((await confirmed(reviewer.phone, 'restore', { id, n: 1 }, { reason: 'It is none' })).answer.status).toBe(
      'published',
    );
    const second = await trainer.phone.post(`/scenarios/${id}/versions`, { from: 1 });
    expect([second.status, second.answer.n, second.answer.status, second.answer.content]).toEqual([
      201,
      2,
      'draft',
      content,
    ]);
    expect(second.answer.languages.every((one: { approved: boolean }) => !one.approved)).toBe(true);
    expect((await trainer.phone.post(`/scenarios/${id}/versions`, { from: 1 })).answer).toMatchObject({
      ...{ code: 'INVALID_STATE', details: { status: 'draft', version: 2 } },
    });

    // The number of a draft that was thrown away is never given again.
    expect((await confirmed(trainer.phone, 'discard', { id, n: 2 })).status).toBe(204);
    expect((await trainer.phone.post(`/scenarios/${id}/versions`, { from: 1 })).answer.n).toBe(3);
    expect((await confirmed(manager.phone, 'retire', { id, n: 1 })).answer.status).toBe('retired');
    const { versions, live } = (await trainer.phone.get(`/scenarios/${id}`)).answer;
    expect([versions.map((one: { n: number; status: string }) => [one.n, one.status]), live]).toEqual([
      [
        [1, 'retired'],
        [3, 'draft'],
      ],
      undefined,
    ]);

    const log = (await auditOf(id)).map(({ action, before, after }) => [
      action,
      before?.status,
      after?.status,
      after?.version,
    ]);
    expect(log).toEqual([
      ['scenarios.create', undefined, 'draft', 1],
      ['versions.submit', 'draft', 'in_review', 1],
      ['versions.decide', 'in_review', 'draft', 1],
      ['versions.submit', 'draft', 'in_review', 1],
      ['versions.decide', 'in_review', 'approved', 1],
      ['versions.publish', 'approved', 'published', 1],
      ['versions.suspend', 'published', 'suspended', 1],
      ['versions.restore', 'suspended', 'published', 1],
      ['versions.create', undefined, 'draft', 2],
      ['versions.discard', 'draft', 'removed', 2],
      ['versions.create', undefined, 'draft', 3],
      ['versions.retire', 'published', 'retired', 1],
    ]);
  }, 60_000);

  test('a scenario with nothing left is gone too', async () => {
    const { trainer } = await centre();
    const id = newId();
    await trainer.phone.post('/scenarios', { id, title: TITLE });
    expect((await confirmed(trainer.phone, 'discard', { id, n: 1 })).status).toBe(204);
    expect((await trainer.phone.get(`/scenarios/${id}`)).answer.code).toBe('NOT_FOUND');
    expect((await trainer.phone.get('/scenarios')).answer.items).toEqual([]);
  });

  test('a scenario with open visits cannot be retired: a trainer hears which of theirs, and how many others', async () => {
    const { trainer, manager, centreId } = await centre();
    const version = await saveScenario(db, { centreId, authorId: trainer.userId });
    const other = await staff(['trainer'], { centreId });
    const mine = await saveAssignment(db, version, { batchId: await batch(centreId, [trainer]) });
    const theirs = await saveAssignment(db, version, { batchId: await batch(centreId, [other]) });
    const at = { id: version.scenarioId, n: 1 };
    const [own, foreign] = [mine, theirs].map(({ _id, batchId }) => ({ id: _id, batchId }));
    const refused = async (phone: Phone) => {
      const { code, details } = (await confirmed(phone, 'retire', at)).answer;
      expect(code).toBe('HAS_OPEN_WORK');
      return details;
    };
    expect(await refused(trainer.phone)).toEqual({ assignments: [own], others: 1 });
    expect(await refused(manager.phone)).toEqual({ assignments: [own, foreign] });
    const close = (_id: string) =>
      db.collection<{ _id: string }>('assignments').updateOne({ _id }, { $set: { status: 'closed' } });
    await close(mine._id);
    // Another trainer's batch alone is enough.
    expect(await refused(trainer.phone)).toEqual({ assignments: [], others: 1 });
    await close(theirs._id);
    expect((await confirmed(trainer.phone, 'retire', at)).answer.status).toBe('retired');
  });

  test('two trainers who begin a new version at once get one draft', async () => {
    const { trainer, centreId } = await centre();
    const { scenarioId } = await saveScenario(db, { centreId, authorId: trainer.userId });
    const other = await staff(['trainer'], { centreId });
    const both = [trainer, other].map(({ phone }) => phone.post(`/scenarios/${scenarioId}/versions`, { from: 1 }));
    expect((await Promise.all(both)).map(({ status }) => status).sort()).toEqual([201, 409]);
    expect((await versionsOf(scenarioId)).map(({ n }) => n)).toEqual([1, 2]);
    const scenario = await db.collection<ScenarioDoc>('scenarios').findOne({ _id: scenarioId });
    expect(scenario?.versions.map(({ n, status }) => [n, status])).toEqual([
      [1, 'published'],
      [2, 'draft'],
    ]);
  });
});

test('a copy starts with the contents, the new title and none of the old ones', async () => {
  const { trainer, centreId } = await centre();
  const { _id: copyFrom } = await saveScenario(db, { centreId, authorId: newId() });
  const id = newId();
  expect((await trainer.phone.post('/scenarios', { id, title: { en: 'A bath again' }, copyFrom })).status).toBe(201);
  const { content } = (await trainer.phone.get(`/scenarios/${id}/versions/1`)).answer;
  const { hi, en, ...rest } = BATH.text;
  const { title: _, ...hindi } = hi ?? {};
  expect(content.text.hi).toEqual(hindi);
  expect(content.text.en).toEqual({ ...en, title: 'A bath again' });
  expect(Object.keys(content.text)).toEqual(
    ['en', 'hi', ...Object.keys(rest)].filter((l, i, all) => all.indexOf(l) === i),
  );
  expect({ ...content, text: 0 }).toEqual({ ...BATH, text: 0 });
  // Whoever wrote the first one has written this one too.
  expect((await versionsOf(id))[0]?.writerIds).toHaveLength(2);
  const lost = { id: newId(), title: TITLE, copyFrom: newId() };
  expect((await trainer.phone.post('/scenarios', lost)).answer.code).toBe('NOT_FOUND');
  expect((await trainer.phone.get(`/scenarios/${lost.id}`)).answer.code).toBe('NOT_FOUND');
});

test('the list: by state, by goal, by a word of the title in any language, page by page', async () => {
  const { trainer, reviewer, centreId } = await centre();
  const authorId = trainer.userId;
  const first = await saveScenario(db, { centreId, authorId });
  const second = await saveScenario(db, { centreId, authorId, status: 'in_review', content: WITHOUT_GOALS });
  await db
    .collection<ScenarioDoc>('scenarios')
    .updateOne({ _id: second.scenarioId }, { $set: { title: { en: 'The extra tablet (2)', mr: 'जादा गोळी' } } });
  const ids = async (query: Record<string, string>, phone = reviewer.phone) =>
    (await phone.get(`/scenarios?${new URLSearchParams(query)}`)).answer.items.map((one: { id: string }) => one.id);
  expect(await ids({})).toEqual([second.scenarioId, first.scenarioId]);
  expect(await ids({ status: 'in_review' })).toEqual([second.scenarioId]);
  expect(await ids({ status: 'retired' })).toEqual([]);
  expect(await ids({ criterionId: BATH.criteria[0]?.id ?? '' })).toEqual([first.scenarioId]);
  expect(await ids({ q: 'TABLET (' })).toEqual([second.scenarioId]);
  expect(await ids({ q: 'गोळी' })).toEqual([second.scenarioId]);
  expect(await ids({ q: '.*' })).toEqual([]);
  const page = (await trainer.phone.get('/scenarios?limit=1')).answer;
  expect(await ids({ limit: '1', cursor: page.next }, trainer.phone)).toEqual([first.scenarioId]);
});
