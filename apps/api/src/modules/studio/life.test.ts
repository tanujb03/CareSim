import { readFileSync } from 'node:fs';
import type { CentreRole, RouteId, Scenario, ScenarioContent } from '@caresim/contracts';
import { ROUTES } from '@caresim/contracts';
import { afterAll, describe, expect, test } from 'vitest';
import type { VersionDoc } from '../../data/collections.ts';
import { migrate } from '../../data/migrations.ts';
import { createHandlers } from '../../handlers.ts';
import type { Session } from '../../http/session.ts';
import { newId } from '../../ids.ts';
import { signInServer } from '../../test/people.ts';
import { BATH } from '../../test/practice.ts';
import { testDatabase, testServer } from '../../test/server.ts';
import { saveScenario, WITHOUT_GOALS } from '../../test/studio.ts';
import { ACTS, type Act, LIFE, type Status, whyNot } from './life.ts';

const database = await testDatabase();
const { db, client } = database;
await migrate(db);
const signIn = await signInServer(database);
const { person, identity } = signIn;
const server = await testServer({
  handlers: createHandlers({ client, db, identity }),
  // This file calls far more often than a person may.
  limiter: { count: async () => undefined, tryOut: (_, __, work) => work() },
});
afterAll(async () => {
  await server.close();
  await signIn.server.close();
  await database.close();
});

/** Large enough to be a version. Only what is sent, approved or published has to be a real scenario. */
const SMALL: ScenarioContent = { ...WITHOUT_GOALS, events: [], rules: [], text: {} };
const IS_CHECKED: readonly Act[] = ['submit', 'approve', 'publish'];

const STATUSES: readonly Status[] = ['draft', 'in_review', 'approved', 'published', 'suspended', 'retired'];

/** The table of the design, read from the document itself. Each act is the row it belongs to. */
const design = readFileSync(new URL('../../../../../docs/02-system-design.md', import.meta.url), 'utf8');
const rows = (design.split('### 5.1 Scenario version')[1]?.split('### 5.2')[0] ?? '')
  .split('\n')
  .filter((line) => /^\| [a-z–]/.test(line))
  .map((line) => line.split('|').map((cell) => cell.trim()))
  .map(([, from = '', to = '', who = '']) => ({ from: from.split(', '), to, who }));
const WHO: Readonly<Record<string, readonly string[]>> = {
  Trainer: ['trainer'],
  'Its author': ['author'],
  'Content reviewer': ['reviewer'],
  'Content reviewer, not the author': ['reviewer'],
  'Its author, any content reviewer, centre manager': ['author', 'reviewer', 'manager'],
  'Its author, centre manager': ['author', 'manager'],
};

test('the table is the one of the design, section 5.1, and has nothing else', () => {
  const written = rows
    // A new draft has no version before it. The direct way is no act of anybody: it is tested in review.test.ts.
    .filter(({ from, who }) => from[0] !== '–' && who !== 'System')
    .map(({ from, to, who }) => ({ from, to, by: WHO[who], notByWriters: who.includes('not the author') }));
  expect(written).toHaveLength(8);
  const built = ACTS.filter((act) => act !== 'save').map((act) => {
    const { from, to, by, notByWriters = false } = LIFE[act];
    // The design does not say it of restoring. The contract does: SEPARATION_OF_DUTY is one of its errors.
    return { from, to, by, notByWriters: notByWriters && act !== 'restore' };
  });
  const sorted = (list: unknown[]) => list.map((one) => JSON.stringify(one)).sort();
  expect(sorted(built)).toEqual(sorted(written));
});

const ROUTE_OF: Readonly<Record<Act, readonly [RouteId, unknown?]>> = {
  save: ['versions.save', { rev: 0, content: SMALL }],
  submit: ['versions.submit', {}],
  return: ['versions.decide', { rev: 0, decision: 'return', reason: 'The ending is too easy', languages: [] }],
  approve: ['versions.decide', { rev: 0, decision: 'approve', reason: 'Safe to teach', languages: ['en'] }],
  publish: ['versions.publish'],
  suspend: ['versions.suspend', { reason: 'The answer can sound like a joke' }],
  restore: ['versions.restore', { reason: 'Mended' }],
  retire: ['versions.retire'],
  discard: ['versions.discard'],
};
async function call(as: Session, act: Act, { scenarioId, n }: VersionDoc) {
  const [id, body] = ROUTE_OF[act];
  const { method, path } = ROUTES[id];
  const answer = await server.call(path.replace(':id', scenarioId).replace(':n', String(n)), {
    ...{ method, as, headers: { 'x-confirm': 'any' } },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const { code, details } = answer.status >= 400 ? answer.json() : { code: undefined, details: undefined };
  return { status: answer.status, code, details };
}
const nowOf = async ({ _id }: VersionDoc) =>
  (await db.collection<VersionDoc>('scenarioVersions').findOne({ _id }))?.status ?? 'removed';

/** As the page is told, by the list and by the one scenario. */
async function isMine(as: Session, { scenarioId, n }: VersionDoc): Promise<boolean | undefined> {
  const all = await server.call(ROUTES['scenarios.list'].path, { as });
  const one = await server.call(ROUTES['scenarios.get'].path.replace(':id', scenarioId), { as });
  expect([all.status, one.status]).toEqual(as.roles.includes('trainee') ? [403, 403] : [200, 200]);
  if (one.status === 403) return false;
  const of = (scenario: Scenario | undefined) => scenario?.versions.find((version) => version.n === n)?.mine;
  expect(of(all.json().items.find(({ id }: Scenario) => id === scenarioId))).toBe(of(one.json()));
  return of(one.json());
}

const { centreId, ...author } = await person({ roles: ['trainer'] });
const works = async (...roles: CentreRole[]): Promise<Session> => {
  const { userId } = await person({ roles, centreId });
  return { userId, centreId, roles };
};
/** Who may do what, once more and by hand: the table's words, for each kind of person. */
const PEOPLE: readonly (readonly [name: string, who: Session, is: readonly string[]])[] = [
  ['the author', { userId: author.userId, centreId, roles: ['trainer'] }, ['trainer', 'author']],
  ['another trainer', await works('trainer'), ['trainer']],
  ['a reviewer', await works('reviewer'), ['reviewer']],
  ['a manager', await works('manager'), ['manager']],
  [
    'the author as a reviewer',
    { userId: author.userId, centreId, roles: ['trainer', 'reviewer'] },
    ['trainer', 'author', 'reviewer'],
  ],
  ['another trainer and reviewer', await works('trainer', 'reviewer'), ['trainer', 'reviewer']],
  ['a trainee', await works('trainee'), []],
];

describe.each(PEOPLE)('every act in every state, by %s', (name, who, is) => {
  test('the page is told "mine" of exactly the versions they count as the author of', async () => {
    for (const status of STATUSES) {
      const version = await saveScenario(db, { centreId, authorId: author.userId, status, content: SMALL });
      expect([status, await isMine(who, version)]).toEqual([status, is.includes('author')]);
    }
  });
  test.each(ACTS)('%s', { timeout: 60_000 }, async (act) => {
    for (const status of STATUSES) {
      const content = IS_CHECKED.includes(act) ? BATH : SMALL;
      const version = await saveScenario(db, { centreId, authorId: author.userId, status, content });
      const { from, to, by } = LIFE[act];
      const own = name === 'the author as a reviewer' && (act === 'approve' || act === 'restore');
      const why = !by.some((one) => is.includes(one))
        ? 'FORBIDDEN'
        : !from.includes(status)
          ? 'INVALID_STATE'
          : own
            ? 'SEPARATION_OF_DUTY'
            : undefined;
      const answer = await call(who, act, version);
      const where = `${act} of ${status}`;
      expect([where, answer.code]).toEqual([where, why]);
      expect([where, await nowOf(version)]).toEqual([where, why ? status : to]);
      if (why === 'INVALID_STATE') expect(answer.details).toEqual({ status });
    }
  });
});

test('whyNot says no to a role the table does not name, whatever else fits', () => {
  for (const act of ACTS)
    for (const status of STATUSES)
      expect(
        whyNot(act, status, { roles: ['assessor', 'supervisor', 'operator'], isAuthor: true, hasWritten: true }),
      ).toBe('FORBIDDEN');
});

test.each([
  ['was removed', { status: 'removed' }],
  ['was invited again and has not come back', { status: 'invited' }],
  ['has another role now', { roles: ['reviewer'] }],
])('the draft of a trainer who %s belongs to every trainer, or it would block the scenario', async (_, to) => {
  const gone = await person({ roles: ['trainer'], centreId });
  const [, trainer] = PEOPLE[1] ?? [];
  if (!trainer) throw new Error('Nobody');
  const version = await saveScenario(db, { centreId, authorId: gone.userId, status: 'draft', content: SMALL });
  expect((await call(trainer, 'discard', version)).code).toBe('FORBIDDEN');
  expect(await isMine(trainer, version)).toBe(false);
  await db.collection<{ _id: string }>('memberships').updateOne({ _id: gone.membershipId }, { $set: to });
  // Working in another centre does not count here.
  await signIn.joins({ userId: gone.userId, centreId: newId(), membershipId: newId(), roles: ['trainer'] });
  const [, reviewer] = PEOPLE[2] ?? [];
  expect(await isMine(trainer, version)).toBe(true);
  expect(reviewer && (await isMine(reviewer, version))).toBe(false);
  expect((await call(trainer, 'discard', version)).status).toBe(204);
});

test('what somebody who has left had published is still not everybody’s to pause or retire', async () => {
  const [, trainer] = PEOPLE[1] ?? [];
  if (!trainer) throw new Error('Nobody');
  const version = await saveScenario(db, { centreId, authorId: newId(), status: 'published', content: SMALL });
  for (const act of ['suspend', 'retire'] as const) expect((await call(trainer, act, version)).code).toBe('FORBIDDEN');
});

test('version 2 of a colleague’s scenario belongs to whoever made it, and not to who made the first', async () => {
  const [, trainer] = PEOPLE[1] ?? [];
  if (!trainer) throw new Error('Nobody');
  const first = await saveScenario(db, { centreId, authorId: author.userId, status: 'published', content: SMALL });
  const path = ROUTES['versions.create'].path.replace(':id', first.scenarioId);
  const made = await server.call(path, { method: 'POST', as: trainer, body: JSON.stringify({ from: 1 }) });
  expect(made.status).toBe(201);
  const second: VersionDoc = { ...first, n: 2, _id: made.json().id };
  const colleague: Session = { userId: author.userId, centreId, roles: ['trainer'] };
  expect([await isMine(trainer, first), await isMine(trainer, second)]).toEqual([false, true]);
  expect([await isMine(colleague, first), await isMine(colleague, second)]).toEqual([true, false]);
  expect((await call(colleague, 'discard', second)).code).toBe('FORBIDDEN');
  expect((await call(trainer, 'discard', second)).status).toBe(204);
});

const CRITICAL = ['approve', 'return', 'publish', 'suspend', 'restore', 'retire', 'discard'] as const;
test.each(CRITICAL)('INV-10: %s needs a person’s press, and the Copilot never completes it', async (act) => {
  const status = LIFE[act].from[0] ?? 'draft';
  const version = await saveScenario(db, { centreId, authorId: author.userId, status });
  const [id, body] = ROUTE_OF[act];
  const path = ROUTES[id].path.replace(':id', version.scenarioId).replace(':n', '1');
  // Every role at once, and nothing of it written by them. So only the press is missing.
  const roles = ['trainer', 'reviewer', 'manager'] as const;
  const { userId } = await person({ roles: [...roles], centreId });
  const as = { userId: act === 'discard' ? author.userId : userId, centreId, roles };
  const sent = { method: 'POST', as, ...(body === undefined ? {} : { body: JSON.stringify(body) }) };
  expect((await server.call(path, sent)).json().code).toBe('CONFIRMATION_REQUIRED');
  const byCopilot = { 'x-confirm': 'any', 'x-acting': 'copilot' };
  expect((await server.call(path, { ...sent, headers: byCopilot })).json().code).toBe('COPILOT_FORBIDDEN');
  expect(await nowOf(version)).toBe(status);
  expect((await server.call(path, { ...sent, headers: { 'x-confirm': 'any' } })).status).toBeLessThan(300);
});
