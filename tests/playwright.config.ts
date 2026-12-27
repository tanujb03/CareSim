import { defineConfig, devices } from '@playwright/test';

// The built app, as in design section 22, "Test". Its own ports, so "pnpm dev" can stay open.
const { TEST_PORT = '3100' } = process.env;
// Another port is for one file while building, beside a whole run: TEST_PORT=3320 pnpm --filter @caresim/tests run e2e copilot
const isWhole = TEST_PORT === '3100';
const web = `http://localhost:${TEST_PORT}`;
const apiPort = String(Number(TEST_PORT) + 1000);
const api = `http://localhost:${apiPort}`;
// Between the two servers of this test only.
const EDGE_SECRET = 'edge-between-the-two-test-servers';

const OTHERS = [
  // The same web app while the API is off, for shell.spec.ts.
  {
    command: 'node node_modules/next/dist/bin/next start --port 3102',
    cwd: '../apps/web',
    url: 'http://localhost:3102',
    env: { API_ORIGIN: 'http://localhost:4199', EDGE_SECRET },
  },
  // The same web app in front of a stand-in that says what reached it, for proxy.spec.ts.
  { command: 'node echo-api.mjs', url: 'http://localhost:4101', env: { PORT: '4101' } },
  {
    command: 'node node_modules/next/dist/bin/next start --port 3101',
    cwd: '../apps/web',
    url: 'http://localhost:3101',
    env: { API_ORIGIN: 'http://localhost:4101', EDGE_SECRET: 'edge-for-the-proxy-test' },
  },
];

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  use: { ...devices['Desktop Chrome'], baseURL: web },
  webServer: [
    {
      command: 'node start-api.mjs',
      url: `${api}/ready`,
      env: { PORT: apiPort, WEB_ORIGIN: web, EDGE_SECRET },
      reuseExistingServer: !isWhole,
    },
    {
      command: `node node_modules/next/dist/bin/next start --port ${TEST_PORT}`,
      cwd: '../apps/web',
      url: web,
      env: { API_ORIGIN: api, EDGE_SECRET },
      reuseExistingServer: !isWhole,
    },
    ...(isWhole ? OTHERS : []),
  ],
});
