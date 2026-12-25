import { expect, test, vi } from 'vitest';
import { CallFailed } from '../api/call.ts';
import { changesOf, type Draft, meet, saveDraft } from './drafts.ts';

type Batch = { name: string; course: string; trainers: string[] };
const first = { rev: 1, values: { name: 'Batch 3', course: 'a', trainers: ['kavita', 'rajesh'] } };
const conflict = new CallFailed('EDIT_CONFLICT', 'x', {
  by: { id: '1', name: 'Ila Rane' },
  ...{ at: '2026-12-25T09:11:00.000Z', rev: 2 },
});
const draft = (some: Partial<Batch>): Draft<Batch> => ({ base: first, values: { ...first.values, ...some } });
const now = (some: Partial<Batch>) => ({ rev: 2, values: { ...first.values, ...some } });

test('only what differs is sent, and the order of a list is no difference', () => {
  expect(changesOf(draft({}))).toEqual({});
  expect(changesOf(draft({ trainers: ['rajesh', 'kavita'] }))).toEqual({});
  expect(changesOf(draft({ name: 'Morning' }))).toEqual({ name: 'Morning' });
});

test('both changed the name: it is said who and when, and both names are still there', () => {
  const met = meet(draft({ name: 'Morning' }), now({ name: 'Evening' }), conflict);
  expect(met.clash).toMatchObject({ by: 'Ila Rane', at: '2026-12-25T09:11:00.000Z', about: ['name'] });
  expect([met.clash?.theirs.name, met.clash?.yours.name, met.values.name]).toEqual(['Evening', 'Morning', 'Morning']);
  expect(met.base.rev).toBe(2);
});

test('they changed something else: it is theirs, it is said, and mine stays', () => {
  const met = meet(draft({ name: 'Morning' }), now({ course: 'b' }), conflict);
  expect(met.values).toEqual({ name: 'Morning', course: 'b', trainers: ['kavita', 'rajesh'] });
  expect(met.clash?.about).toEqual(['course']);
  expect(changesOf(met)).toEqual({ name: 'Morning' });
});

test('saving: a change that is not about the same goes together with mine, and one that is waits for a choice', async () => {
  const send = vi.fn(async (rev: number, changes: Partial<Batch>) => {
    if (rev === 1) throw conflict;
    return { rev: rev + 1, values: { ...first.values, ...changes } };
  });
  // A trainee joined the batch: a new number, and nothing that this page shows.
  const together = await saveDraft(draft({ name: 'Morning' }), { send, load: async () => now({}) });
  expect(together).toMatchObject({ saved: { rev: 3, values: { name: 'Morning' } } });
  expect(send.mock.calls).toEqual([
    [1, { name: 'Morning' }],
    [2, { name: 'Morning' }],
  ]);
  send.mockClear();
  const clash = await saveDraft(draft({ name: 'Morning' }), { send, load: async () => now({ name: 'Evening' }) });
  expect(clash).toHaveProperty('chooseFirst.clash.about', ['name']);
  expect(send).toHaveBeenCalledTimes(1);
});

test('the answer to my own change was lost: pressing again finds it saved, and asks nothing', async () => {
  const send = vi.fn(async () => Promise.reject(conflict));
  const again = await saveDraft(draft({ name: 'Morning' }), { send, load: async () => now({ name: 'Morning' }) });
  expect(again).toEqual({ saved: now({ name: 'Morning' }) });
  expect(send).toHaveBeenCalledTimes(1);
});
