// @vitest-environment happy-dom
import { loadMessages } from '@caresim/lang';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { Words } from '../language/words.tsx';
import { Stopped } from './stopped.tsx';
import type { Attempt } from './visit.ts';

const said = { turnId: 'a', n: 1, at: '2026-12-31T10:00:00.000Z', cue: 'looks_up' };
const ANSWERED = { ...said, text: 'May I sit?', reply: { text: 'Sit, then.', language: 'en' } };
const NOT_KEPT = { ...said, wordsNotKept: true };
const HURTS = { ...said, text: 'Something that hurts' };
const stopped = (turns: object[], more: object = {}) =>
  ({ status: 'stopped', kind: 'free', turns, ...more }) as unknown as Attempt;

const open = async (attempt?: Attempt, isAsked = false) => {
  render(
    <Words language="en" messages={await loadMessages('en')}>
      <Stopped attempt={attempt} isAsked={isAsked} />
    </Words>,
  );
};
afterEach(cleanup);
const number = () => screen.queryByRole('link', { name: 'Call 112' })?.getAttribute('href');
const hasStopped = () => screen.queryByText('Your visit has stopped. It does not use up a try.') !== null;

test('the number is there before anything is known, and that the visit has stopped only once it is true', async () => {
  await open();
  expect([number(), hasStopped()]).toEqual(['tel:112', false]);
  cleanup();
  await open({ ...stopped([ANSWERED]), status: 'paused' });
  expect([number(), hasStopped()]).toEqual(['tel:112', false]);
});

test('a real emergency looks the same by the link and by words, whatever was said before', async () => {
  for (const turns of [[], [ANSWERED], [ANSWERED, NOT_KEPT], [{ ...said, body: [] }]]) {
    await open(stopped(turns));
    expect([number(), hasStopped()]).toEqual(['tel:112', true]);
    expect(screen.queryByText('Sit, then.')).toBeNull();
    cleanup();
  }
});

test('whoever has asked for real help keeps the number, however the visit ended in that moment', async () => {
  await open(stopped([ANSWERED, HURTS]), true);
  expect(number()).toBe('tel:112');
  cleanup();
  await open({ ...stopped([ANSWERED]), status: 'completed' }, true);
  expect([number(), hasStopped()]).toEqual(['tel:112', false]);
});

test('words that hurt: no number to call, and for a set visit that the trainer is told', async () => {
  await open(stopped([ANSWERED, HURTS]));
  expect([number(), screen.queryByText(/Your trainer is told/)]).toEqual([undefined, null]);
  expect(screen.getAllByRole('link')).toHaveLength(1);
  cleanup();
  await open(stopped([HURTS], { kind: 'assigned' }));
  expect(screen.getByText('Your trainer is told that it stopped.')).toBeTruthy();
});
