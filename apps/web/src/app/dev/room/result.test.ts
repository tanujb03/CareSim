import { expect, test } from 'vitest';
import { resultOf } from './result.ts';

const load = (drawn: number) => ({ drawn, ready: 60, longestWait: 20, drawCalls: 7, triangles: 1, graphicsMB: 1 });

test('a phone that gets hot and slow is not hidden by its average', () => {
  const result = resultOf([load(1), load(1), ...Array(100).fill(load(60)), ...Array(30).fill(load(25))]);
  expect(result).toMatchObject({ seconds: 130, average: 52, slowest: 25, start: 60, end: 25, under30: 30 });
});
