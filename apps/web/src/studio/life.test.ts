import type { Scenario } from '@caresim/contracts';
import { expect, test } from 'vitest';
import { olderThan } from './life.ts';

test('a version is compared with the one just before it, also where one was thrown away between them', () => {
  const versions = [5, 1, 3].map((n) => ({ n, status: 'retired', updated: '', mine: false }) as const);
  const scenario = { versions } as unknown as Scenario;
  expect([5, 3, 1].map((n) => olderThan(scenario, n))).toEqual([3, 1, undefined]);
});
