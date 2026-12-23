// pnpm secrets: looks through every file that Git would publish, with the same patterns as the commit guard.
import { readFileSync } from 'node:fs';
import { finish, ROOT, repoFiles } from './files.mjs';
import { pathProblems, secretProblems } from './guard.mjs';

const files = repoFiles();
const problems = pathProblems(files).map((why) => ({ file: why.split(' (')[0], line: 1, why }));
for (const file of files) {
  const bytes = readFileSync(ROOT + file);
  if (bytes.subarray(0, 8000).includes(0)) continue; // A picture or a font.
  const text = bytes.toString('utf8');
  if (!secretProblems(text).length) continue;
  // Keys spread over lines still count: then the line is given as 1.
  const lines = text.split('\n').flatMap((l, i) => secretProblems(l).map((why) => ({ file, line: i + 1, why })));
  problems.push(...(lines.length ? lines : [{ file, line: 1, why: secretProblems(text).join(', ') }]));
}
// The value itself is never printed.
finish(problems, `Secrets: none in ${files.length} files.`);
