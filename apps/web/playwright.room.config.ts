import { defineConfig, devices } from '@playwright/test';

// pnpm --filter @caresim/web run room     the 3D room in a real browser. Apart from the pictures, and on its own port.
const web = 'http://localhost:3300';

export default defineConfig({
  testDir: 'e2e-room',
  outputDir: 'test-results/room',
  workers: 2,
  timeout: 60_000,
  use: {
    ...devices['Desktop Chrome'],
    baseURL: web,
    viewport: { width: 390, height: 844 },
    // Draws 3D without a graphics chip too, only slower.
    launchOptions: { args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  webServer: {
    command: 'node node_modules/next/dist/bin/next dev --port 3300',
    url: `${web}/dev/room?level=still`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
