// pnpm test:e2e: the browser tests, and then their database is removed. Whatever is added goes to Playwright.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// The visits on two phones have ports and a database folder of their own.
if (process.argv.includes('playwright.visit.config.ts')) process.env.TEST_PORT = '3600';
const { removeBrowserDatabase } = await import('../tools/memory-database.mjs');

const cli = fileURLToPath(new URL('cli.js', import.meta.resolve('@playwright/test/package.json')));
const { status } = spawnSync(process.execPath, [cli, 'test', ...process.argv.slice(2)], { stdio: 'inherit' });
try {
  removeBrowserDatabase();
} catch {
  console.error('The database of the browser tests is still in use, so its files stay. The next run removes them.');
}
process.exit(status ?? 1);
