// Runs before a file is written or edited. Exit 2 stops it.
import { readFileSync } from 'node:fs';
import { relative } from 'node:path';
const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const { tool_input: t = {} } = JSON.parse(readFileSync(0, 'utf8') || '{}');
const file = relative(root, String(t.file_path ?? t.notebook_path ?? '')).replace(/\\/g, '/');
const text = String(t.content ?? t.new_string ?? '');
const no = (why) => { console.error(`Blocked: ${why}`); process.exit(2); };
if (/(^|\/)\.env(?!\.example$)(\.|$)/i.test(file)) no('secrets are typed by Tanuj, never by Claude. Add the name to .env.example instead.');
if (/^packages\/engine\/src\//.test(file)) {
  const m = text.match(/\bDate\.now\s*\(|\bnew Date\s*\(\s*\)|\bMath\.random\s*\(|\bcrypto\.random|\bfetch\s*\(|from\s+['"](node:|mongodb|express|undici|axios)[^'"]*['"]/);
  if (m) no(`packages/engine may not use "${m[0]}". The same input must always give the same output (docs/02-system-design.md, sections 4.1 and 7). Pass the value in instead.`);
}
if (/^(apps|packages)\/.+\.(ts|tsx)$/.test(file) && /\b(it|test|describe)\.(only|skip)\s*\(/.test(text)) no('no skipped or single-run tests. Fix the test, or record the problem in docs/status.md and ask.');
