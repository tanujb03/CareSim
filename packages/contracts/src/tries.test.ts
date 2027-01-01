import { expect, test } from 'vitest';
import { usesTry } from './tries.ts';

const INDEPENDENT = { kind: 'assigned', mode: 'independent', status: 'active', spokenTurns: 1 } as const;

test('a try is used up only on an independent visit, once something was said, and never by a safety stop', () => {
  expect(usesTry(INDEPENDENT)).toBe(true);
  expect(usesTry({ ...INDEPENDENT, status: 'abandoned' })).toBe(true);
  expect(usesTry({ ...INDEPENDENT, spokenTurns: 0 })).toBe(false);
  expect(usesTry({ ...INDEPENDENT, status: 'stopped' })).toBe(false);
  expect(usesTry({ ...INDEPENDENT, mode: 'guided' })).toBe(false);
  expect(usesTry({ ...INDEPENDENT, kind: 'free', mode: 'free' })).toBe(false);
});
