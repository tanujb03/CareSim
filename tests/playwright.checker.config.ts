import { defineConfig, devices } from '@playwright/test';

// pnpm --filter @caresim/tests run checker     the scenario checker in a real browser. On its own port.
const web = 'http://localhost:3500';

export default defineConfig({
  testDir: 'checker',
  outputDir: 'test-results/checker',
  workers: 1,
  timeout: 60_000,
  use: { ...devices['Desktop Chrome'], baseURL: web },
  webServer: {
    command: 'node node_modules/next/dist/bin/next dev --port 3500',
    cwd: '../apps/web',
    url: `${web}/dev/checker`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
