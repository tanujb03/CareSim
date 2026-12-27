import type { CopilotScreen } from '@caresim/contracts';
import { expect, test } from 'vitest';
import { changesIn, checkStep, type Kept, LIMITS_OF_A_RUN, nextMove, type Progress } from './steps.ts';

type Control = CopilotScreen['controls'][number];
const control = (id: string, more: Partial<Control> = {}): Control => ({
  ...{ id, label: id, kind: 'button', risk: 'safe', state: { disabled: false }, describe: 'Does it.' },
  ...more,
});
const CONTROLS = [
  control('batches.new'),
  control('batches.name', { kind: 'text', risk: 'change' }),
  control('batches.trainer.id-1', { kind: 'choice', risk: 'change' }),
  control('batches.save', { risk: 'change' }),
  control('batches.off', { state: { disabled: true, why: 'Not yet' } }),
  control('batches.archive.id-1', { risk: 'critical' }),
];
const screen = (more: Partial<CopilotScreen> = {}): CopilotScreen => ({
  ...{ page: '/centre/batches', language: 'en', text: '', controls: CONTROLS },
  ...more,
});
const press: Kept = { action: 'click', controlId: 'batches.new' };
const name: Kept = { action: 'type', controlId: 'batches.name', value: 'Dawn' };
const START = new Date('2026-12-27T15:00:00Z');
const after = (ms: number) => new Date(START.getTime() + ms);
const progress = (more: Partial<Progress> = {}): Progress => ({
  ...{ n: 1, calls: 1, fails: 0, startedAt: START, kept: [press, name], page: '/centre/batches' },
  ...more,
});
const OK = { ok: true };

test('kept steps go out one at a time, in their order', () => {
  const move = nextMove(progress(), screen(), OK, after(1000));
  expect(move).toEqual({ do: 'step', step: press, rest: [name], fails: 0 });
});

test.for([
  ['the page is another one', {}, screen({ page: '/centre/people' }), OK, 'done_here'],
  ['none is left', { kept: [] }, screen(), OK, 'done_here'],
  ['the step failed', {}, screen(), { ok: false, why: 'out_of_reach' }, 'failed'],
  ['the person changed something', {}, screen(), { ok: false, why: 'page_changed' }, 'changed'],
  ['the control has gone', {}, screen({ controls: [] }), OK, 'gone'],
  ['it is off now', { kept: [{ action: 'click', controlId: 'batches.off' }] }, screen(), OK, 'off'],
  ['nothing was looked at yet', { kept: [] }, screen(), undefined, 'begin'],
] as const)('the model looks anew when %s', ([, more, seen, result, because]) => {
  expect(nextMove(progress(more), seen, result, after(1000))).toMatchObject({ do: 'think', because });
});

test('a step naming a control that is not on the screen is refused before it reaches the browser', () => {
  for (const controlId of ['made.up', 'batches', 'batches.new ', 'BATCHES.NEW', ''])
    expect(checkStep({ action: 'click', controlId }, CONTROLS), controlId).toBe('gone');
  // Two of one name: nobody could say which is meant.
  expect(checkStep(press, [...CONTROLS, control('batches.new')])).toBe('gone');
});

test('INV-10 a critical control never goes out as a step, whatever is asked of it. A person is asked to press', () => {
  const id = 'batches.archive.id-1';
  const steps: Kept[] = [
    { action: 'click', controlId: id },
    { action: 'type', controlId: id, value: 'x' },
    { action: 'choose', controlId: id, value: 'on' },
  ];
  for (const step of steps) {
    expect(checkStep(step, CONTROLS)).toBe('critical');
    expect(nextMove(progress({ kept: [step] }), screen(), OK, after(1000))).toMatchObject({
      ...{ do: 'handover', control: { id } },
    });
  }
  // Also when it is off, or stands there twice, once as harmless.
  const both = [control(id), control(id, { risk: 'critical', state: { disabled: true } })];
  expect(checkStep({ action: 'click', controlId: id }, both)).toBe('critical');
});

test('an action has to fit its control, with a value where it needs one and none where it does not', () => {
  const verdict = (action: Kept['action'], controlId: string, value?: string) =>
    checkStep({ action, controlId, ...(value === undefined ? {} : { value }) }, CONTROLS);
  expect(verdict('type', 'batches.new', 'x')).toBe('not_for_this');
  expect(verdict('click', 'batches.name')).toBe('not_for_this');
  expect(verdict('type', 'batches.name')).toBe('not_for_this');
  expect(verdict('click', 'batches.new', 'x')).toBe('not_for_this');
  expect(verdict('choose', 'batches.trainer.id-1', 'on')).toBe('ok');
});

test('it ends after 25 steps, 3 minutes, 8 calls, or the second try that fails', () => {
  const { steps, ms, calls } = LIMITS_OF_A_RUN;
  const end = (more: Partial<Progress>, result: { ok: boolean; why?: string } = OK, at = after(1000)) =>
    nextMove(progress(more), screen(), result, at);
  expect(end({ n: steps - 1 })).toMatchObject({ do: 'step' });
  expect(end({ n: steps })).toEqual({ do: 'stop', because: 'steps' });
  expect(end({}, OK, after(ms - 1))).toMatchObject({ do: 'step' });
  expect(end({}, OK, after(ms))).toEqual({ do: 'stop', because: 'time' });
  expect(end({ calls, kept: [] })).toEqual({ do: 'stop', because: 'calls' });
  // Kept steps need no call.
  expect(end({ calls })).toMatchObject({ do: 'step' });
  expect(end({}, { ok: false })).toMatchObject({ do: 'think', fails: 1 });
  expect(end({ fails: 1 }, { ok: false })).toEqual({ do: 'stop', because: 'fails' });
  // One that worked begins the count again, and what the person changed is no failure.
  expect(end({ fails: 1 })).toMatchObject({ fails: 0 });
  expect(end({ fails: 1 }, { ok: false, why: 'page_changed' })).toMatchObject({ do: 'think', fails: 1 });
});

test('changes are counted by the risk of the control, not by what the model says', () => {
  const trainer: Kept = { action: 'choose', controlId: 'batches.trainer.id-1', value: 'on' };
  const save: Kept = { action: 'click', controlId: 'batches.save' };
  expect(changesIn([press, name, trainer, save], CONTROLS)).toBe(3);
  expect(changesIn([{ action: 'click', controlId: 'made.up' }], CONTROLS)).toBe(0);
});
