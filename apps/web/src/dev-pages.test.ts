import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from 'next/constants.js';
import { afterEach, expect, test, vi } from 'vitest';
import config from '../next.config.ts';

afterEach(() => vi.unstubAllEnvs());
const holdsDeveloperPages = (phase: string) => config(phase).pageExtensions?.includes('dev.tsx');

test('an ordinary build has no developer pages, whatever the setting says but "on"', () => {
  for (const value of [undefined, '', 'off', 'true', '1']) {
    vi.stubEnv('CARESIM_DEV_PAGES', value);
    expect(holdsDeveloperPages(PHASE_PRODUCTION_BUILD)).toBe(false);
    expect(config(PHASE_PRODUCTION_BUILD).distDir).toBeUndefined();
  }
  expect(holdsDeveloperPages(PHASE_DEVELOPMENT_SERVER)).toBe(true);
});

test('the build for a phone has them, and never lies where the real one does', () => {
  vi.stubEnv('CARESIM_DEV_PAGES', 'on');
  expect(holdsDeveloperPages(PHASE_PRODUCTION_BUILD)).toBe(true);
  expect(config(PHASE_PRODUCTION_BUILD).distDir).toBe('build-output');
});
