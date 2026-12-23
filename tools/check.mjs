// pnpm check: every check, in order. Stops at the first that fails and says so in one sentence.
import { spawnSync } from 'node:child_process';
import { ROOT } from './files.mjs';

const STEPS = [
  ['format', 'pnpm run format:check', 'Some files are not formatted. Run "pnpm format".'],
  ['lint', 'pnpm run lint', 'The code breaks a writing rule, named above with its file.'],
  ['imports', 'pnpm run imports', 'A package imports something it may not, named above.'],
  ['types', 'pnpm run types', 'The types do not fit, at the places above.'],
  ['tests', 'pnpm run test', 'A test fails, shown above.'],
  ['build', 'pnpm run build', 'The app does not build. The reason is above.'],
  ['page sizes', 'pnpm run sizes', 'A page loads more code than section 20 of the design allows.'],
  ['history', 'node tools/guard.mjs history', 'A commit breaks the GitHub rule, named above.'],
  [
    'secrets',
    'pnpm run secrets',
    'Something that looks like a secret is in the files above. Take it out, and change that key.',
  ],
];

const env = { ...process.env, TURBO_TELEMETRY_DISABLED: '1', NEXT_TELEMETRY_DISABLED: '1' };
const seconds = (from) => `${((performance.now() - from) / 1000).toFixed(1)} s`;
const start = performance.now();
for (const [name, command, sentence] of STEPS) {
  console.log(`\n── ${name}`);
  const from = performance.now();
  const { status } = spawnSync(command, { cwd: ROOT, env, shell: true, stdio: 'inherit' });
  if (status !== 0) {
    console.error(`\nStopped at "${name}". ${sentence}`);
    process.exit(1);
  }
  console.log(`   ${name}: ${seconds(from)}`);
}
console.log(`\nAll ${STEPS.length} checks passed in ${seconds(start)}.`);
