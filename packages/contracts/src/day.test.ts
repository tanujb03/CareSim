import { expect, test } from 'vitest';
import { dayInIndia, startOfDayInIndia } from './day.ts';
import { Day } from './shapes/common.ts';

test.each([
  ['at 02:00 in India, when UTC still has the day before', '2026-12-23T20:30:00.000Z', '2026-12-24'],
  ['a moment before midnight', '2026-12-24T18:29:59.999Z', '2026-12-24'],
  ['at midnight', '2026-12-24T18:30:00.000Z', '2026-12-25'],
  ['at the end of a year', '2026-12-31T20:30:00.000Z', '2027-01-01'],
])('the day in India: %s', (_, moment, day) => {
  expect(dayInIndia(new Date(moment))).toBe(day);
  expect(Day.parse(day)).toBe(day);
  // The same as the time zone database says.
  expect(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(moment))).toBe(day);
});

test('a day begins at midnight in India, and the moment before belongs to the day before', () => {
  const start = startOfDayInIndia('2026-12-25');
  expect(start.toISOString()).toBe('2026-12-24T18:30:00.000Z');
  expect([dayInIndia(start), dayInIndia(new Date(start.getTime() - 1))]).toEqual(['2026-12-25', '2026-12-24']);
});
