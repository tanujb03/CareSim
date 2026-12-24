import type { AddressInfo } from 'node:net';
import express from 'express';
import { expect, test } from 'vitest';
import { docs } from './docs.ts';
import { testServer } from './test/server.ts';

async function get(app: express.Express, path: string) {
  const server = app.listen(0);
  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const res = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`);
    return { status: res.status, body: await res.text() };
  } finally {
    server.close();
  }
}

test('the API page shows 128 routes in 13 groups', async () => {
  const { status, body } = await get(express().use(docs()), '/api/docs');
  expect(status).toBe(200);
  expect(body).toContain('128 routes in 13 groups');
  expect(body.match(/<details class="route">/g)).toHaveLength(128);
  expect(body.match(/<h2>[^<]+ \(\d+\)<\/h2>/g)).toHaveLength(13);
});

test('the app itself has no API page: main.ts adds it in development only', async () => {
  const server = await testServer({ handlers: {} });
  expect((await server.call('/api/docs')).status).toBe(404);
  await server.close();
});
