import { defineConfig, devices } from '@playwright/test';

// The built app, as in design section 22, "Test". Its own ports, so "pnpm dev" can stay open.
const web = 'http://localhost:3100';
const api = 'http://localhost:4100';

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  use: { ...devices['Desktop Chrome'], baseURL: web },
  webServer: [
    { command: 'node dist/main.js', cwd: '../apps/api', url: `${api}/health`, env: { PORT: '4100' } },
    {
      command: 'node node_modules/next/dist/bin/next start --port 3100',
      cwd: '../apps/web',
      url: web,
      env: { API_ORIGIN: api },
    },
  ],
});
