// Runs before every shell command. Exit 2 stops the command and tells Claude why.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const { messageProblems, accountProblems, OWNER } = await import(pathToFileURL(join(root, 'tools/guard.mjs')));
const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
const cmd = String(input.tool_input?.command ?? '');
const no = (why) => { console.error(`Blocked: ${why}\nRule: CLAUDE.md, "GitHub". Do not work around it. If it seems wrong, ask Tanuj.`); process.exit(2); };
const usesGit = /\bgit(\.exe)?\b/i.test(cmd);
const usesGh = /(^|[\s;&|(])gh(\.exe)?\s/i.test(cmd);
if (!usesGit && !usesGh) process.exit(0);

if (usesGit) {
  if (/--no-verify\b/.test(cmd) || /\bcommit\b[^;&|]*\s-[a-zA-Z]*n[a-zA-Z]*(\s|$)/.test(cmd.replace(/(["'])(?:\\.|(?!\1).)*\1/g, '""'))) no('the checks before a commit or push may not be skipped.');
  if (/core\.hooksPath|HUSKY=0/i.test(cmd) && !/--get\b/.test(cmd)) no('the checks may not be turned off.');
  if (/\bconfig\b[^;&|]*\buser\.(name|email)\b\s+\S/i.test(cmd) || /(^|\s)-c\s*["']?user\./i.test(cmd) || /--author\b/.test(cmd) || /GIT_(AUTHOR|COMMITTER)_(NAME|EMAIL)/.test(cmd)) no(`commits are always by ${OWNER.name}. Run "node tools/setup-git.mjs" if the name is wrong.`);
  if (/\bpush\b[^;&|]*(\s--force(?!-with-lease)\b|\s-[a-zA-Z]*f\b|\s\+\S)/.test(cmd)) no('no forced pushes.');
  if (/\badd\b[^;&|]*(\s-[a-zA-Z]*f\b|\s--force\b)/.test(cmd)) no('ignored files stay out of the repository.');
  if (/\bremote\s+(add|set-url)\b/.test(cmd) && !cmd.includes(OWNER.repo)) no(`the only remote is ${OWNER.repo}.`);
}
if (usesGh && /\bgh(\.exe)?\s+auth\s+(login|logout|switch|refresh|token|setup-git)\b/i.test(cmd)) no('Tanuj signs in to GitHub himself.');
if (usesGh && /\bgh(\.exe)?\s+repo\s+(delete|edit|rename|archive|transfer)\b/i.test(cmd)) no('changes to the repository itself are Tanuj\'s to make.');

const writes = /\bgit(\.exe)?\b[^;&|]*\b(commit|push|tag|merge)\b/i.test(cmd) || (usesGh && /\bgh(\.exe)?\s+(pr|issue|release|api|gist|label|repo|workflow|run|project)\b/i.test(cmd));
if (writes) {
  const bad = messageProblems(cmd.replace(/\\n/g, '\n').replace(/(["'])(?=\s*(co-?authored-by|claude-|anthropic-))/gi, '\n'));
  if (bad.length) no(`the text has ${bad.join(', ')}. Write it again without any.`);
}
const sends = /\bgit(\.exe)?\b[^;&|]*\bpush\b/i.test(cmd) || (usesGh && writes);
if (sends) { const p = accountProblems(); if (p.length) no(`${p[0]}. Nothing was sent.`); }
