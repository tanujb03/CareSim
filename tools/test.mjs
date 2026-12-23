// pnpm test          every part
// pnpm test <part>   one part, such as "engine" or "tools"
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { ROOT } from './files.mjs';

const inside = (dir) => readdirSync(ROOT + dir).map((name) => [name, `${dir}/${name}/`]);
const parts = new Map([
  ...inside('apps'),
  ...inside('packages'),
  ...['evals', 'tests', 'tools'].map((name) => [name, `${name}/`]),
]);
const part = process.argv[2];
if (part && !parts.has(part)) {
  console.error(`There is no part called "${part}". Choose one of: ${[...parts.keys()].join(', ')}.`);
  process.exit(1);
}
const run = (command) => {
  const { status } = spawnSync(command, { cwd: ROOT, shell: true, stdio: 'inherit' });
  if (status !== 0) process.exit(1);
};
// Packages import each other's built files, so those come first. Unchanged ones are not built again.
if (part !== 'tools') run('pnpm exec turbo run build --filter="./packages/*" --output-logs=errors-only');
run(`pnpm exec vitest run ${part ? parts.get(part) : ''}`);
