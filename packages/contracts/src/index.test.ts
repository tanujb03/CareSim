import { expect, test } from 'vitest';
import { routePath } from './index.ts';

test('routes sit under /api/v1, except the health routes', () => {
  expect(routePath('/me')).toBe('/api/v1/me');
  expect(routePath('/health')).toBe('/health');
  expect(routePath('/ready')).toBe('/ready');
});
