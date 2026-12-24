import { NextRequest } from 'next/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { proxy } from './proxy.ts';

beforeEach(() => {
  vi.stubEnv('API_ORIGIN', 'http://api.test');
  vi.stubEnv('EDGE_SECRET', 'the-secret');
});
afterEach(() => vi.unstubAllEnvs());

/** What Next.js was told to send on. */
const sent = (path: string, headers: Record<string, string> = {}) => {
  const res = proxy(new NextRequest(`https://caresim.test${path}`, { headers }));
  const header = (name: string) => res.headers.get(`x-middleware-request-${name}`);
  return {
    to: res.headers.get('x-middleware-rewrite'),
    header,
    names: res.headers.get('x-middleware-override-headers'),
  };
};

test('the call goes to the API, to the same path and query', () =>
  expect(sent('/api/v1/people?q=%E0%A4%9C&limit=2').to).toBe('http://api.test/api/v1/people?q=%E0%A4%9C&limit=2'));

test('our headers are ours alone', () => {
  const { header, names } = sent('/api/v1/me', {
    'X-Caresim-Edge': 'forged',
    'x-caresim-visitor': '6.6.6.6',
    'X-CARESIM-OTHER': 'forged',
    'x-forwarded-for': '203.0.113.9, 10.0.0.1',
    cookie: 'cs_session=abc',
  });
  expect(header('x-caresim-edge')).toBe('the-secret');
  expect(header('x-caresim-visitor')).toBe('203.0.113.9');
  expect(header('cookie')).toBe('cs_session=abc');
  expect(names).not.toContain('x-caresim-other');
});

test('a forged visitor is removed even when the real address is not known', () =>
  expect(sent('/api/v1/me', { 'x-caresim-visitor': '6.6.6.6' }).names).not.toContain('x-caresim-visitor'));

test('without its settings it stops, and names the one that is missing', () => {
  vi.stubEnv('EDGE_SECRET', '');
  expect(() => sent('/api/v1/me')).toThrow('EDGE_SECRET');
});
