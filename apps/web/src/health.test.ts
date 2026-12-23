import { afterEach, expect, test, vi } from 'vitest';
import { apiIsAnswering } from './health.ts';

afterEach(() => vi.unstubAllGlobals());

test('a good answer counts as answering', async () => {
  const fetch = vi.fn(async () => Response.json({ ok: true }));
  vi.stubGlobal('fetch', fetch);
  expect(await apiIsAnswering('http://api')).toBe(true);
  expect(fetch).toHaveBeenCalledWith('http://api/health', { cache: 'no-store' });
});

test('a strange answer or none counts as not answering', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ hello: 1 }));
  expect(await apiIsAnswering('http://api')).toBe(false);
  vi.stubGlobal('fetch', async () => {
    throw new Error('refused');
  });
  expect(await apiIsAnswering('http://api')).toBe(false);
});
