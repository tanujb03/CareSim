import { afterAll, describe, expect, test } from 'vitest';
import type { AttemptDoc, TurnDoc, VersionDoc } from '../../data/collections.ts';
import { migrate } from '../../data/migrations.ts';
import { newId } from '../../ids.ts';
import { centreTools, result } from '../../test/centre.ts';
import { signInServer } from '../../test/people.ts';
import { attemptOf, BATH, saveAssignment, saveVersion, turnOf } from '../../test/practice.ts';
import { testDatabase } from '../../test/server.ts';
import { createPractice } from './service.ts';

const database = await testDatabase();
const { db } = database;
await migrate(db);
const { server, person, identity } = await signInServer(database);
const { newVisitor, raw, staff, batch } = centreTools({ db, server, person });
afterAll(async () => {
  await server.close();
  await database.close();
});

async function trainee(centreId = newId()) {
  const who = await person({ centreId });
  const batchId = await batch(who.centreId, [], [who]);
  const phone = newVisitor();
  await phone.signIn(who.login);
  /** A visit that is over. */
  const past = async (version: VersionDoc, more: Partial<AttemptDoc> = {}) => {
    const doc = attemptOf(version, { centreId: who.centreId, traineeId: who.userId, status: 'completed', ...more });
    await db.collection<AttemptDoc>('attempts').insertOne(doc);
    await db.collection<TurnDoc>('turns').insertOne(turnOf(doc));
    return doc;
  };
  return { ...who, phone, batchId, past };
}
type Item = {
  scenarioId: string;
  title: string;
  briefing: string;
  open: boolean;
  whyClosed?: string;
  myBest?: string;
  languages: string[];
};

describe('the library', () => {
  test('gives the live version of each scenario, with its words in the language that was asked for', async () => {
    const { phone, centreId } = await trainee();
    const version = await saveVersion(db, centreId, { n: 2 });
    await saveVersion(db, centreId, { scenarioId: version.scenarioId, n: 1 });
    await saveVersion(db, centreId, { status: 'draft' });
    await saveVersion(db, newId());
    const { mr, en } = BATH.text;
    const joshi = (name = '') => ({ people: [{ name, age: 78 }], practise: [] });
    const item = { scenarioId: version.scenarioId, open: true, languages: ['en', 'mr'] };
    expect((await phone.get('/library')).answer).toEqual({
      items: [
        {
          ...item,
          ...joshi(en?.characters?.joshi?.name),
          title: en?.title,
          briefing: en?.briefing,
          contentNote: en?.contentNote,
        },
      ],
    });
    expect((await phone.get('/library?language=mr')).answer.items).toEqual([
      {
        ...item,
        ...joshi(mr?.characters?.joshi?.name),
        title: mr?.title,
        briefing: mr?.briefing,
        contentNote: mr?.contentNote,
      },
    ]);
    expect((await phone.get('/library?language=hi')).answer.items).toEqual([]); // Not approved in it yet.
  });

  test('a language that is not approved is not read either, also by somebody whose app speaks it', async () => {
    const { centreId, userId } = await trainee();
    const languages = ['en', 'hi', 'mr'].map((one) => ({ language: one, approved: one === 'en' }));
    await saveVersion(db, centreId, { languages });
    await saveVersion(db, centreId);
    // Nobody can choose Marathi for the app yet, so this asks the service itself.
    const { library } = createPractice({ ...database, identity });
    const caller = { userId, centreId, roles: ['trainee' as const] };
    const { items } = await library(caller, { id: newId(), antiForgery: '', language: 'mr' }, { limit: 20 });
    const { mr, en } = BATH.text;
    expect(items.map(({ title, briefing }) => [title, briefing])).toEqual([
      [mr?.title, mr?.briefing],
      [en?.title, en?.briefing],
    ]);
  });

  test('INV-01 nothing hidden, and no rule, is in it', async () => {
    const { phone, centreId } = await trainee();
    await saveVersion(db, centreId);
    const { text } = await phone.get('/library');
    for (const { id, visibility } of BATH.facts) if (visibility === 'hidden') expect(text).not.toContain(id);
    expect(text).not.toMatch(/"(content|rules|facts|persona|guardTerms)"/);
  });

  test('a closed door says why: an independent visit is open, or the scenario is paused', async () => {
    const { phone, centreId, batchId } = await trainee();
    const [free, set, paused] = [
      await saveVersion(db, centreId),
      await saveVersion(db, centreId),
      await saveVersion(db, centreId, { status: 'suspended' }),
    ];
    await saveAssignment(db, set, { batchId, mode: 'independent' });
    const items: Item[] = (await phone.get('/library')).answer.items;
    const of = ({ scenarioId }: VersionDoc) => items.find((one) => one.scenarioId === scenarioId);
    expect(of(free)).toMatchObject({ open: true });
    expect(of(free)).not.toHaveProperty('whyClosed');
    expect(of(set)).toMatchObject({
      open: false,
      whyClosed: 'Free practice is closed until your independent visit is done.',
    });
    expect(of(paused)).toMatchObject({ open: false, whyClosed: 'This scenario is paused. No new visits for now.' });
  });

  test('a scenario whose newest version was retired is not there, and opens no older one', async () => {
    const { phone, centreId } = await trainee();
    const old = await saveVersion(db, centreId, { n: 1 });
    await saveVersion(db, centreId, { scenarioId: old.scenarioId, n: 2, status: 'retired' });
    expect((await phone.get('/library')).answer.items).toEqual([]);
    const asked = { id: newId(), kind: 'free', language: 'en', scenarioId: old.scenarioId };
    expect(result(await phone.post('/attempts', asked))).toEqual([404, 'NOT_FOUND']);
  });

  test('whoever is inside a paused scenario finds the way back to their visit, and nobody else does', async () => {
    const { phone, centreId } = await trainee();
    const other = await trainee(centreId);
    const { _id, scenarioId } = await saveVersion(db, centreId);
    const asked = { id: newId(), kind: 'free', language: 'en', scenarioId };
    expect((await phone.post('/attempts', asked)).status).toBe(201);
    await db.collection<VersionDoc>('scenarioVersions').updateOne({ _id }, { $set: { status: 'suspended' } });
    const doors = async (who: typeof phone) => (await who.get('/library')).answer.items.map(({ open }: Item) => open);
    expect([await doors(phone), await doors(other.phone)]).toEqual([[true], [false]]);
  });

  test('being inside opens no door that is shut for another reason than a pause', async () => {
    const { phone, centreId, batchId } = await trainee();
    const version = await saveVersion(db, centreId);
    const asked = { id: newId(), kind: 'free', language: 'en', scenarioId: version.scenarioId };
    expect((await phone.post('/attempts', asked)).status).toBe(201);
    await saveAssignment(db, version, { batchId, mode: 'independent' });
    const items: Item[] = (await phone.get('/library')).answer.items;
    expect(items.map(({ open }) => open)).toEqual([false]);
  });

  test('my best ending, of my own visits only', async () => {
    const { phone, centreId, past } = await trainee();
    const [version, other] = [await saveVersion(db, centreId), await saveVersion(db, centreId)];
    await past(version, { endedAs: 'safety' });
    await past(version, { endedAs: 'partial' });
    await past(version, { endedAs: 'good', traineeId: newId() });
    await past(version, { endedAs: 'good', kind: 'preview' });
    await past(other);
    const items: Item[] = (await phone.get('/library')).answer.items;
    expect(items.find(({ scenarioId }) => scenarioId === version.scenarioId)?.myBest).toBe('partial');
    expect(items.find(({ scenarioId }) => scenarioId === other.scenarioId)).not.toHaveProperty('myBest');
  });

  test('by criterion, and page by page', async () => {
    const { phone, centreId } = await trainee();
    const own = newId();
    const criteria = [{ id: own, kind: 'centre' as const }];
    const special = await saveVersion(db, centreId, { content: { ...BATH, criteria } });
    const others = [await saveVersion(db, centreId), await saveVersion(db, centreId)];
    const ids = async (query: string) =>
      (await phone.get(`/library?${query}`)).answer.items.map((one: Item) => one.scenarioId);
    expect(await ids(`criterionId=${own}`)).toEqual([special.scenarioId]);
    const { items, next } = (await phone.get('/library?limit=2')).answer;
    const rest = await ids(`limit=2&cursor=${next}`);
    expect([...items.map((one: Item) => one.scenarioId), ...rest]).toEqual(
      [special, ...others]
        .map(({ scenarioId }) => scenarioId)
        .sort()
        .reverse(),
    );
  });
});

describe('sharing and deleting free practice', () => {
  test('INV-10 a trainee shares a finished visit with a press, and takes it back. Each is recorded once', async () => {
    const { phone, centreId, userId, past } = await trainee();
    const doc = await past(await saveVersion(db, centreId));
    expect(result(await phone.post(`/attempts/${doc._id}/share`))).toEqual([428, 'CONFIRMATION_REQUIRED']);
    for (let i = 0; i < 2; i++) {
      const { status, answer } = await phone.confirmed('attempts.share', doc._id);
      expect([status, answer.id, answer.shared]).toEqual([200, doc._id, true]);
    }
    for (let i = 0; i < 2; i++) expect((await phone.post(`/attempts/${doc._id}/unshare`)).answer.shared).toBe(false);
    const log = await raw('audit').find({ actorId: userId, 'target.id': doc._id }).sort({ _id: 1 }).toArray();
    expect(log.map(({ action, before, after }) => [action, before, after])).toEqual([
      ['attempts.share', { shared: false }, { shared: true }],
      ['attempts.unshare', { shared: true }, { shared: false }],
    ]);
  });

  test('INVALID_STATE for a visit that is still open, or was set by a trainer', async () => {
    const { phone, centreId, past } = await trainee();
    const version = await saveVersion(db, centreId);
    for (const more of [
      { status: 'active' },
      { status: 'paused' },
      { kind: 'assigned' },
      { kind: 'preview' },
    ] as const) {
      const doc = await past(version, more);
      expect(result(await phone.confirmed('attempts.share', doc._id))).toEqual([409, 'INVALID_STATE']);
      expect(result(await phone.post(`/attempts/${doc._id}/unshare`))).toEqual([409, 'INVALID_STATE']);
      expect(result(await phone.confirmed('attempts.delete', doc._id))).toEqual([409, 'INVALID_STATE']);
      expect(await raw('turns').countDocuments({ attemptId: doc._id })).toBe(1);
    }
  });

  test('INV-05 deleting takes the visit and everything about it, and nothing else', async () => {
    const { phone, centreId, userId, past } = await trainee();
    const version = await saveVersion(db, centreId);
    const [gone, branch, stays] = [await past(version), await past(version, { kind: 'branch' }), await past(version)];
    const about = ['turns', 'debriefs', 'reviews', 'signals', 'photos'];
    for (const { _id } of [gone, stays])
      for (const name of about.slice(1))
        await raw(name).insertOne({ _id: newId(), centreId, attemptId: _id, version: 1 });
    expect(result(await phone.post(`/attempts/${gone._id}/delete`))).toEqual([428, 'CONFIRMATION_REQUIRED']);
    for (const { _id } of [gone, branch]) expect((await phone.confirmed('attempts.delete', _id)).status).toBe(204);
    for (const name of about) {
      expect(await raw(name).countDocuments({ attemptId: gone._id }), name).toBe(0);
      expect(await raw(name).countDocuments({ attemptId: stays._id }), name).toBe(1);
    }
    expect((await phone.get('/attempts')).answer.items.map(({ id }: { id: string }) => id)).toEqual([stays._id]);
    expect(result(await phone.confirmed('attempts.delete', gone._id))).toEqual([404, 'NOT_FOUND']);
    const log = await raw('audit').find({ actorId: userId, action: 'attempts.delete' }).toArray();
    expect(log.map(({ target }) => (target as { id: string }).id).sort()).toEqual([gone._id, branch._id].sort());
  });

  test('INV-22 a guest reads the prepared visit, and nothing says that it was deleted', async () => {
    const { centreId, userId, past } = await trainee();
    const prepared = await past(await saveVersion(db, centreId));
    const { sharing, attempts } = createPractice({ ...database, identity });
    const guest = { userId, centreId, roles: ['trainee' as const], guestVisit: newId() };
    const recorded: unknown[] = [];
    const audit = { record: async (what: unknown) => void recorded.push(what), nothingChanged: () => undefined };
    expect(await attempts.get(guest, prepared._id, undefined)).toMatchObject({ id: prepared._id, status: 'completed' });
    await expect(sharing.remove(guest, prepared._id, audit)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    expect([recorded, await raw('turns').countDocuments({ attemptId: prepared._id })]).toEqual([[], 1]);
    // What another guest made does not exist, whatever it is.
    const theirs = await past(await saveVersion(db, centreId), { guestVisit: newId() });
    await expect(attempts.get(guest, theirs._id, undefined)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(attempts.transcript(guest, theirs._id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(sharing.remove(guest, theirs._id, audit)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  test('nobody else can: a trainer may not call it, and for a classmate it does not exist', async () => {
    const { centreId, past, batchId } = await trainee();
    const doc = await past(await saveVersion(db, centreId), { shared: true });
    const trainer = await staff(['trainer'], { centreId });
    await raw('batches').updateOne({ _id: batchId }, { $set: { trainerIds: [trainer.userId] } });
    const classmate = await person({ centreId });
    const phone = newVisitor();
    await phone.signIn(classmate.login);
    for (const route of ['attempts.share', 'attempts.delete'] as const) {
      expect(result(await phone.confirmed(route, doc._id))).toEqual([404, 'NOT_FOUND']);
      expect((await trainer.phone.confirmed(route, doc._id)).status).toBe(403);
    }
    expect(await raw('attempts').countDocuments({ _id: doc._id })).toBe(1);
  });
});
