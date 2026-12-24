import { defineConfig, devices } from '@playwright/test';

// pnpm --filter @caresim/web run pictures            compares every component with its stored picture
// pnpm --filter @caresim/web run pictures --update-snapshots   after a change that was approved
const web = 'http://localhost:3100';

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  snapshotPathTemplate: 'e2e/pictures/{arg}{ext}',
  fullyParallel: true,
  workers: 4,
  timeout: 60_000,
  // Soft light and painted grain made the pictures ten times larger, and say nothing about a component.
  expect: { toHaveScreenshot: { stylePath: 'e2e/flat.css' } },
  // Reduced motion: every clay strip stands still, so a picture is the same each time.
  use: { ...devices['Desktop Chrome'], baseURL: web, reducedMotion: 'reduce' },
  webServer: {
    command: 'node node_modules/next/dist/bin/next dev --port 3100',
    url: `${web}/dev/components?group=Tag`,
    reuseExistingServer: true,
    // Next.js sometimes needs more than a minute for its first start.
    timeout: 120_000,
  },
});
