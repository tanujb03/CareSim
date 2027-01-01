import { readFileSync } from 'node:fs';
import { ScenarioContent } from '@caresim/contracts';
import { afterAll, describe, expect, test } from 'vitest';
import type { AuditDoc, VersionDoc } from '../../data/collections.ts';
import { migrate } from '../../data/migrations.ts';
import { newId } from '../../ids.ts';
import { centreTools } from '../../test/centre.ts';
import { signInServer } from '../../test/people.ts';
import { BATH } from '../../test/practice.ts';
import { testDatabase } from '../../test/server.ts';
import { saveScenario, WITHOUT_GOALS } from '../../test/studio.ts';
import { checkInThread } from './check.ts';
import { readyLanguages } from './ready.ts';
import { createStudio } from './service.ts';

const database = await testDatabase();
const { db, client } = database;
await migrate(db);
const { server, person } = await signInServer(database);
const { staff } = centreTools({ db, server, person });
type Staff = Awaited<ReturnType<typeof staff>>;
afterAll(async () => {
  await server.close();
  await database.close();
});

const read = (name: string): ScenarioContent =>
  ScenarioContent.parse(
    JSON.parse(readFileSync(new URL(`../../../../../content/scenarios/${name}.json`, import.meta.url), 'utf8')).content,
  );
const [TABLET, FLOOR] = [read('tablet'), read('floor')];
const docOf = (_id: string) => db.collection<VersionDoc>('scenarioVersions').findOne({ _id });
const publishDirectly = (centreId: string) =>
  db.collection<{ _id: string }>('centres').updateOne({ _id: centreId }, { $set: { trainersPublishDirectly: true } });
/** The first version, as if all steps in between had been taken. */
async function publishedByNow(scenarioId: string): Promise<void> {
  const status = 'published';
  await db.collection('scenarioVersions').updateOne({ scenarioId, n: 1 }, { $set: { status } });
  await db
    .collection<{ _id: string }>('scenarios')
    .updateOne({ _id: scenarioId }, { $set: { status, 'versions.0.status': status } });
}
const yes = (...languages: string[]) => ({ decision: 'approve', reason: 'Safe to teach', languages });
/** By somebody who has just read it. */
async function decided(phone: Staff['phone'], scenarioId: string, decision: object, n = 1) {
  const { rev } = (await phone.get(`/scenarios/${scenarioId}/versions/${n}`)).answer;
  return phone.confirmed('versions.decide', scenarioId, { rev, ...decision }, {}, n);
}

describe('nobody approves their own work', () => {
  test('an author with two roles cannot, and can still send it to somebody else', async () => {
    const both = await staff(['trainer', 'reviewer']);
    const version = await saveScenario(db, { centreId: both.centreId, authorId: both.userId, status: 'draft' });
    const { scenarioId } = version;
    expect((await both.phone.post(`/scenarios/${scenarioId}/versions/1/submit`, {})).answer.status).toBe('in_review');
    expect((await decided(both.phone, scenarioId, yes('en'))).answer.code).toBe('SEPARATION_OF_DUTY');
    expect((await docOf(version._id))?.status).toBe('in_review');
    const other = await staff(['reviewer'], { centreId: both.centreId });
    expect((await decided(other.phone, scenarioId, yes('en'))).answer.status).toBe('approved');
  });

  test('nor can somebody who changed one line of another’s draft, not even in the next version', async () => {
    const author = await staff(['trainer']);
    const { centreId } = author;
    const helper = await staff(['trainer', 'reviewer'], { centreId });
    const content = { ...WITHOUT_GOALS };
    const { scenarioId, _id } = await saveScenario(db, { centreId, authorId: author.userId, status: 'draft', content });
    const path = `/scenarios/${scenarioId}/versions`;
    expect((await helper.phone.call('PUT', `${path}/1`, { rev: 0, content })).status).toBe(200);
    // Made complete by hand: the goals of scenario 1 are not in this database.
    const change = (id: string, to: object) =>
      db.collection<{ _id: string }>('scenarioVersions').updateOne({ _id: id }, { $set: to });
    await change(_id, { content: BATH });
    await author.phone.post(`${path}/1/submit`, {});
    expect((await decided(helper.phone, scenarioId, yes('en'))).answer.code).toBe('SEPARATION_OF_DUTY');
    await publishedByNow(scenarioId);
    const { answer } = await author.phone.post(path, { from: 1 });
    await author.phone.post(`${path}/2/submit`, {});
    const second = await decided(helper.phone, scenarioId, yes('en'), 2);
    expect([answer.n, second.answer.code]).toEqual([2, 'SEPARATION_OF_DUTY']);
  });

  test('nor can somebody who wrote a part of it and is only a reviewer now. The page is told before they press', async () => {
    const author = await staff(['trainer'], { name: 'Kavita Deshmukh' });
    const { centreId } = author;
    const [helper, other] = [await staff(['trainer'], { centreId }), await staff(['reviewer'], { centreId })];
    const content = WITHOUT_GOALS;
    const { scenarioId, _id } = await saveScenario(db, { centreId, authorId: author.userId, status: 'draft', content });
    const path = `/scenarios/${scenarioId}/versions/1`;
    expect((await helper.phone.call('PUT', path, { rev: 0, content })).status).toBe(200);
    // Made complete by hand: the goals of scenario 1 are not in this database.
    await db.collection<{ _id: string }>('scenarioVersions').updateOne({ _id }, { $set: { content: BATH } });
    await author.phone.post(`${path}/submit`, {});
    await db
      .collection<{ _id: string }>('memberships')
      .updateOne({ _id: helper.membershipId }, { $set: { roles: ['reviewer'] } });
    const seen = async ({ phone }: Staff) => {
      const { author: by, wrote } = (await phone.get(path)).answer;
      return [by, wrote];
    };
    const by = { id: author.membershipId, name: 'Kavita Deshmukh' };
    expect([await seen(author), await seen(helper), await seen(other)]).toEqual([
      ...[
        [by, true],
        [by, true],
      ],
      [by, undefined],
    ]);
    expect((await decided(helper.phone, scenarioId, yes('en'))).answer.code).toBe('SEPARATION_OF_DUTY');
    expect((await decided(other.phone, scenarioId, yes('en'))).answer.status).toBe('approved');
  });

  test('a guest plays every role in turn, so in their own visit they may, and nowhere else', async () => {
    const { centreId } = await staff(['trainer']);
    const caller = { userId: newId(), centreId, guestVisit: newId(), roles: ['trainer', 'reviewer'] as const };
    const studio = createStudio({ client, db });
    const audit = { record: async () => undefined, nothingChanged: () => undefined };
    const mine = await saveScenario(db, {
      centreId,
      authorId: caller.userId,
      status: 'in_review',
      guestVisit: caller.guestVisit,
    });
    const decision = { rev: 0, decision: 'approve' as const, reason: 'Safe to teach', languages: ['en'] };
    expect((await studio.versions.decide(caller, mine.scenarioId, 1, decision, audit)).status).toBe('approved');
    const prepared = await saveScenario(db, { centreId, authorId: newId(), status: 'in_review' });
    await expect(studio.versions.decide(caller, prepared.scenarioId, 1, decision, audit)).rejects.toThrow('FORBIDDEN');
    await expect(studio.versions.create(caller, prepared.scenarioId, 1, audit)).rejects.toThrow('FORBIDDEN');
    const { items } = await studio.scenarios.list(caller, { limit: 50 });
    const mineOf = (id: string) => items.find((one) => one.id === id)?.versions.map((one) => one.mine);
    expect([mineOf(mine.scenarioId), mineOf(prepared.scenarioId)]).toEqual([[true], [false]]);
    const others = await saveScenario(db, { centreId, authorId: newId(), status: 'in_review', guestVisit: newId() });
    await expect(studio.versions.get(caller, others.scenarioId, 1)).rejects.toThrow('NOT_FOUND');
  });
});

describe('only what was read is decided', () => {
  const RETURN = { decision: 'return', reason: 'The ending is too easy', languages: [] };

  test('sent back, changed and sent again while the page was open: neither approved nor sent back', async () => {
    const author = await staff(['trainer']);
    const { centreId } = author;
    const [one, two] = [await staff(['reviewer'], { centreId }), await staff(['reviewer'], { centreId })];
    const { scenarioId, _id } = await saveScenario(db, { centreId, authorId: author.userId, status: 'in_review' });
    const path = `/scenarios/${scenarioId}/versions/1`;
    const { rev } = (await one.phone.get(path)).answer;
    // Whoever sends it back approves no language, whatever they ticked before.
    await decided(two.phone, scenarioId, { ...RETURN, languages: ['en'] });
    const back = await docOf(_id);
    expect(back?.decisions.at(-1)?.languages).toEqual([]);
    expect(back?.languages.filter(({ approved }) => approved)).toEqual([]);
    const draft = (await author.phone.get(path)).answer;
    const text = { ...draft.content.text, en: { ...draft.content.text.en, title: 'Another bath' } };
    const content = { ...draft.content, text, criteria: [], rubric: [] };
    expect((await author.phone.call('PUT', path, { rev: draft.rev, content })).status).toBe(200);
    await db
      .collection<{ _id: string }>('scenarioVersions')
      .updateOne({ _id }, { $set: { content: { ...BATH, text } } });
    expect((await author.phone.post(`${path}/submit`, {})).answer.status).toBe('in_review');
    for (const decision of [yes('en'), RETURN]) {
      const late = await one.phone.confirmed('versions.decide', scenarioId, { rev, ...decision });
      expect([late.status, late.answer.code]).toEqual([409, 'EDIT_CONFLICT']);
    }
    expect(await docOf(_id)).toMatchObject({ status: 'in_review', decisions: [{ decision: 'return' }] });
    expect((await decided(one.phone, scenarioId, yes('en'))).answer.status).toBe('approved');
  });

  test('a change that lands between the look and the decision counts too', async () => {
    const { centreId } = await staff(['trainer']);
    const caller = { userId: newId(), centreId, roles: ['reviewer'] as const };
    const { scenarioId, _id } = await saveScenario(db, { centreId, authorId: newId(), status: 'in_review' });
    const versions = db.collection<VersionDoc>('scenarioVersions');
    const studio = createStudio({
      ...{ client, db },
      check: async (content, approved) => {
        await versions.updateOne({ _id }, { $set: { 'content.text.en.title': 'Another bath' }, $inc: { rev: 1 } });
        return checkInThread(content, { approved });
      },
    });
    const audit = { record: async () => undefined, nothingChanged: () => undefined };
    const decision = { rev: 0, decision: 'approve' as const, reason: 'Safe to teach', languages: ['en'] };
    await expect(studio.versions.decide(caller, scenarioId, 1, decision, audit)).rejects.toThrow('EDIT_CONFLICT');
    expect(await docOf(_id)).toMatchObject({ status: 'in_review', decisions: [], rev: 1 });
  });
});

describe('the way without a reviewer', () => {
  const submit = async (content: ScenarioContent, isAllowed: boolean) => {
    const author = await staff(['trainer']);
    if (isAllowed) await publishDirectly(author.centreId);
    const version = await saveScenario(db, { ...author, authorId: author.userId, status: 'draft', content });
    const { answer } = await author.phone.post(`/scenarios/${version.scenarioId}/versions/1/submit`, {});
    return { ...author, version, answer };
  };

  test('an ordinary scenario, in a centre that allows it, is approved at once in every language that is complete', async () => {
    const { mr, ...others } = BATH.text;
    const { endings: _, ...unfinished } = mr ?? {};
    const { answer, version } = await submit({ ...BATH, text: { ...others, mr: unfinished } }, true);
    expect([answer.status, answer.decisions]).toEqual(['approved', []]);
    expect(answer.languages).toEqual(['en', 'hi', 'mr'].map((language) => ({ language, approved: language !== 'mr' })));
    const [entry] = await db.collection<AuditDoc>('audit').find({ 'target.id': version.scenarioId }).toArray();
    expect(entry?.after).toEqual({ version: 1, status: 'approved', withoutReviewer: true, languages: ['en', 'hi'] });
  });

  test('not in a centre that does not allow it', async () => {
    expect((await submit(BATH, false)).answer.status).toBe('in_review');
  });

  test.each([
    ['the extra tablet', TABLET],
    ['found on the floor', FLOOR],
  ])('never for one about safety: %s', async (_, content) => {
    expect((await submit(content, true)).answer.status).toBe('in_review');
  });

  test('nor for a new version that only took the mark off', async () => {
    const { answer, version, phone } = await submit(TABLET, true);
    expect(answer.status).toBe('in_review');
    await publishedByNow(version.scenarioId);
    expect((await phone.post(`/scenarios/${version.scenarioId}/versions`, { from: 1 })).status).toBe(201);
    await db
      .collection<VersionDoc>('scenarioVersions')
      .updateOne({ scenarioId: version.scenarioId, n: 2 }, { $set: { 'content.meta.safetyCritical': false } });
    expect((await phone.post(`/scenarios/${version.scenarioId}/versions/2/submit`, {})).answer.status).toBe(
      'in_review',
    );
  });

  test('nor for a draft that a reviewer sent back, nor for a copy, once the mark is off', async () => {
    const { version, phone, centreId } = await submit(TABLET, true);
    const { scenarioId, _id } = version;
    const reviewer = await staff(['reviewer'], { centreId });
    const back = { decision: 'return', reason: 'Not safe to teach', languages: [] };
    expect((await decided(reviewer.phone, scenarioId, back)).answer.status).toBe('draft');
    const takeOff = (id: string) =>
      db
        .collection<VersionDoc>('scenarioVersions')
        .updateOne({ scenarioId: id }, { $set: { 'content.meta.safetyCritical': false } });
    const copy = async () => {
      const id = newId();
      expect((await phone.post('/scenarios', { id, title: { en: 'A copy' }, copyFrom: _id })).status).toBe(201);
      await takeOff(id);
      return id;
    };
    // Copied while the mark is on, and after it was taken off.
    const first = await copy();
    await takeOff(scenarioId);
    for (const id of [scenarioId, first, await copy()])
      expect((await phone.post(`/scenarios/${id}/versions/1/submit`, {})).answer.status).toBe('in_review');
  });

  test('a mark that nobody ever sent can be taken off again', async () => {
    const { answer } = await submit({ ...BATH, meta: { ...BATH.meta, safetyCritical: false } }, true);
    expect(answer.status).toBe('approved');
  });
});

describe('a language is on only if a reviewer has read it and nothing in it is missing', () => {
  test.each([
    ['scenario 1', BATH],
    ['scenario 2', TABLET],
    ['scenario 3', FLOOR],
  ])('all three languages of %s are complete', async (_, content) => {
    const check = (one: ScenarioContent, approved: readonly string[]) => checkInThread(one, { approved });
    expect(await readyLanguages(content, check)).toEqual(['en', 'hi', 'mr']);
  });

  test('what was not read stays off, what is not there or not complete is refused, and none is refused too', async () => {
    const { centreId, phone } = await staff(['reviewer']);
    const { hi, ...others } = BATH.text;
    const [stage, words] = Object.entries(hi?.stages ?? {})[0] ?? ['', {}];
    const withGap = { ...others, hi: { ...hi, stages: { ...hi?.stages, [stage]: { ...words, fallback: [] } } } };
    const { scenarioId, _id } = await saveScenario(db, {
      ...{ centreId, authorId: newId(), status: 'in_review', content: { ...BATH, text: withGap } },
    });
    const decide = async (...languages: string[]) => (await decided(phone, scenarioId, yes(...languages))).answer;
    expect((await decide('mr', 'hi')).details).toEqual({ fields: [{ field: 'languages.1', problem: 'not_ready' }] });
    expect((await decide('mr', 'ta')).details).toEqual({ fields: [{ field: 'languages.1', problem: 'not_ready' }] });
    expect((await decide()).details).toEqual({ fields: [{ field: 'languages', problem: 'needed' }] });
    expect((await docOf(_id))?.status).toBe('in_review');
    const { languages, decisions } = await decide('mr', 'mr');
    expect(languages.filter((one: { approved: boolean }) => one.approved)).toEqual([
      { language: 'mr', approved: true },
    ]);
    expect(decisions.at(-1).languages).toEqual(['mr']);
  });
});
