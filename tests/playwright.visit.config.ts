import { defineConfig, devices } from '@playwright/test';

// pnpm --filter @caresim/tests run visit     one visit on two phones, on the page /dev/visit. On its own ports.
const [WEB, API] = [3600, 4600];
const web = `http://localhost:${WEB}`;
const EDGE_SECRET = 'edge-between-the-two-test-servers';

export default defineConfig({
  testDir: 'visit',
  outputDir: 'test-results/visit',
  workers: 1,
  timeout: 60_000,
  // It is about who has the visit, not about speed: a turn takes 2 seconds here, and more on a busy laptop.
  expect: { timeout: 15_000 },
  use: { ...devices['Pixel 7'], baseURL: web },
  webServer: [
    {
      command: 'node start-api.mjs',
      url: `http://localhost:${API}/ready`,
      // Each of the two jobs of a turn takes this long, so there is a middle to move in.
      env: { TEST_PORT: String(WEB), PORT: String(API), WEB_ORIGIN: web, EDGE_SECRET, STAND_IN_DELAY: '1000' },
      timeout: 120_000,
    },
    {
      command: `node node_modules/next/dist/bin/next dev --port ${WEB}`,
      cwd: '../apps/web',
      url: `${web}/dev/visit`,
      env: { API_ORIGIN: `http://localhost:${API}`, EDGE_SECRET },
      timeout: 120_000,
    },
  ],
});
