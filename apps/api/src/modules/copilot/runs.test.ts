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
import { attemptOf, BATH, saveVersion } from '../../test/practice.ts';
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
  expect(await step(3)).toEqual([
    { event: 'done', data: { summary: 'On the page, but not confirmed: Pressed “Save”.' } },
  ]);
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
  expect(await start()).toEqual([
    { event: 'done', data: { summary: 'I stopped before it was finished. Nothing was changed.' } },
  ]);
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
    { event: 'handover', data: { n: 1, controlId: ARCHIVE.id, why: 'Please press this yourself' } },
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
    { event: 'ask', data: { n: 1, question: 'Which one?', options: ['[group 1]', '[group 2]'] } },
  ]);
  expect(await step(1, BATCHES)).toEqual([{ event: 'INVALID_STATE', data: { status: 'asking' } }]);
  expect(await step(1, BATCHES, OK, '[group 2]')).toMatchObject([{ event: 'step', data: { n: 2 } }]);
  expect(asked[1]?.answers).toEqual([{ question: 'Which one?', answer: '[group 2]' }]);
  expect(await saved()).not.toHaveProperty('asked');
});

test('each question has its own number, so the same answer to a second one is heard as an answer to that one', async () => {
  const { start, step, asked, saved } = person([
    { next: 'ask', words: 'Save it?' },
    { next: 'ask', words: 'And open it?' },
    { next: 'steps', steps: [press(ARCHIVE.id)] },
    { next: 'done' },
  ]);
  expect(await start()).toMatchObject([{ event: 'ask', data: { n: 1 } }]);
  expect(await step(1, BATCHES, OK, 'Yes')).toMatchObject([{ event: 'ask', data: { n: 2, question: 'And open it?' } }]);
  // Sent again, because the answer was lost on its way: it hears the same, and nobody is asked a third time.
  expect(await step(1, BATCHES, OK, 'Yes')).toMatchObject([{ event: 'ask', data: { n: 2 } }]);
  expect(asked).toHaveLength(2);
  expect(await step(2, FORM, OK, 'Yes')).toMatchObject([{ event: 'handover', data: { n: 3 } }]);
  expect((await saved())?.answers).toEqual([
    { question: 'Save it?', answer: 'Yes' },
    { question: 'And open it?', answer: 'Yes' },
  ]);
  // The person has pressed it.
  expect(await step(3, FORM)).toMatchObject([{ event: 'done' }]);
});

test('a run is deleted 7 days after it began, also one that broke off: that is saved before a model is asked', async () => {
  setNow(new Date('2027-01-01T10:00:00Z'));
  let first: CopilotRunDoc | null | undefined;
  const { start, saved } = person([], {
    mind: async () => {
      first = await saved();
      return { ok: false, why: 'failing' };
    },
  });
  expect(await start()).toMatchObject([{ event: 'AI_BUSY' }]);
  expect(first).toMatchObject({ status: 'working', deleteBy: new Date('2027-01-08T10:00:00Z') });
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
const EMPTY: Thought = { next: 'cannot', why: 'none', steps: [], words: '', choices: [], changes: 0, plan: [] };

test('a person has 5 requests a day, and everybody together 60 calls. It says when, and not why', async () => {
  const thoughts = Array<Partial<Thought>>(20).fill({ next: 'done' });
  const one = person(thoughts);
  for (let n = 0; n < 5; n++) expect(await one.start(BATCHES, newId())).toMatchObject([{ event: 'done' }]);
  const [refused] = await one.start(BATCHES, newId());
  expect(refused).toEqual({ event: 'AI_BUSY', data: { usedUp: true, until: expect.stringMatching(/^\d{4}-.*Z$/) } });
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
    { event: 'ask', data: { n: 2, question: 'Is it [name 4] or Rohit?', options: ['Rohit'] } },
  ]);
  expect(await step(2, screen, OK, 'Rohit Sane')).toMatchObject([{ event: 'done' }]);
  const seen = JSON.stringify(asked);
  expect(seen).toContain('Find [person 1]');
  for (const name of ['Rohit', 'Sane']) expect(seen).not.toContain(name);
  expect(await runs.list(caller, { limit: 1 })).toMatchObject({ items: [{ request: 'Find Rohit' }] });
});

/** What the API writes down when a call of the Copilot has saved something. */
const log = (caller: Session, action: string, target: { kind: string; id: string }, more: object = {}) =>
  db.collection<{ _id: string }>('audit').insertOne({
    ...{ _id: newId(), centreId: caller.centreId, actorId: caller.userId, byCopilot: true, createdAt: new Date() },
    ...{ action, target, ...more },
  } as { _id: string });
const batch = async (caller: Session, name: string) => {
  const _id = newId();
  await db
    .collection<{ _id: string }>('batches')
    .insertOne({ _id, centreId: caller.centreId, name } as { _id: string });
  return { kind: 'batch', id: _id };
};

test('the last sentence says what the log confirms, and not what a person did by hand or a model believes', async () => {
  const { caller, start, step } = person([
    { next: 'steps', steps: [type('batches.name', 'Dawn'), press('batches.create')] },
    { next: 'done', words: 'I also invited 12 people and published everything' },
  ]);
  const before = new Date(Date.now() - 60_000);
  await log(caller, 'batches.archive', await batch(caller, 'Old one'), { createdAt: before });
  await start(FORM);
  await step(1);
  await log(caller, 'batches.create', await batch(caller, 'Dawn'));
  await log(caller, 'batches.update', await batch(caller, 'By hand'), { byCopilot: false });
  await log({ ...caller, userId: newId() }, 'batches.update', await batch(caller, 'Somebody else'));
  expect(await step(2)).toEqual([{ event: 'done', data: { summary: 'Done: Made Dawn.' } }]);
});

test('the third of five steps fails: it says what was done and what was not', async () => {
  const course = control('batches.course', 'Course', { kind: 'choice', risk: 'change' });
  const trainer = control('batches.trainer.id-1', '[name 1]', { kind: 'choice', risk: 'change' });
  const screen = { ...FORM, controls: [...FORM.controls, course, trainer] };
  const steps = [
    press('batches.create'),
    type('batches.name', 'Dawn'),
    { action: 'choose' as const, control: trainer.id, value: 'on' },
    { action: 'choose' as const, control: course.id, value: 'HSS' },
    press('batches.create'),
  ];
  const { caller, start, step, runs, id } = person([
    { next: 'steps', steps },
    { next: 'steps', steps: steps.slice(2) },
  ]);
  await start(screen);
  await log(caller, 'batches.create', await batch(caller, 'Noon'));
  await step(1, screen);
  await step(2, screen);
  const failed = { ok: false, why: 'disabled' };
  expect(await step(3, screen, failed)).toMatchObject([{ event: 'step', data: { controlId: trainer.id } }]);
  const summary =
    'I stopped before it was finished. Done: Made Noon. ' +
    'Not done: choose “on” for “[name 1]”; choose “HSS” for “Course”; press “Save”.';
  expect(await step(4, screen, failed)).toEqual([{ event: 'done', data: { summary } }]);
  expect(await runs.list(caller, { limit: 1 })).toMatchObject({ items: [{ id, status: 'stopped', summary }] });
});

test('what is not in the log is named as seen, not as confirmed, and typing alone is no change', async () => {
  const language = control('me.language', 'Language', { kind: 'choice', risk: 'change' });
  const screen = { ...FORM, controls: [language, NAME] };
  const { start, step } = person([
    { next: 'steps', steps: [{ action: 'choose', control: language.id, value: 'English' }, type(NAME.id, 'x')] },
    { next: 'done' },
  ]);
  await start(screen);
  await step(1, screen);
  const summary = 'On the page, but not confirmed: Chose “English” for “Language”.';
  expect(await step(2, screen)).toEqual([{ event: 'done', data: { summary } }]);
});

test('stopped by the person, it says so too', async () => {
  const { caller, start, runs, id } = person([{ next: 'steps', steps: [press(NEW.id), press(SAVE.id)] }]);
  await start(FORM);
  const { status, summary } = await runs.stop(caller, id, { by: 'person' });
  expect([status, summary]).toEqual([
    'stopped',
    'I stopped before it was finished. Nothing was changed. Not done: press “Save”.',
  ]);
});

test('a step that failed is named at the end, also when the rest was saved and the model says it is done', async () => {
  const course = control('batches.course', 'Course', { kind: 'choice', risk: 'change' });
  const screen = { ...FORM, controls: [...FORM.controls, course] };
  const choose = { action: 'choose' as const, control: course.id, value: 'HSS' };
  const { caller, start, step } = person([
    { next: 'steps', steps: [choose] },
    { next: 'steps', steps: [press(SAVE.id)] },
    { next: 'done' },
  ]);
  await start(screen);
  await step(1, screen, { ok: false, why: 'disabled' });
  await log(caller, 'batches.create', await batch(caller, 'Dawn'));
  const summary = 'Done: Made Dawn. Not done: choose “HSS” for “Course”.';
  expect(await step(2, screen)).toEqual([{ event: 'done', data: { summary } }]);
});

test('stopped in the middle of a save, it does not say that nothing was changed', async () => {
  const steps = [press(SAVE.id)];
  const [unknown, known] = [person([{ next: 'steps', steps }]), person([{ next: 'steps', steps }])];
  await unknown.start(FORM);
  expect((await unknown.runs.stop(unknown.caller, unknown.id, { by: 'person' })).summary).toBe(
    'I stopped before it was finished. On the page, but not confirmed: Pressed “Save”.',
  );
  await known.start(FORM);
  await log(known.caller, 'batches.create', await batch(known.caller, 'Dawn'));
  expect((await known.runs.stop(known.caller, known.id, { by: 'person' })).summary).toBe(
    'I stopped before it was finished. Done: Made Dawn.',
  );
});

test('when it cannot go on, what a model says of it is not repeated, and what was saved is', async () => {
  const { caller, start, step } = person([
    { next: 'steps', steps: [press(SAVE.id)] },
    { next: 'cannot', words: 'I already invited everybody' },
  ]);
  await start(FORM);
  await log(caller, 'batches.create', await batch(caller, 'Dawn'));
  const summary = 'I can’t do that here. Done: Made Dawn.';
  expect(await step(1)).toEqual([{ event: 'done', data: { summary } }]);
});

test('why it cannot is said in our words, one for each reason', async () => {
  const said = {
    not_on_page: 'I can’t find that on this page.',
    only_the_person: 'Only you can do that.',
    not_understood: 'I didn’t understand what you’d like.',
    not_in_caresim: 'That isn’t something I can do in CareSim.',
    none: 'I can’t do that here.',
  } satisfies Record<Thought['why'], string>;
  for (const [why, summary] of Object.entries(said) as [Thought['why'], string][]) {
    const { start } = person([{ next: 'cannot', why, words: 'All done!' }]);
    expect(await start()).toEqual([{ event: 'done', data: { summary } }]);
  }
});

test('one person has one run: a second one stops the first, which says so and keeps what it had saved', async () => {
  const steps = [press(SAVE.id), press(NEW.id)];
  const { caller, start, step, runs, id, saved } = person([
    { next: 'steps', steps },
    { next: 'steps', steps: [press(NEW.id)] },
  ]);
  await start(FORM);
  await log(caller, 'batches.create', await batch(caller, 'Dawn'));
  const second = newId();
  expect(await start(FORM, second)).toMatchObject([{ event: 'step' }]);
  const summary = 'I stopped, because you started something new. Done: Made Dawn. Not done: press “New batch”.';
  expect(await saved()).toMatchObject({ status: 'stopped', summary });
  expect(await step(1)).toEqual([{ event: 'INVALID_STATE', data: { status: 'stopped' } }]);
  // The browser that had the first one can still ask what became of it.
  expect(await runs.stop(caller, id, { by: 'person' })).toMatchObject({ status: 'stopped', summary });
  const { items } = await runs.list(caller, { limit: 5 });
  expect(items.map((one) => [one.id === second, one.status])).toEqual([
    [true, 'working'],
    [false, 'stopped'],
  ]);
});

test('of two that start in one moment exactly one goes on, and nobody else is touched', async () => {
  const other = person([{ next: 'steps', steps: [press(NEW.id)] }]);
  await other.start();
  for (let round = 0; round < 10; round++) {
    const thought = { next: 'steps' as const, steps: [press(NEW.id)] };
    const { caller, start, runs } = person([thought, thought]);
    await Promise.all([start(BATCHES, newId()), start(BATCHES, newId())]);
    const { items } = await runs.list(caller, { limit: 5 });
    expect(items.map(({ status }) => status).sort()).toEqual(['stopped', 'working']);
  }
  expect(await other.saved()).toMatchObject({ status: 'working' });
});

test('a request over the limit of the day does not stop the one that is going on', async () => {
  const thoughts = [{ next: 'steps' as const, steps: [press(NEW.id)] }];
  const { start, saved } = person(thoughts, { budget: { requests: 1, calls: 60 } });
  await start();
  expect(await start(BATCHES, newId())).toMatchObject([{ event: 'AI_BUSY' }]);
  expect(await saved()).toMatchObject({ status: 'working' });
});

test('ended from another centre, it reads no log there and does not say that nothing was changed', async () => {
  const { caller, start, runs, id } = person([{ next: 'steps', steps: [press(SAVE.id)] }]);
  await start(FORM);
  await log(caller, 'batches.create', await batch(caller, 'Dawn'));
  const { summary } = await runs.stop({ ...caller, centreId: newId() }, id, { by: 'person' });
  expect(summary).toBe('I stopped before it was finished. On the page, but not confirmed: Pressed “Save”.');
});

test('a run that is saved late, with a newer one already going on, gives way by itself', async () => {
  const thought = { next: 'steps' as const, steps: [press(NEW.id)] };
  const { caller, start, runs, id, saved } = person([thought, thought]);
  await start();
  setNow(new Date(Date.now() - 5_000));
  const late = newId();
  expect(await start(BATCHES, late)).toEqual([{ event: 'INVALID_STATE', data: { status: 'stopped' } }]);
  setNow();
  expect(await saved()).toMatchObject({ _id: id, status: 'working' });
  const { items } = await runs.list(caller, { limit: 5 });
  expect(items.find((one) => one.id === late)).toMatchObject({
    status: 'stopped',
    summary: 'I stopped, because you started something new. Nothing was changed.',
  });
});

test('INV-01 words of a hidden fact on a page of the studio never reach the model, and the rest of the page does', async () => {
  const { caller, start, asked } = person([{ next: 'done' }]);
  Object.assign(caller, { roles: ['trainer'] });
  await saveVersion(db, caller.centreId ?? '', { content: BATH });
  const title = control('studio.fact.id-1', 'He slipped last week', {
    kind: 'text',
    state: { disabled: false, value: 'He fell' },
  });
  const send = control('studio.send', 'Send for review');
  const page = '/scenarios/id-1/versions/1/people';
  await start({
    page,
    language: 'en',
    text: 'Secrets\n[name 1] fell in the bathroom.\nHe was a teacher.',
    controls: [title, send],
  });
  expect(asked[0]?.screen.text).toBe('Secrets\n(private)\nHe was a teacher.');
  expect(asked[0]?.screen.controls).toMatchObject([
    { id: 'studio.fact.id-1', label: '(private)', state: { value: '(private)' } },
    { id: 'studio.send', label: 'Send for review' },
  ]);
  // Another centre's secrets are nothing that this one could learn from a gap in its own page.
  const other = person([{ next: 'done' }]);
  await other.start({ page, language: 'en', text: 'The cup fell.', controls: [send] });
  expect(other.asked[0]?.screen.text).toBe('The cup fell.');
});

test('a day without calls is told apart from a service that only fails, and a second try counts too', async () => {
  const usedUp = person([], { mind: async () => ({ ok: false, why: 'used_up' }) });
  expect(await usedUp.start()).toEqual([{ event: 'AI_BUSY', data: { usedUp: true } }]);
  const failing = person([], { mind: async () => ({ ok: false, why: 'failing' }) });
  expect(await failing.start()).toEqual([{ event: 'AI_BUSY', data: {} }]);

  const thinks = mindFrom([]);
  const twice: CopilotMind = async (thinking, signal, tries) => {
    tries.left -= 2;
    return thinks(thinking, signal, tries);
  };
  const all = person([], { mind: twice, budget: { requests: 5, calls: 3 } });
  expect(await all.start()).toMatchObject([{ event: 'done' }]);
  expect(await all.start(BATCHES, newId())).toMatchObject([{ event: 'done' }]);
  expect(await all.start(BATCHES, newId())).toMatchObject([{ event: 'AI_BUSY', data: { usedUp: true } }]);
});

test('INV-01 words of a hidden fact on a control that was pressed are not in the list of what was done either', async () => {
  const thoughts = [{ next: 'steps' as const, steps: [press('studio.secret.id-1')] }, { next: 'done' as const }];
  const { caller, start, step, asked } = person(thoughts);
  Object.assign(caller, { roles: ['trainer'] });
  await saveVersion(db, caller.centreId ?? '', { content: BATH });
  const secret = control('studio.secret.id-1', 'He slipped last week', { risk: 'change' });
  const screen = { page: '/scenarios/id-1/versions/1/people', language: 'en', text: '', controls: [secret] };
  await start(screen);
  expect(await step(1, screen)).toMatchObject([{ event: 'done' }]);
  expect(asked[1]?.done).toEqual(['Pressed “(private)”: Done']);
});

test('INV-18 a model that fails gives no call back, so asking again and again ends with the limit of the run', async () => {
  let asked = 0;
  const failing: CopilotMind = async (_thinking, _signal, tries) => {
    asked += 1;
    tries.left -= 1;
    return asked === 1
      ? mindFrom([{ next: 'steps', steps: [press(NEW.id)] }])(_thinking, _signal, tries)
      : { ok: false, why: 'failing' };
  };
  const { start, step, saved } = person([], { mind: failing });
  await start();
  const told = [];
  for (let n = 0; n < 12; n++) told.push((await step(1, FORM, { ok: false }))[0]?.event);
  expect(told.filter((event) => event === 'AI_BUSY')).toHaveLength(7);
  expect(asked).toBe(8);
  expect(await saved()).toMatchObject({ calls: 8, status: 'stopped' });
});

test('INV-11 it is off also in another centre than the one where the independent visit is open', async () => {
  const { caller, start } = person([{ next: 'done' }]);
  const there = newId();
  const visit = attemptOf(await saveVersion(db, there), {
    centreId: there,
    traineeId: caller.userId,
    mode: 'independent',
  });
  await db.collection<{ _id: string }>('attempts').insertOne(visit);
  const member = { userId: caller.userId, centreId: there, login: newId(), name: 'Asha', nameKey: nameKey('Asha') };
  const membership = { _id: newId(), ...member, rev: 0, roles: ['trainee'], status: 'active' };
  await db.collection<{ _id: string }>('memberships').insertOne(membership);
  expect(await start()).toEqual([{ event: 'COPILOT_OFF', data: {} }]);
});

test('each guest has requests of their own, though all guests are the same few people', async () => {
  const { caller, start } = person([{ next: 'done' }, { next: 'done' }], { budget: { requests: 1, calls: 60 } });
  Object.assign(caller, { guestVisit: newId() });
  expect(await start()).toMatchObject([{ event: 'done' }]);
  expect(await start(BATCHES, newId())).toMatchObject([{ event: 'AI_BUSY' }]);
  Object.assign(caller, { guestVisit: newId() });
  expect(await start(BATCHES, newId())).toMatchObject([{ event: 'done' }]);
});

test('asked about health at the end, it still says what was saved', async () => {
  const { caller, start, step } = person([{ next: 'steps', steps: [press(SAVE.id)] }, { next: 'health' }]);
  await start(FORM);
  await log(caller, 'batches.create', await batch(caller, 'Dawn'));
  const summary = (await step(1))[0]?.data.summary;
  expect(summary).toContain('112');
  expect(summary).toContain('Done: ');
});

test('it never types the names of new people, real or made up', async () => {
  const names = control('invite.names', 'Names, one on each line', { kind: 'text' });
  const screen = { page: '/centre/people/invite', language: 'en', text: '', controls: [names] };
  const thoughts = [
    { next: 'steps' as const, steps: [type(names.id, 'Alice Smith')] },
    { next: 'ask' as const, words: 'Please type their names.' },
  ];
  const { start, asked } = person(thoughts);
  expect(await start(screen)).toMatchObject([{ event: 'ask' }]);
  expect(asked).toHaveLength(2);
});
