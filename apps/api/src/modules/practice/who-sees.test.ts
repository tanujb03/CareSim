import { readFileSync } from 'node:fs';
import { ROUTES } from '@caresim/contracts';
import { playTurn, startState } from '@caresim/engine';
import { afterAll, describe, expect, test } from 'vitest';
import type { AttemptDoc, TurnDoc } from '../../data/collections.ts';
import { migrate } from '../../data/migrations.ts';
import { createHandlers } from '../../handlers.ts';
import { memoryCounts } from '../../http/limits.ts';
import type { Session } from '../../http/session.ts';
import { newId } from '../../ids.ts';
import {
  attemptOf,
  BATH,
  FLOOR,
  FROM_DEVICE,
  saveAssignment,
  saveVersion,
  turnOf,
  WAITING,
  withWaiting,
} from '../../test/practice.ts';
import { TEST_KEYS, testDatabase, testServer } from '../../test/server.ts';
import { createIdentity } from '../identity/service.ts';
import { attemptFor, turnsFor } from './view.ts';
import { maySee, VIEWERS, type Viewer, WHO_SEES } from './who-sees.ts';

const database = await testDatabase();
const { db } = database;
await migrate(db);
const identity = createIdentity({
  ...database,
  keys: TEST_KEYS,
  counts: { short: memoryCounts(), long: memoryCounts() },
});
const server = await testServer({ handlers: createHandlers({ ...database, identity }) });
afterAll(async () => {
  await server.close();
  await database.close();
});

test('the table is that of the contract, cell by cell', () => {
  const contract = readFileSync(new URL('../../../../../docs/03-api-contract.md', import.meta.url), 'utf8');
  const section = contract.split('## 6. Who sees what in an attempt')[1]?.split('\n## ')[0] ?? '';
  const rows = section
    .split('\n')
    .filter((line) => line.startsWith('| '))
    .map((line) =>
      line
        .split('|')
        .slice(1, -1)
        .map((cell) => cell.trim()),
    );
  expect(rows.shift()).toEqual([
    'Field',
    'Trainee, during',
    'Trainee, after',
    'Trainer',
    'Assessor',
    'Care supervisor',
  ]);
  expect(Object.values(WHO_SEES).map(([row, cells]) => [row, ...cells])).toEqual(rows);
});

/** A visit with two turns. He was asked for his fear before he had told it, and never told it. */
async function visit(more: Partial<AttemptDoc> = {}) {
  const centreId = newId();
  const person = (role: Session['roles'][number]): Session => ({ userId: newId(), centreId, roles: [role] });
  const [trainee, trainer, stranger] = [person('trainee'), person('trainer'), person('trainer')];
  const version = await saveVersion(db, centreId);
  const batch = { _id: newId(), centreId, name: 'B', status: 'active', rev: 0, frameworkId: newId() };
  await db.collection<{ _id: string }>('batches').insertOne({
    ...batch,
    ...{ trainerIds: [trainer.userId], memberIds: [trainee.userId] },
  });
  const { _id: assignmentId } = await saveAssignment(db, version, { batchId: batch._id });
  const start = attemptOf(version, { centreId, traineeId: trainee.userId });
  const fact = BATH.facts.find(({ visibility }) => visibility === 'hidden')?.id ?? '';
  const [rule = ''] = Object.keys(BATH.text.en?.because ?? {});
  const state = { ...start.state, vars: { ...start.state.vars, trust: 7 } };
  const doc: AttemptDoc = {
    ...start,
    ...{ kind: 'assigned', mode: 'independent', assignmentId, batchId: batch._id, status: 'completed' },
    ...{ n: 2, spokenTurns: 2, garland: ['bloom', 'half'], state: { ...state, turn: 2 } },
    ...more,
  };
  if (doc.kind === 'free') delete doc.batchId; // As `start` makes it.
  const turns: TurnDoc[] = [
    turnOf(doc, {
      ...{ n: 1, text: 'May I sit here?', state: { ...state, turn: 1 }, flower: 'bloom', ran: [{ rule, event: 'x' }] },
      events: [
        { event: 'asked_permission', from: 'words', quote: 'May I', at: 0, certainty: 'clear', applied: true },
        { event: 'named_hidden_fact', from: 'system', fact, applied: true },
      ],
    }),
    turnOf(doc, { n: 2, text: 'I see.', state: doc.state }),
  ];
  await db.collection<AttemptDoc>('attempts').insertOne(doc);
  await db.collection<TurnDoc>('turns').insertMany(turns);
  const path = `/api/v1/attempts/${doc._id}`;
  const read = (as: Session, headers: Record<string, string> = {}) => server.call(path, { as, headers });
  const transcript = (as: Session) => server.call(`${path}/turns`, { as });
  return { doc, turns, fact, rule, trainee, trainer, stranger, person, read, transcript };
}
const because = (rule: string) => BATH.text.en?.because?.[rule];

/** What each viewer really gets, as raw text. Whoever may call no route gets a refusal. */
async function rawFor(viewer: Viewer) {
  const during = viewer === 'traineeDuring';
  const one = await visit(during ? { status: 'active' } : {});
  const as = { traineeDuring: one.trainee, traineeAfter: one.trainee, trainer: one.trainer };
  const who = viewer in as ? as[viewer as keyof typeof as] : one.person(viewer as 'assessor' | 'supervisor');
  const [read, transcript] = [await one.read(who, during ? FROM_DEVICE : {}), await one.transcript(who)];
  return { ...one, raw: read.text + (during ? '' : transcript.text), read, transcript };
}

describe.each(VIEWERS)('%s', (viewer) => {
  const callsRoutes = viewer !== 'assessor' && viewer !== 'supervisor';

  test('own words and replies', async () => {
    const { raw, read } = await rawFor(viewer);
    expect(read.status).toBe(callsRoutes ? 200 : 403);
    expect(raw.includes('May I sit here?')).toBe(callsRoutes);
    expect(raw.includes('Hmm.')).toBe(callsRoutes);
    if (viewer === 'supervisor') expect(maySee(viewer, 'words')).toBe(false);
  });

  test('mood, 1 to 5', async () => {
    const { read } = await rawFor(viewer);
    expect(read.json().mood).toBe(callsRoutes ? 4 : undefined);
  });

  test('exact trust and other numbers: in no answer of this chapter', async () =>
    expect((await rawFor(viewer)).raw).not.toMatch(/"(trust|distress|vars|state)"/));

  test('detected events and reasons', async () => {
    const { raw, rule, read } = await rawFor(viewer);
    const seen = callsRoutes && maySee(viewer, 'events');
    expect([raw.includes('asked_permission'), raw.includes(because(rule) ?? '?')]).toEqual([seen, seen]);
    if (!seen) expect(raw).not.toMatch(/"(events|because|moodChange)"/);
    else
      expect(read.json().turns[0]).toMatchObject({
        events: expect.arrayContaining([{ event: 'asked_permission', quote: 'May I', certainty: 'clear' }]),
        ...{ moodChange: 1, because: [because(rule)] },
      });
  });

  test('INV-01 hidden facts never unlocked', async () => {
    const { raw, fact } = await rawFor(viewer);
    // Even that a guess was right would give it away.
    expect(raw.includes('named_hidden_fact')).toBe(viewer === 'trainer');
    expect(raw).not.toContain(fact);
  });

  test('INV-01 the line that waits for a secret to come out', async () => {
    const { doc, turns } = await visit();
    if (viewer === 'supervisor') return;
    const content = withWaiting(BATH);
    const seen = [attemptFor(viewer, doc, content, turns), turnsFor(viewer, doc, content, turns)];
    expect(JSON.stringify(seen)).not.toContain(WAITING);
  });

  test('INV-01 how it ended, only once it is over', async () => {
    const { state } = attemptOf(await saveVersion(db, newId()), { centreId: newId(), traineeId: newId() });
    const ended = { state: { ...state, ending: 'refused' } };
    const during = viewer === 'traineeDuring';
    const one = await visit(during ? { ...ended, status: 'active' } : ended);
    const line = BATH.text.en?.endings?.refused?.line;
    if (viewer === 'supervisor') return;
    expect(attemptFor(viewer, one.doc, BATH, one.turns).ending).toBe(during ? undefined : line);
  });

  test('the garland: only once it is over, and of a visit that stopped only for the trainee', async () => {
    if (viewer === 'supervisor') return;
    const isOwn = viewer === 'traineeDuring' || viewer === 'traineeAfter';
    const garlandOf = async (status: AttemptDoc['status']) => {
      const one = await visit({ status });
      return attemptFor(viewer, one.doc, BATH, one.turns).garland;
    };
    const all = viewer === 'traineeDuring' ? undefined : ['bloom', 'half'];
    expect(await garlandOf('completed')).toEqual(all);
    for (const status of ['active', 'paused'] as const) expect(await garlandOf(status)).toBeUndefined();
    expect(await garlandOf('stopped')).toEqual(isOwn ? all : undefined);
  });

  test('INV-09 who can read it: told to the trainee alone', async () => {
    const { read } = await rawFor(viewer);
    const isOwn = viewer === 'traineeDuring' || viewer === 'traineeAfter';
    if (isOwn) expect(read.json().trainers).toEqual([]);
    else expect(read.text).not.toContain('"trainers"');
  });

  test('nothing of the rows that later chapters fill, and nothing that is only the server’s', async () =>
    expect((await rawFor(viewer)).raw).not.toMatch(
      /"(feedback|aiResult|signals|photo|strengths|model|prepared|engine|flower|device|claim|openKey|chance|ran|needsPhoto)"/,
    ));
});

test('an assessor sees events, but not that a guess was right. A care supervisor is given no attempt at all', async () => {
  const { doc, turns } = await visit();
  const [first] = turnsFor('assessor', doc, BATH, turns);
  expect(first?.events).toEqual([{ event: 'asked_permission', quote: 'May I', certainty: 'clear' }]);
  expect(() => attemptFor('supervisor', doc, BATH, turns)).toThrow('FORBIDDEN');
  expect(() => turnsFor('supervisor', doc, BATH, turns)).toThrow('FORBIDDEN');
});

test.for([
  ['Suman', BATH, 'misses_wife', 'That is close to his heart, and there is little trust between you now.'],
  [
    'the old age home',
    FLOOR,
    'afraid_of_losing_her_home',
    'That word frightens her, and there is little trust between you now.',
  ],
] as const)(
  'INV-01 %s, named too early and never told: no event and no reason says that it was right',
  async ([, content, fact, says]) => {
    const start = startState(content);
    const early = { ...start, vars: { ...start.vars, trust: 1 } };
    const played = playTurn(content, early, [
      { event: 'acknowledged_feeling', from: 'words', quote: 'I see', at: 0, certainty: 'clear' },
      { event: 'named_hidden_fact', from: 'system', at: 3, fact },
    ]);
    if (!played.ok) throw new Error('The rules do not settle');
    const { state, events, ran } = played;
    expect(state.facts).not.toContain(fact);
    const doc = { state, language: 'en', status: 'completed', spokenTurns: 1 } as const;
    const attempt = attemptOf(await saveVersion(db, newId()), { centreId: newId(), traineeId: newId() });
    const turn = turnOf(attempt, { state, events, ran });
    for (const viewer of ['traineeAfter', 'assessor'] as const) {
      const said = JSON.stringify(turnsFor(viewer, doc, content, [turn]));
      expect(said).not.toContain('named_hidden_fact');
      expect(said).not.toContain(says);
      // What else happened in the same turn keeps its reason.
      expect(said).toContain('acknowledged_feeling');
      expect(turnsFor(viewer, doc, content, [turn])[0]?.because?.length).toBeGreaterThan(0);
      const alone = { ...turn, events: events.slice(1), ran: ran.filter(({ event }) => event === 'named_hidden_fact') };
      expect(turnsFor(viewer, doc, content, [alone])[0]).toMatchObject({ events: [], because: [] });
    }
    const trainer = JSON.stringify(turnsFor('trainer', doc, content, [turn]));
    expect(trainer).toContain('named_hidden_fact');
    expect(trainer).toContain(says);
    // Told later in the visit after all, the trainee may read it too.
    const told = { ...doc, state: { ...state, facts: [fact] } };
    expect(JSON.stringify(turnsFor('traineeAfter', told, content, [turn]))).toContain(says);
  },
);

test('INV-01: an author’s own event whose ID or name holds a secret never told is left out, with its reasons', async () => {
  const [start, en, hi] = [startState(FLOOR), FLOOR.text.en, FLOOR.text.hi];
  if (!en || !hi) throw new Error('The scenario has no words');
  const [byId, byName, harmless] = ['said_the_leg_hurts', 'guessed', 'sang_a_song'] as const;
  const quotes = { [byId]: 'there it hurts', [byName]: 'I know why', [harmless]: 'la la' };
  const named = (names: readonly string[]) =>
    Object.fromEntries([byId, byName, harmless].map((id, i) => [id, { name: names[i] ?? '', meaning: '' }]));
  const reasons = { r_id: 'You were right there.', r_name: 'You knew it at once.', r_song: 'She likes songs.' };
  const content = {
    ...FLOOR,
    text: {
      en: {
        ...en,
        events: { ...en.events, ...named(['Said it', 'Guessed', 'Sang']) },
        because: { ...en.because, ...reasons },
      },
      // The visit is in English. The name in another language tells it just as well.
      hi: { ...hi, events: { ...hi.events, ...named(['कहा', 'पैर में दर्द पहचाना', 'गाया']) } },
    },
  };
  const attempt = attemptOf(await saveVersion(db, newId()), { centreId: newId(), traineeId: newId() });
  const turn = turnOf(attempt, {
    state: start,
    events: Object.entries(quotes).map(([event, quote]) => ({
      ...{ event, from: 'words' as const, quote, at: 0, certainty: 'clear' as const, applied: true },
    })),
    ran: [
      { rule: 'r_id', event: byId },
      { rule: 'r_name', event: byName },
      { rule: 'r_song', event: harmless },
    ],
  });
  const shownTo = (viewer: Viewer, facts: string[] = []) =>
    turnsFor(viewer, { state: { ...start, facts }, language: 'en', status: 'completed', spokenTurns: 1 }, content, [
      turn,
    ])[0];

  for (const viewer of ['traineeAfter', 'assessor'] as const)
    expect(shownTo(viewer), viewer).toMatchObject({
      events: [{ event: harmless, quote: 'la la' }],
      because: [reasons.r_song],
    });
  // The trainer sees all of it, and so does a trainee who was told in the end.
  const all = { events: [{ event: byId }, { event: byName }, { event: harmless }], because: Object.values(reasons) };
  expect(shownTo('trainer')).toMatchObject(all);
  expect(
    shownTo(
      'traineeAfter',
      FLOOR.facts.map(({ id }) => id),
    ),
  ).toMatchObject(all);
});

test('a fact that he has told may be named', async () => {
  const { fact } = await visit();
  const told = await visit({
    state: { ...attemptOf(await saveVersion(db, newId()), { centreId: '', traineeId: '' }).state, facts: [fact] },
  });
  expect((await told.transcript(told.trainee)).text).toContain('named_hidden_fact');
});

test('INV-07 while it is open, a trainer gets the stub, and nobody a transcript', async () => {
  for (const status of ['active', 'paused'] as const) {
    const { doc, trainee, trainer, read, transcript } = await visit({ status });
    const stub = { id: doc._id, title: BATH.text.en?.title, startedAt: doc.startedAt.toISOString(), elsewhere: true };
    expect((await read(trainer)).json()).toEqual(stub);
    expect((await read(trainer, FROM_DEVICE)).json()).toEqual(stub);
    for (const who of [trainee, trainer]) {
      const { status: http, json } = await transcript(who);
      expect([http, json().code, json().details]).toEqual([409, 'INVALID_STATE', { status }]);
    }
  }
});

test('a trainer sees free practice only once it is shared, and only while they train that person', async () => {
  const own = { kind: 'free' as const, mode: 'free' as const };
  const alone = await visit({ ...own });
  for (const ask of [alone.read, alone.transcript]) expect((await ask(alone.trainer)).status).toBe(404);
  const shown = await visit({ ...own, shared: true });
  for (const ask of [shown.read, shown.transcript]) {
    expect((await ask(shown.trainer)).status).toBe(200);
    expect((await ask(shown.stranger)).status).toBe(404);
  }
  await db.collection('batches').updateOne({ memberIds: shown.trainee.userId }, { $set: { memberIds: [] } });
  expect((await shown.transcript(shown.trainer)).status).toBe(404);
  // What was set stays with its batch, also when the trainee has left it.
  const set = await visit();
  await db.collection('batches').updateOne({ memberIds: set.trainee.userId }, { $set: { memberIds: [] } });
  expect((await set.transcript(set.trainer)).status).toBe(200);
});

test('no route that gives an attempt is open to an assessor or a care supervisor', () => {
  for (const id of ['attempts.get', 'attempts.transcript', 'attempts.turn', 'attempts.savedTurn'] as const)
    expect(ROUTES[id].roles).toEqual(['trainee', 'trainer', 'reviewer']);
});
