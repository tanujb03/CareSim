import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { keepInRange } from './index.ts';

test('a number in range is left alone', () => {
  expect(keepInRange(4)).toBe(4);
});

test('any whole number ends between 0 and 10', () => {
  fc.assert(
    fc.property(fc.integer(), (n) => {
      const kept = keepInRange(n);
      return kept >= 0 && kept <= 10;
    }),
  );
});
