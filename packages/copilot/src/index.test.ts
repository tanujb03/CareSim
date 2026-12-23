import { expect, test } from 'vitest';
import { packageName } from './index.ts';

test('the package can be imported', () => {
  expect(packageName()).toBe('@caresim/copilot');
});
