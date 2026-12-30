// @vitest-environment happy-dom
import { loadMessages } from '@caresim/lang';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Words } from '../language/words.tsx';
import { useClock, useStarted } from './started.ts';

beforeEach(() => void vi.useFakeTimers({ now: new Date('2026-12-27T23:30:00+05:30') }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Both({ at }: { at: string }) {
  return (
    <>
      <p>{useStarted()(at)}</p>
      <time>{useClock()(at)}</time>
    </>
  );
}

test.each([
  ['2026-12-27T00:05', '12:05', 'It started at 12:05 this morning.'],
  ['2026-12-27T11:59', '11:59', 'It started at 11:59 this morning.'],
  ['2026-12-27T12:00', '12:00', 'It started at 12:00 this afternoon.'],
  ['2026-12-27T16:10', '4:10', 'It started at 4:10 this afternoon.'],
  ['2026-12-27T17:00', '5:00', 'It started at 5:00 this evening.'],
  ['2026-12-26T23:59', '11:59', 'It started yesterday evening at 11:59.'],
  ['2026-12-26T00:00', '12:00', 'It started yesterday morning at 12:00.'],
  ['2026-12-24T16:10', '4:10', 'It started on 24 December at 4:10 in the afternoon.'],
  ['2025-12-27T16:10', '4:10', 'It started on 27 December 2025 at 4:10 in the afternoon.'],
])('%s in India', async (at, clock, sentence) => {
  render(
    <Words language="en" messages={await loadMessages('en')}>
      <Both at={new Date(`${at}:00+05:30`).toISOString()} />
    </Words>,
  );
  expect(screen.getByRole('time').textContent).toBe(clock);
  expect(screen.getByRole('paragraph').textContent).toBe(sentence);
});
