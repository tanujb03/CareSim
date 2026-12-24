// Runs an art script in Blender without a window: node art/blender.mjs joshi.py warm 640 800 32 face
// Finds Blender by itself. Set BLENDER to the program's path to choose another one.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const HERE = import.meta.dirname;
const OUT = join(HERE, 'out');
const [script, ...rest] = process.argv.slice(2);
if (!script) throw new Error('Name a script, for example: node art/blender.mjs joshi.py warm 640 800 32 face');

// The Microsoft Store's copy can only be started through its launcher, which prints nothing. So the script writes a log.
// Node cannot see that launcher with existsSync, so each candidate is simply tried.
const store = join(process.env.LOCALAPPDATA ?? '', 'Microsoft/WindowsApps/blender-launcher.exe');
const candidates = process.env.BLENDER ? [process.env.BLENDER] : ['blender', store];
mkdirSync(OUT, { recursive: true });
const log = join(OUT, `log-${process.pid}.txt`);
const args = ['-b', '--factory-startup', '-P', join(HERE, 'run_in_blender.py'), '--', log, join(HERE, script), ...rest];
let run;
for (const program of candidates) {
  run = spawnSync(program, args, { env: { OUT, ...process.env } });
  if (run.error?.code !== 'ENOENT') break;
}
if (run.error) throw new Error(`Blender did not start: ${run.error.message}. See art/README.md`);
if (existsSync(log)) {
  process.stdout.write(readFileSync(log, 'utf8').replace(/^Info: .*\r?\n/gm, ''));
  rmSync(log);
}
process.exit(run.status ?? 1);
