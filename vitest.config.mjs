import { defineConfig } from 'vitest/config';

// One Vitest for the whole repository: starting one per package took most of the time.
// The API is apart, because only its tests need a database.
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'api',
          include: ['apps/api/src/**/*.test.ts'],
          globalSetup: ['tools/test-database.mjs'],
          hookTimeout: 30_000,
        },
      },
      {
        test: {
          name: 'rest',
          include: [
            'apps/web/src/**/*.test.{ts,tsx}',
            'packages/*/src/**/*.test.{ts,tsx}',
            '{evals,tests}/src/**/*.test.ts',
            'tools/*.test.mjs',
          ],
        },
      },
    ],
  },
});
