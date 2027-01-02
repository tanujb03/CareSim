import { readFileSync } from 'node:fs';
import { ScenarioContent } from '@caresim/contracts';
import { findWords, wordsOf } from '@caresim/engine';
import { afterAll, describe, expect, test } from 'vitest';
import type { VersionDoc } from '../../data/collections.ts';
import { addCourse } from '../../data/course.ts';
import { migrate } from '../../data/migrations.ts';
import { newId } from '../../ids.ts';
import { centreTools } from '../../test/centre.ts';
import { signInServer } from '../../test/people.ts';
import { BATH } from '../../test/practice.ts';
import { testDatabase } from '../../test/server.ts';
import { saveScenario } from '../../test/studio.ts';
import { changesBetween } from './compare.ts';
import { contentsWithoutHiddenFacts } from './hide.ts';

const database = await testDatabase();
const { db } = database;
await migrate(db);
await addCourse(db);
const { server, person } = await signInServer(database);
const { staff } = centreTools({ db, server, person });
afterAll(async () => {
  await server.close();
  await database.close();
});

const read = (name: string): ScenarioContent =>
  ScenarioContent.parse(
    JSON.parse(readFileSync(new URL(`../../../../../content/scenarios/${name}.json`, import.meta.url), 'utf8')).content,
  );
const ALL = { bath: BATH, tablet: read('tablet'), floor: read('floor') };
const since = (before: ScenarioContent, after: ScenarioContent) => changesBetween(before, after, new Map(), 'en');
const copy = (content: ScenarioContent): ScenarioContent => structuredClone(content);

describe('what changed, in plain sentences', () => {
  test('a few changes that an author makes', () => {
    const after = copy(BATH);
    const rule = after.rules.find(({ id }) => id === 'greets');
    const [effect] = rule?.do ?? [];
    if (!rule || !effect || !('add' in effect)) throw new Error('Scenario 1 has another first rule');
    const was = copy(BATH);
    rule.do = [{ add: 'trust', by: 2, ceiling: 7 }];
    const old = was.rules.find(({ id }) => id === 'greets');
    if (old)
      Object.assign(old, { do: [{ add: 'trust', by: 1 }], when: undefined, once: undefined, priority: undefined });
    Object.assign(rule, { when: undefined, once: undefined, priority: undefined });
    after.hints = after.hints.slice(1);
    after.meta.safetyCritical = true;
    const mr = after.text.mr;
    if (mr) mr.title = 'नवीन नाव';
    const hint = BATH.text.en?.hints?.[BATH.hints[0]?.id ?? ''];
    expect(since(was, after)).toEqual([
      'The mark “about safety”: yes. Before: no',
      `The hint is gone: “${hint}”`,
      'A rule: when “greeted”, then trust goes up by 2, but not above 7. Before: when “greeted”, then trust goes up by 1',
      `The title, मराठी: “नवीन नाव”. Before: “${BATH.text.mr?.title}”`,
    ]);
  });

  test('they read as sentences: one capital at the start, and one full stop at the end of a wording', () => {
    const [was, after] = [copy(BATH), copy(BATH)];
    const [person] = after.characters;
    if (!person || !was.text.en || !after.text.en) throw new Error('Scenario 1 has nobody in it');
    person.age = 91;
    was.text.en.briefing = 'It is late.';
    after.text.en.briefing = 'It is early!';
    expect(since(was, after)).toEqual([
      `The age of the person “${BATH.text.en?.characters?.[person.id]?.name}”: 91. Before: 78`,
      'The briefing, English: “It is early!” Before: “It is late.”',
    ]);
  });

  test('nothing changed gives nothing, and no change of any part goes unsaid', { timeout: 30_000 }, () => {
    const content = BATH; // Scenarios 2 and 3 have no other kinds of parts, and take as long again.
    expect(since(content, copy(content))).toEqual([]);
    const silent: string[] = [];
    let tried = 0;
    const changed = copy(content);
    // Each single value, one after another: another number, word or yes and no. Then it is put back.
    const visit = (node: object, path: string): void => {
      for (const [key, value] of Object.entries(node)) {
        if (typeof value === 'object' && value !== null) {
          visit(value, `${path}.${key}`);
          continue;
        }
        const other = typeof value === 'number' ? value + 1 : typeof value === 'boolean' ? !value : `${value}x`;
        Reflect.set(node, key, other);
        tried++;
        if (since(content, changed).length === 0) silent.push(`${path}.${key}`);
        Reflect.set(node, key, value);
      }
    };
    visit(changed, '');
    expect(tried).toBeGreaterThan(500);
    expect(silent).toEqual([]);
  });

  test('everything new, and everything gone', () => {
    const empty: ScenarioContent = {
      ...{ meta: { topics: [], safetyCritical: false }, criteria: [], characters: [], facts: [], vars: [], stages: [] },
      ...{ events: [], rules: [], endings: [], rubric: [], perception: [], hints: [], text: {} },
    };
    const [made, gone] = [since(empty, BATH), since(BATH, empty)];
    expect(made.length).toBeGreaterThan(100);
    expect(gone.length).toBeGreaterThan(100);
    // No gap is left open, and no ID with its underlines is shown.
    for (const line of [...made, ...gone]) expect(line).not.toMatch(/\{\w+\}|undefined|\[object|[a-z]_[a-z]/);
  });
});

describe('a manager reads everything but hidden facts', () => {
  test.each(Object.entries(ALL))('%s', async (_, content) => {
    const manager = await staff(['manager']);
    const { centreId } = manager;
    const trainer = await staff(['trainer'], { centreId });
    const hidden = content.facts.filter(({ visibility }) => visibility === 'hidden');
    const terms = hidden.flatMap(({ guardTerms }) => Object.values(guardTerms).flat());
    const cleaned = terms.map(wordsOf);
    const decision = { by: newId(), at: new Date(), decision: 'approve' as const, languages: ['en'] };
    const changed = copy(content);
    for (const words of Object.values(changed.text))
      for (const fact of Object.values(words.facts ?? {})) if (fact.fact) fact.fact += ' (changed)';
    for (const fact of changed.facts)
      fact.guardTerms = { ...fact.guardTerms, en: [...(fact.guardTerms.en ?? []), 'zebra'] };
    changed.vars = changed.vars.map((one) => ({ ...one, start: 1 }));
    const version = await saveScenario(db, {
      ...{ centreId, authorId: trainer.userId, content },
      findings: [
        {
          code: 'CHK-03',
          level: 'error',
          place: `facts.${hidden[0]?.id}`,
          message: 'A hidden fact that can never be unlocked',
        },
      ],
      decisions: [{ ...decision, reason: `It is about ${terms[0]}` }],
    });
    await db.collection<VersionDoc>('scenarioVersions').insertOne({ ...version, _id: newId(), n: 2, content: changed });
    const path = `/scenarios/${version.scenarioId}/versions`;

    const told = (text: string) => {
      const said = wordsOf(text);
      const found = terms.filter((_, i) => findWords(said, cleaned[i] ?? []) !== undefined);
      return [...hidden.filter(({ id }) => text.includes(id)).map(({ id }) => id), ...found];
    };
    const seen = await manager.phone.get(`${path}/1`);
    expect(seen.status).toBe(200);
    // Every line and every ID by itself, with its underlines read as spaces.
    const lines: string[] = [];
    JSON.stringify(seen.answer, (key, value) => {
      lines.push(key.replaceAll('_', ' '), ...(typeof value === 'string' ? [value, value.replaceAll('_', ' ')] : []));
      return value;
    });
    expect([...new Set(lines)].flatMap(told)).toEqual([]);
    expect(seen.answer.content.facts).toEqual(content.facts.filter(({ visibility }) => visibility === 'known'));
    // That a written answer waits for a secret would already say something about it.
    const secret = (content.answers ?? []).filter(({ needs, lacks }) => needs ?? lacks).map(({ id }) => id);
    const shown = (seen.answer.content as ScenarioContent).answers?.map(({ id }) => id) ?? [];
    expect(shown).toHaveLength((content.answers?.length ?? 0) - secret.length);
    for (const { answers = {} } of Object.values((seen.answer.content as ScenarioContent).text))
      expect(Object.keys(answers).every((id) => shown.includes(id))).toBe(true);
    // Everything else is there: as many rules, moments and endings, and nearly all lines.
    for (const part of ['rules', 'stages', 'endings', 'events'] as const)
      expect(seen.answer.content[part]).toHaveLength(content[part].length);
    expect(JSON.stringify(seen.answer).length).toBeGreaterThan(JSON.stringify(content).length / 2);

    const changes = (await manager.phone.get(`${path}/2/changes?since=1`)).answer.items as string[];
    expect(changes.length).toBeGreaterThan(0);
    expect(changes.flatMap(told)).toEqual([]);
    expect(changes.filter((line) => /zebra|\(changed\)/.test(line)).length).toBe(
      // A known fact may be read.
      Object.values(content.text).flatMap(({ facts = {} }) =>
        Object.keys(facts).filter((id) => !hidden.some((fact) => fact.id === id) && facts[id]?.fact),
      ).length + content.facts.filter(({ visibility }) => visibility === 'known').length,
    );
    // Those who write and judge it see all of it.
    expect((await trainer.phone.get(`${path}/1`)).answer.content).toEqual(content);
    expect((await trainer.phone.get(`${path}/2/changes?since=1`)).answer.items.length).toBeGreaterThan(changes.length);
  });
});

test('INV-01: a reason that tells a secret is saved, and the manager’s log only says that there is one', async () => {
  const manager = await staff(['manager']);
  const { centreId } = manager;
  const reviewer = await staff(['reviewer'], { centreId });
  const SECRET = 'He slipped in the bathroom, and that comes out too early';
  const { scenarioId, _id } = await saveScenario(db, { centreId, authorId: newId(), status: 'in_review' });
  const act = async (name: 'decide' | 'suspend' | 'restore', status: VersionDoc['status'], reason: string) => {
    await db.collection<VersionDoc>('scenarioVersions').updateOne({ _id }, { $set: { status } });
    const body = name === 'decide' ? { rev: 0, decision: 'return', languages: [], reason } : { reason };
    expect((await reviewer.phone.confirmed(`versions.${name}`, scenarioId, body)).status).toBe(200);
  };
  await act('decide', 'in_review', SECRET);
  await act('suspend', 'published', SECRET);
  await act('restore', 'suspended', SECRET);
  // The page of the version says why it is paused. To a manager only if that tells nothing.
  const seenBy = async (who: typeof manager) => (await who.phone.get(`/scenarios/${scenarioId}/versions/1`)).answer;
  expect((await seenBy(reviewer)).pausedBecause).toBeUndefined(); // It goes on.
  await act('suspend', 'published', SECRET);
  expect([(await seenBy(reviewer)).pausedBecause, (await seenBy(manager)).pausedBecause]).toEqual([SECRET, undefined]);
  await act('suspend', 'published', 'A joke at turn 4');
  expect((await seenBy(manager)).pausedBecause).toBe('A joke at turn 4');
  const saved = await db.collection<VersionDoc>('scenarioVersions').findOne({ _id });
  expect([saved?.decisions.at(-1)?.reason, saved?.restoredBecause]).toEqual([SECRET, SECRET]);
  const { items } = (await manager.phone.get('/audit')).answer as { items: { action: string; after?: object }[] };
  const seen = items.filter(({ action }) => action.startsWith('versions.')).map(({ after }) => after);
  expect(JSON.stringify(seen)).not.toContain('slipped');
  expect(seen).toEqual([
    { version: 1, status: 'suspended', reason: 'A joke at turn 4' },
    { version: 1, status: 'suspended', reasonHidden: true },
    { version: 1, status: 'published', reasonHidden: true },
    { version: 1, status: 'suspended', reasonHidden: true },
    { version: 1, status: 'draft', reasonHidden: true },
  ]);
});

test('a published version keeps the words of the centre’s goals, though the goal changes (API 4.3)', async () => {
  const { centreId, phone, userId: authorId } = await staff(['trainer']);
  const own = BATH.criteria.filter(({ kind }) => kind === 'centre').map(({ id }) => id);
  const goal = (_id: string) => ({ _id, centreId, criterionIds: [], active: true, rev: 0, text: { en: 'Asks first' } });
  // Their IDs are those of scenario 1. Another test's centre does not have them.
  await db.collection<{ _id: string }>('goals').insertMany(own.map(goal));
  const version = await saveScenario(db, { centreId, authorId, status: 'approved' });
  await phone.confirmed('versions.publish', version.scenarioId);
  expect((await phone.call('PATCH', `/goals/${own[0]}`, { rev: 0, text: { en: 'Something else' } })).status).toBe(200);
  const content = { ...BATH, rubric: BATH.rubric.map((row) => ({ ...row, shownBy: [] })) };
  const { scenarioId } = version;
  await db.collection<VersionDoc>('scenarioVersions').insertOne({ ...version, _id: newId(), n: 2, content });
  const changes = (await phone.get(`/scenarios/${scenarioId}/versions/2/changes?since=1`)).answer.items.join();
  expect(changes).toContain('“Asks first”');
  expect(changes).not.toContain('Something else');
});

test('what the course asks, and which open scenarios can show it', async () => {
  const { centreId, phone, userId: authorId } = await staff(['trainer']);
  const names = Object.fromEntries(Object.entries(ALL).map(([name, { text }]) => [text.en?.title ?? '', name]));
  const versions = [];
  for (const content of Object.values(ALL)) versions.push(await saveScenario(db, { centreId, authorId, content }));
  // Neither a draft nor another centre's counts.
  await saveScenario(db, { centreId, authorId, content: ALL.bath, status: 'draft' });
  await saveScenario(db, { centreId: newId(), authorId, content: ALL.bath });
  const [course] = (await phone.get('/frameworks')).answer.items;
  const ask = async () => (await phone.get(`/coverage?frameworkId=${course.id}`)).answer.items;
  const items: { criterionId: string; text: string; scenarios: { id: string; name: string }[] }[] = await ask();
  expect(items).toHaveLength(130);
  const covered = Object.fromEntries(
    items.flatMap(({ criterionId, scenarios }) =>
      scenarios.length ? [[criterionId.slice(-6), scenarios.map(({ name }) => names[name]).sort()]] : [],
    ),
  );
  expect(covered).toEqual({
    ...{ '010001': ['bath'], '010002': ['floor', 'tablet'], '010006': ['floor'], '010013': ['bath', 'floor'] },
    ...{ '010016': ['tablet'], '010032': ['floor'], '010033': ['floor'], '020007': ['tablet'], '030012': ['tablet'] },
    ...{ '080001': ['bath'], '080004': ['bath'] },
  });
  // A paused one shows nothing until it is started again, and an older version does not stand in for it.
  const bath = versions[0];
  if (!bath) throw new Error('No scenario');
  await phone.confirmed('versions.suspend', bath.scenarioId, { reason: 'A joke at turn 4' });
  expect((await ask()).find((one: { criterionId: string }) => one.criterionId.endsWith('080001')).scenarios).toEqual(
    [],
  );
  expect((await phone.get(`/coverage?frameworkId=${newId()}`)).answer.code).toBe('NOT_FOUND');
});

test('INV-01 a manager reads no word with “*” that a word of the secret begins with', () => {
  const words = ['सुमनता*', 'चहा*'];
  const mr = { ...BATH.text.mr, answers: { hat: { say: ['बरं.'], words } } };
  const [seen] = contentsWithoutHiddenFacts([{ ...BATH, answers: [{ id: 'hat' }], text: { ...BATH.text, mr } }]);
  expect(seen?.text.mr?.answers?.hat).toEqual({ say: ['बरं.'], words: ['चहा*'] });
});
