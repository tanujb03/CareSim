import { defineConfig } from 'vitest/config';

// One Vitest for the whole repository: starting one per package took most of the time.
export default defineConfig({
  test: { include: ['{apps,packages}/*/src/**/*.test.{ts,tsx}', '{evals,tests}/src/**/*.test.ts', 'tools/*.test.mjs'] },
});
