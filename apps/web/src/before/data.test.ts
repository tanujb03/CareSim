import type { Assignment } from '@caresim/contracts';
import { expect, test } from 'vitest';
import { sorted } from './data.ts';

const visit = (id: string, more: Partial<Assignment>) => ({ id, due: '2027-01-05', ...more }) as Assignment;
const ids = (list: readonly Assignment[]) => list.map(({ id }) => id).join(' ');

test('the one they have begun comes first, then the one that is due first', () => {
  const { waiting, shut, again } = sorted([
    visit('later', { myStatus: 'not_started' }),
    visit('sooner', { myStatus: 'not_started', due: '2027-01-02', attemptsLeft: 1 }),
    visit('begun', { myStatus: 'open', openAttemptId: 'x', due: '2027-02-01' }),
  ]);
  expect([ids(waiting), shut, again]).toEqual(['begun sooner later', [], []]);
});

test('a door is shut only when no try is left, and never on somebody who is still inside', () => {
  const { waiting, shut } = sorted([
    visit('gave up three times', { myStatus: 'not_started', attemptsLeft: 0 }),
    visit('in the last one', { myStatus: 'open', openAttemptId: 'x', attemptsLeft: 0 }),
  ]);
  expect([ids(waiting), ids(shut)]).toEqual(['in the last one', 'gave up three times']);
});

test('a paused one is shut or cannot be done again, but whoever is inside goes on', () => {
  const { waiting, shut, again } = sorted([
    visit('paused', { myStatus: 'not_started', paused: true, attemptsLeft: 2 }),
    visit('paused, inside', { myStatus: 'open', openAttemptId: 'x', paused: true }),
    visit('paused, done', { myStatus: 'done', paused: true }),
  ]);
  expect([ids(waiting), ids(shut), ids(again)]).toEqual(['paused, inside', 'paused', '']);
});

test('what is done waits no more, but can be done again while there is a try. Begun again, it waits', () => {
  const { waiting, again } = sorted([
    visit('guided', { myStatus: 'done' }),
    visit('last try used', { myStatus: 'late', attemptsLeft: 0 }),
    visit('one left', { myStatus: 'reviewed', attemptsLeft: 1 }),
    visit('begun again', { myStatus: 'done', openAttemptId: 'x' }),
  ]);
  expect([ids(waiting), ids(again)]).toEqual(['begun again', 'guided one left']);
});
