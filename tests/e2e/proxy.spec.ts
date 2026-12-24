import { request as ask } from 'node:http';
import { expect, test } from '@playwright/test';

/** The built web app, in front of tests/echo-api.mjs. */
const WEB = 'http://localhost:3101';

test('a forged header is replaced, and everything else passes unchanged', async ({ request }) => {
  const body = '{"text":"दादाजी","n": 1}';
  const res = await request.post(`${WEB}/api/v1/me/consents?limit=2&q=%E0%A4%A6`, {
    headers: {
      'content-type': 'application/json',
      'x-caresim-edge': 'forged',
      'X-Caresim-Visitor': '6.6.6.6',
      'x-caresim-anything': 'forged',
      'x-anti-forgery': 'value',
      cookie: 'cs_session=abc',
      origin: WEB,
    },
    data: body,
  });
  const got = await res.json();
  expect(got.headers['x-caresim-edge']).toBe('edge-for-the-proxy-test');
  expect(got.headers['x-caresim-visitor']).toMatch(/^(::1|::ffff:127\.0\.0\.1|127\.0\.0\.1)$/);
  expect(JSON.stringify(got)).not.toMatch(/forged|6\.6\.6\.6/);
  expect([got.method, got.url, got.body]).toEqual(['POST', '/api/v1/me/consents?limit=2&q=%E0%A4%A6', body]);
  expect(got.headers).toMatchObject({ 'x-anti-forgery': 'value', cookie: 'cs_session=abc', origin: WEB });
  const cookies = res.headersArray().filter(({ name }) => name.toLowerCase() === 'set-cookie');
  expect(cookies.map(({ value }) => value.split(';')[0])).toEqual(['cs_session=one', 'cs_device=two']);
});

for (const encoding of ['identity', 'gzip, deflate, br']) {
  test(`a stream passes line by line, for a browser that accepts ${encoding}`, async () => {
    const pieces = await new Promise<{ at: number; piece: Buffer }[]>((resolve, reject) => {
      const found: { at: number; piece: Buffer }[] = [];
      const start = performance.now();
      ask(`${WEB}/api/v1/stream`, { headers: { 'accept-encoding': encoding } }, (res) => {
        // Squeezing would hold lines back until there are enough of them.
        expect(res.headers['content-encoding']).toBeUndefined();
        res.on('data', (piece: Buffer) => found.push({ at: performance.now() - start, piece }));
        res.on('end', () => resolve(found));
      })
        .on('error', reject)
        .end();
    });
    expect(pieces.map(({ piece }) => piece.toString())).toEqual([1, 2, 3, 4].map((n) => `data: ${n}\n\n`));
    const waits = pieces.slice(1).map(({ at }, i) => at - (pieces[i]?.at ?? 0));
    for (const wait of waits) expect(wait).toBeGreaterThan(200);
  });
}

test('the real API: signing in through the web app', async ({ page }) => {
  await page.goto('/sign-in');
  // The page's own address, its cookies and its anti-forgery value, as the screens will use them (S1-09).
  const said = await page.evaluate(async () => {
    const send = async (method: string, path: string, body?: unknown, headers = {}) => {
      const init = body === undefined ? {} : { body: JSON.stringify(body) };
      const res = await fetch(`/api/v1${path}`, { method, headers, ...init });
      const text = await res.text();
      return { status: res.status, answer: text ? JSON.parse(text) : undefined };
    };
    const code = { login: 'SHAKTI-9001', code: 'ABC234', newSecret: '482915', adultConfirmed: true };
    const activated = await send('POST', '/auth/activate', code);
    const me = await send('GET', '/me');
    const without = await send('POST', '/auth/sign-out');
    const out = await send('POST', '/auth/sign-out', undefined, { 'x-anti-forgery': me.answer.antiForgery });
    const after = await send('GET', '/me');
    const again = await send('POST', '/auth/sign-in', { login: 'SHAKTI-9001', secret: '482915' });
    const seen = document.cookie;
    return { statuses: [activated, me, without, out, after, again].map((r) => r.status), seen, name: me.answer.name };
  });
  expect(said).toEqual({ statuses: [200, 200, 403, 204, 401, 200], seen: '', name: 'आशा पवार' });
});
