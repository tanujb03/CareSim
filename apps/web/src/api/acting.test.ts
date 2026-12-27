import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { call } from './call.ts';
import { actsWhile } from './heard.ts';

const sent: Headers[] = [];
beforeEach(() => {
  vi.stubGlobal('fetch', async (_path: string, { headers }: { headers: Headers }) => {
    sent.push(headers);
    return Response.json({});
  });
});
afterEach(() => {
  sent.length = 0;
  actsWhile(() => false);
  vi.unstubAllGlobals();
});

test('INV-10 every call made while the Copilot acts says so, and none that a person makes', async () => {
  let isActing = true;
  actsWhile(() => isActing);
  await call('batches.update', { params: { id: 'x' }, body: { rev: 0, name: 'Dawn' } });
  await call('batches.get', { params: { id: 'x' } });
  isActing = false;
  await call('batches.get', { params: { id: 'x' } });
  expect(sent.map((headers) => headers.get('x-acting'))).toEqual(['copilot', 'copilot', null]);
});

test('INV-10 no page has a way of its own to the server, where the mark would be missing', () => {
  const root = new URL('../', import.meta.url);
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .map((file) => file.replaceAll('\\', '/'))
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file));
  expect(files.length).toBeGreaterThan(50);
  const ways =
    /(?<![\w.])fetch\(|\b(?:window|globalThis|self)\.fetch\b|XMLHttpRequest|sendBeacon|EventSource|WebSocket/;
  const found = files.filter((file) => ways.test(readFileSync(new URL(file, root), 'utf8')));
  expect(found).toEqual(['api/call.ts']);
});
