import { expect, test } from 'vitest';
import { since } from './since.ts';

test.each([
  // Midnight in India is 18:30 of the day before in UTC. Then what was done a minute ago is still on the page.
  ['2026-12-31T18:29:00Z', '2026-12-01'],
  ['2026-12-31T18:31:00Z', '2026-12-25'],
  ['2027-01-07T06:00:00Z', '2026-12-31'],
  ['2027-01-08T06:00:00Z', '2027-01-01'],
  ['2027-01-31T06:00:00Z', '2027-01-01'],
])('at %s Activity begins on %s', (now, day) => {
  expect(since(new Date(now))).toBe(day);
});
