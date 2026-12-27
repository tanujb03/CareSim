import type { Thought } from '@caresim/ai';
import { type CopilotScreen, nameKey } from '@caresim/contracts';
import { afterAll, afterEach, expect, test } from 'vitest';
import { setNow } from '../../clock.ts';
import type { CopilotRunDoc } from '../../data/collections.ts';
import { migrate } from '../../data/migrations.ts';
import { toApiError } from '../../http/errors.ts';
import { memoryCounts } from '../../http/limits.ts';
import type { Session } from '../../http/session.ts';
import { newId } from '../../ids.ts';
import { attemptOf, saveVersion } from '../../test/practice.ts';
import { testDatabase } from '../../test/server.ts';
import { type CopilotMind, mindFrom } from './mind.ts';
import { type Budget, createRuns } from './runs.ts';

const { db, close } = await testDatabase();
await migrate(db);
afterEach(() => setNow());
afterAll(() => close());

type Control = CopilotScreen['controls'][number];
const control = (id: string, label: string, more: Partial<Control> = {}): Control => ({
  ...{ id, label, kind: 'button', risk: 'safe', state: { disabled: false }, describe: 'Does it.' },
  ...more,
});
const NEW = control('batches.new', 'New batch');
const NAME = control('batches.name', 'Name', { kind: 'text', risk: 'change' });
const SAVE = control('batches.create', 'Save', { risk: 'change' });
const ARCHIVE = control('batches.archive.id-1', 'Archive [group 1]', { risk: 'critical' });
const BATCHES: CopilotScreen = { page: '/centre/batches', language: 'en', text: 'Batches', controls: [NEW] };
const FORM: CopilotScreen = { ...BATCHES, controls: [NEW, NAME, SAVE, ARCHIVE] };

const press = (id: string) => ({ action: 'click' as const, control: id, value: null });
const type = (id: string, value: string) => ({ action: 'type' as const, control: id, value });
const OK = { ok: true };

type Told = { event: string; data: Record<string, unknown> };
/** Somebody with a Copilot that thinks these thoughts, one after another. */
function person(thoughts: readonly Partial<Thought>[], more: { mind?: CopilotMind; budget?: Budget } = {}) {
  const caller: Session = { userId: newId(), centreId: newId(), roles: ['manager'] };
  const mind = mindFrom(thoughts);
  const counts = memoryCounts();
  const runs = createRuns({ db, identity: { languageOf: async () => 'en' }, mind, counts, ...more });
  const id = newId();
  const hear = async (work: (tell: (event: string, data: unknown) => void) => Promise<void>) => {
    const told: Told[] = [];
    try {
      await work((event, data) => void told.push({ event, data: data as Told['data'] }));
    } catch (error) {
      const { code, details } = toApiError(error);
      return [{ event: code, data: details ?? {} }];
    }
    return told;
  };
  return {
    ...{ caller, runs, id, asked: mind.asked },
    start: (screen = BATCHES, runId = id, request = 'Make a batch called Dawn') =>
      hear((tell) => runs.start(caller, { id: runId, request, speed: 'show_me', ...screen }, tell)),
    step: (n: number, screen = FORM, result: { ok: boolean; why?: string } = OK, answer?: string, by = caller) =>
      hear((tell) => runs.step(by, id, { n, result, ...screen, ...(answer === undefined ? {} : { answer }) }, tell)),
    saved: () => db.collection<CopilotRunDoc>('copilotRuns').findOne({ _id: id }),
  };
}

test('one thought gives several steps, and they go out one at a time, each on the newest page', async () => {
  const { start, step, asked, saved } = person([
    { next: 'steps', steps: [press('batches.new')], changes: 2 },
    { next: 'steps', steps: [type('batches.name', 'Dawn'), press('batches.create')], changes: 2 },
    { next: 'done' },
  ]);
  expect(await start()).toEqual([{ event: 'step', data: { n: 1, action: 'click', controlId: 'batches.new' } }]);
  expect(await step(1)).toEqual([
    { event: 'step', data: { n: 2, action: 'type', controlId: 'batches.name', value: 'Dawn' } },
  ]);
  expect(asked).toHaveLength(2);
  expect(await step(2)).toMatchObject([{ event: 'step', data: { n: 3, controlId: 'batches.create' } }]);
  // The third step needed no thought.
  expect(asked).toHaveLength(2);
  expect(await step(3)).toEqual([{ event: 'done', data: { summary: 'Done.' } }]);
  expect(asked[2]?.done).toEqual([
    'Pressed “New batch”: Done',
    'Typed “Dawn” into “Name”: Done',
    'Pressed “Save”: Done',
  ]);
  expect(await saved()).toMatchObject({ status: 'done', n: 3, calls: 3, kept: [] });
});

test('a step naming a control that is not on the screen never reaches the browser', async () => {
  const { start, asked } = person([
    { next: 'steps', steps: [press('people.remove')] },
    { next: 'steps', steps: [press('made.up')] },
    { next: 'steps', steps: [press('batches.new')] },
  ]);
  // Twice nothing that is there: it ends, and no name of a control has gone out.
  expect(await start()).toEqual([{ event: 'done', data: { summary: 'I stopped before it was finished.' } }]);
  expect(asked).toHaveLength(2);
  const other = person([
    { next: 'steps', steps: [press('made.up')] },
    { next: 'steps', steps: [press('batches.new')] },
  ]);
  expect(await other.start()).toMatchObject([{ event: 'step', data: { controlId: 'batches.new' } }]);
});

test('INV-10 a critical control is never a step: the person is asked to press, and nothing is kept behind it', async () => {
  const { start, saved } = person([{ next: 'steps', steps: [press(ARCHIVE.id), press(SAVE.id)] }]);
  expect(await start(FORM)).toEqual([
    { event: 'handover', data: { controlId: ARCHIVE.id, why: 'Please press this yourself' } },
  ]);
  expect(await saved()).toMatchObject({ status: 'waiting_for_person', kept: [], steps: [] });
});

test('kept steps are thrown away when the person changed something, a step failed, or the page is another', async () => {
  const two = { next: 'steps' as const, steps: [press('batches.new'), press('batches.create')] };
  for (const [screen, result] of [
    [FORM, { ok: false, why: 'page_changed' }],
    [FORM, { ok: false, why: 'out_of_reach' }],
    [{ ...FORM, page: '/centre/people' }, OK],
  ] as const) {
    const { start, step, asked } = person([two, { next: 'done' }]);
    await start();
    expect(await step(1, screen, result)).toMatchObject([{ event: 'done' }]);
    expect(asked).toHaveLength(2);
    expect(asked[1]?.because).toMatch(/person|did not work|last page/);
  }
});

test('more than two changes: a plan goes first, also when the model says that there are fewer', async () => {
  const second = control('batches.course', 'Course', { kind: 'choice', risk: 'change' });
  const screen = { ...FORM, controls: [...FORM.controls, second] };
  const steps = [
    type('batches.name', 'Dawn'),
    { action: 'choose' as const, control: second.id, value: 'HSS' },
    press('batches.create'),
  ];
  const told = await person([{ next: 'steps', steps, changes: 0 }]).start(screen);
  expect(told.map(({ event }) => event)).toEqual(['plan', 'step']);
  expect(told[0]?.data).toEqual({
    steps: ['Typed “Dawn” into “Name”', 'Chose “HSS” for “Course”', 'Pressed “Save”'],
  });
  const own = await person([{ next: 'steps', steps: steps.slice(0, 1), changes: 4, plan: ['A', 'B'] }]).start(screen);
  expect(own[0]).toEqual({ event: 'plan', data: { steps: ['A', 'B'] } });
});

test('it asks, waits for the answer, and goes on with it', async () => {
  const { start, step, asked, saved } = person([
    { next: 'ask', words: 'Which one?', choices: ['[group 1]', '[group 2]'] },
    { next: 'steps', steps: [press('batches.new')] },
  ]);
  expect(await start()).toEqual([
    { event: 'ask', data: { question: 'Which one?', options: ['[group 1]', '[group 2]'] } },
  ]);
  expect(await step(0, BATCHES)).toEqual([{ event: 'INVALID_STATE', data: { status: 'asking' } }]);
  expect(await step(0, BATCHES, OK, '[group 2]')).toMatchObject([{ event: 'step', data: { n: 1 } }]);
  expect(asked[1]?.answers).toEqual([{ question: 'Which one?', answer: '[group 2]' }]);
  expect(await saved()).not.toHaveProperty('asked');
});

test('asked about health it gives no advice, whatever the model wrote', async () => {
  const [told] = await person([{ next: 'health', words: 'Give him two tablets' }]).start();
  expect(told?.event).toBe('done');
  expect(told?.data.summary).toContain('112');
  expect(JSON.stringify(told)).not.toContain('tablets');
});

test('INV-11 it is off while an independent visit is open, also a paused one, and on again afterwards', async () => {
  const { caller, start, step } = person([{ next: 'steps', steps: [press('batches.new')] }, { next: 'done' }]);
  const { userId, centreId = '' } = caller;
  const visit = attemptOf(await saveVersion(db, centreId), { centreId, traineeId: userId, mode: 'independent' });
  await start();
  for (const status of ['active', 'paused'] as const) {
    await db
      .collection<{ _id: string }>('attempts')
      .replaceOne({ _id: visit._id }, { ...visit, status }, { upsert: true });
    expect(await start(BATCHES, newId())).toEqual([{ event: 'COPILOT_OFF', data: {} }]);
    expect(await step(1)).toEqual([{ event: 'COPILOT_OFF', data: {} }]);
  }
  await db.collection<{ _id: string }>('attempts').updateOne({ _id: visit._id }, { $set: { status: 'completed' } });
  expect(await step(1)).toMatchObject([{ event: 'done' }]);
});

test('the same sent again hears the same, costs no thought, and does no step twice', async () => {
  const { start, step, asked } = person([
    { next: 'steps', steps: [press('batches.new'), press('batches.create')] },
    { next: 'done' },
  ]);
  const first = await start();
  expect(await start()).toEqual(first);
  const second = await step(1);
  expect(await step(1)).toEqual(second);
  expect(asked).toHaveLength(1);
  // An older one, or one that has not been told yet.
  expect(await step(0)).toMatchObject([{ event: 'INVALID_STATE' }]);
  expect(await step(3)).toMatchObject([{ event: 'INVALID_STATE' }]);
});

test('two answers at once: one is worked out, the other is refused', async () => {
  const { start, step, asked } = person([
    { next: 'steps', steps: [press('batches.new')] },
    { next: 'steps', steps: [press('batches.create')] },
    { next: 'steps', steps: [press('batches.create')] },
  ]);
  await start();
  const both = await Promise.all([step(1, FORM, OK), step(1, FORM, { ok: false, why: 'x' })]);
  expect(both.map(([one]) => one?.event).sort()).toEqual(['INVALID_STATE', 'step']);
  expect(asked).toHaveLength(2);
});

test('stopped while the model thinks: what it thought is not told, and nothing goes on', async () => {
  let think = (_: Partial<Thought>) => {};
  const slow: CopilotMind = () =>
    new Promise((done) => {
      think = (data) => done({ ok: true, by: { provider: 'groq', model: 'x' }, data: { ...EMPTY, ...data } });
    });
  const { start, step, runs, caller, id, saved } = person([], { mind: slow });
  const told = start();
  await expect.poll(async () => (await saved())?.status).toBe('working');
  await expect.poll(() => think.length).toBe(1);
  expect(await runs.stop(caller, id, { by: 'person' })).toMatchObject({ status: 'stopped', steps: [] });
  think({ next: 'steps', steps: [press('batches.new')] });
  expect(await told).toEqual([{ event: 'INVALID_STATE', data: { status: 'stopped' } }]);
  expect(await step(0)).toMatchObject([{ event: 'INVALID_STATE' }]);
});
const EMPTY: Thought = { next: 'cannot', steps: [], words: '', choices: [], changes: 0, plan: [] };

test('a person has 5 requests a day, and everybody together 60 calls. It says when, and not why', async () => {
  const thoughts = Array<Partial<Thought>>(20).fill({ next: 'done' });
  const one = person(thoughts);
  for (let n = 0; n < 5; n++) expect(await one.start(BATCHES, newId())).toMatchObject([{ event: 'done' }]);
  const [refused] = await one.start(BATCHES, newId());
  expect(refused).toEqual({ event: 'AI_BUSY', data: { until: expect.stringMatching(/^\d{4}-.*Z$/) } });
  expect(one.asked).toHaveLength(5);
  // The next day.
  setNow(new Date(Date.now() + 25 * 3_600_000));
  expect(await one.start(BATCHES, newId())).toMatchObject([{ event: 'done' }]);

  setNow();
  const all = person(thoughts, { budget: { requests: 100, calls: 2 } });
  await all.start(BATCHES, newId());
  await all.start(BATCHES, newId());
  expect(await all.start(BATCHES, newId())).toMatchObject([{ event: 'AI_BUSY', data: { until: expect.any(String) } }]);
  expect(all.asked).toHaveLength(2);
});

test('nobody else can go on with a run, stop it, or see it. The list is one’s own', async () => {
  const { start, step, runs, caller, id } = person([
    { next: 'steps', steps: [press('batches.new')] },
    { next: 'done' },
  ]);
  await start();
  const stranger: Session = { ...caller, userId: newId() };
  expect(await step(1, FORM, OK, undefined, stranger)).toEqual([{ event: 'NOT_FOUND', data: {} }]);
  await expect(runs.stop(stranger, id, { by: 'person' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  expect(await runs.list(stranger, { limit: 10 })).toEqual({ items: [] });
  expect(await runs.list(caller, { limit: 10 })).toMatchObject({
    items: [
      { id, request: 'Make a batch called Dawn', status: 'working', steps: [{ n: 1, did: 'Pressed “New batch”' }] },
    ],
  });
});

test('no text of a page is saved', async () => {
  const { start, saved } = person([{ next: 'steps', steps: [press('batches.new')] }]);
  await start({ ...BATCHES, text: 'Something private on the page' });
  expect(JSON.stringify(await saved())).not.toContain('private');
});

test('a name that is on no page goes to the model as a mark, and to the browser as it was typed', async () => {
  const { caller, start, step, asked, runs, id } = person([
    { next: 'steps', steps: [type('people.search', '[person 1]')] },
    { next: 'ask', words: 'Is it [name 4] or [person 1]?', choices: ['[person 1]'] },
    { next: 'done' },
  ]);
  const { centreId = '' } = caller;
  const rohit = { _id: newId(), centreId, userId: newId(), name: 'Rohit Sane', nameKey: nameKey('Rohit Sane') };
  await db.collection<{ _id: string }>('memberships').insertOne(rohit);
  const search = control('people.search', 'Search people', { kind: 'text' });
  const screen = { ...BATCHES, page: '/centre/people', controls: [search] };
  expect(await start(screen, id, 'Find Rohit')).toMatchObject([{ event: 'step', data: { value: 'Rohit' } }]);
  expect(await step(1, screen)).toEqual([
    { event: 'ask', data: { question: 'Is it [name 4] or Rohit?', options: ['Rohit'] } },
  ]);
  expect(await step(1, screen, OK, 'Rohit Sane')).toMatchObject([{ event: 'done' }]);
  const seen = JSON.stringify(asked);
  expect(seen).toContain('Find [person 1]');
  for (const name of ['Rohit', 'Sane']) expect(seen).not.toContain(name);
  expect(await runs.list(caller, { limit: 1 })).toMatchObject({ items: [{ request: 'Find Rohit' }] });
});
