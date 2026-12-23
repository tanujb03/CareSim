// The files of this repository, as Git sees them: tracked or new, but never ignored ones.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));

export function repoFiles(...paths) {
  const out = execFileSync('git', ['ls-files', '-z', '-co', '--exclude-standard', '--', ...paths], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 1 << 28,
  });
  return [...new Set(out.split('\0'))].filter((f) => f && existsSync(ROOT + f));
}

export const isCode = (file) => /\.[cm]?[jt]sx?$/.test(file);

/** Line number of a position in a text, counted from 1. */
export const lineAt = (text, position) => text.slice(0, position).split('\n').length;

/** Prints problems as file:line and ends the program, or says that all is well. */
export function finish(problems, good) {
  for (const p of problems) console.error(`${p.file}:${p.line}  ${p.why}`);
  if (problems.length) process.exit(1);
  console.log(good);
}
