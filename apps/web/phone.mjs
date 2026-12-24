// pnpm --filter @caresim/web run phone
// Builds the web app once with the developer pages in it, and serves it to phones on the same Wi-Fi. Stop it with Ctrl+C.
import { spawn, spawnSync } from 'node:child_process';
import { networkInterfaces } from 'node:os';

const PORT = '3300';
const next = `${import.meta.dirname}/node_modules/next/dist/bin/next`;
const options = {
  cwd: import.meta.dirname,
  stdio: 'inherit',
  env: { ...process.env, CARESIM_DEV_PAGES: 'on', NEXT_TELEMETRY_DISABLED: '1' },
};

if (!process.argv.includes('--serve-only')) {
  const built = spawnSync(process.execPath, [next, 'build'], options);
  if (built.status !== 0) process.exit(built.status ?? 1);
}
const home = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/;
const found = Object.entries(networkInterfaces()).flatMap(([name, list]) =>
  (list ?? [])
    .filter((a) => a.family === 'IPv4' && home.test(a.address))
    .map((a) => `  http://${a.address}:${PORT}/dev/room   (${name})`),
);
console.log(`On the phone, on the same Wi-Fi, open:\n${found.join('\n') || '  No local network found'}\n`);
const server = spawn(process.execPath, [next, 'start', '--hostname', '0.0.0.0', '--port', PORT], options);
server.on('exit', (code) => process.exit(code ?? 0));
