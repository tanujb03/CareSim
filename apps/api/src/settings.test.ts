import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { readSettings } from './settings.ts';

const good = {
  MONGODB_URI: 'mongodb://localhost:27027/?replicaSet=rs0',
  MONGODB_DB: 'caresim',
  SESSION_SECRET: 's'.repeat(32),
  CSRF_SECRET: 'c'.repeat(32),
  WEB_ORIGIN: 'http://localhost:3000',
  EDGE_SECRET: 'e'.repeat(32),
  FINGERPRINT_SECRET: 'f'.repeat(32),
  DEMO_ENABLED: 'true',
  DEMO_DAILY_LIMIT: '200',
};

test('good settings are read, and an unnamed environment counts as live', () => {
  const demo = { DEMO_ENABLED: true, DEMO_DAILY_LIMIT: 200 };
  expect(readSettings(good)).toEqual({
    ...good,
    ...demo,
    NODE_ENV: 'production',
    PORT: 4000,
    LOG_LEVEL: 'info',
    AI_LIMIT_COPILOT: 60,
  });
});

test.each(Object.keys(good))('a missing %s stops the start with its name', (name) => {
  expect(() => readSettings({ ...good, [name]: undefined })).toThrow(`settings: ${name}`);
  expect(() => readSettings({ ...good, [name]: '' })).toThrow(`settings: ${name}`);
});

test('a malformed value is named but never shown', () => {
  const read = () =>
    readSettings({ ...good, SESSION_SECRET: 'too-short', WEB_ORIGIN: 'http://localhost:3000/', PORT: 'x' });
  expect(read).toThrow('settings: PORT, SESSION_SECRET, WEB_ORIGIN');
  expect(read).not.toThrow('too-short');
});

test('the real server stops with the name of the missing setting', () => {
  const { EDGE_SECRET: _, ...rest } = good;
  const { status, stderr } = spawnSync(process.execPath, ['src/main.ts'], {
    cwd: new URL('..', import.meta.url),
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, ...rest },
    encoding: 'utf8',
  });
  expect(stderr).toContain('Missing or malformed settings: EDGE_SECRET');
  expect(status).toBe(1);
}, 20_000);

test('.env.example names every setting and holds no value', () => {
  const lines = readFileSync(new URL('../../../.env.example', import.meta.url), 'utf8').split('\n');
  const names = lines.filter((line) => line && !line.startsWith('#'));
  expect(names.every((line) => /^[A-Z_]+=$/.test(line))).toBe(true);
  for (const name of [...Object.keys(good), 'NODE_ENV', 'PORT', 'LOG_LEVEL', 'API_ORIGIN'])
    expect(names).toContain(`${name}=`);
});
