// Runs when a session starts. What it prints is added to Claude's context.
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const run = (c, ...a) => { try { return execFileSync(c, a, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 20000 }).trim(); } catch { return ''; } };
const out = [];
if (existsSync(join(root, '.git'))) {
  if (run('git', 'config', '--local', 'core.hooksPath') !== '.githooks' || !run('git', 'config', '--local', 'user.email')) run('node', 'tools/setup-git.mjs');
  out.push(`Git name: ${run('git', 'config', 'user.name')} <${run('git', 'config', 'user.email')}>. Branch: ${run('git', 'branch', '--show-current') || 'none'}. Changed files: ${run('git', 'status', '--porcelain').split('\n').filter(Boolean).length}.`);
}
const status = join(root, 'docs/status.md');
if (existsSync(status)) out.push(readFileSync(status, 'utf8').split('\n').slice(0, 45).join('\n'));
if (existsSync(join(root, 'private/promptbook/README.md'))) out.push('The promptbook is in private/promptbook/. It is ignored by git, so open it by path; searches may skip it.');
console.log(out.join('\n\n'));
