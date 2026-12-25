// Used by .github/workflows/packages.yml, once a week: which packages have known holes, and which are not the newest.
// It writes a summary in Markdown and changes nothing. By hand: node tools/packages-report.mjs
import { spawnSync } from 'node:child_process';
import { ROOT } from './files.mjs';

const WORST_FIRST = ['critical', 'high', 'moderate', 'low', 'info'];
const cell = (text) =>
  String(text ?? '')
    .replace(/\s+/g, ' ')
    .replaceAll('|', '\\|');
const table = (head, rows) =>
  [head, head.map(() => '---'), ...rows].map((row) => `| ${row.map(cell).join(' | ')} |`).join('\n');

/** `audit` and `outdated` are what pnpm prints with --json. Nothing: it could not be asked. */
export function report(audit, outdated) {
  const parts = ['## Packages'];
  if (!audit?.advisories) parts.push('### Known holes', 'pnpm could not ask. Run "pnpm audit" by hand.');
  else {
    const found = Object.values(audit.advisories).sort(
      (a, b) => WORST_FIRST.indexOf(a.severity) - WORST_FIRST.indexOf(b.severity),
    );
    parts.push(
      `### Known holes: ${found.length}`,
      found.length === 0
        ? 'None.'
        : table(
            ['How bad', 'Package', 'Versions', 'What'],
            found.map((one) => [one.severity, one.module_name, one.vulnerable_versions, `${one.title} ${one.url}`]),
          ),
    );
  }
  if (!outdated) parts.push('### Not the newest', 'pnpm could not ask. Run "pnpm outdated -r" by hand.');
  else {
    // One that several of our packages use comes as "mongodb@7.10.0" and "mongodb@7.10.0 (dev)".
    const names = Object.entries(outdated).map(([name, one]) => [name.replace(/(?<=.)@[^@]*$| \(dev\)$/g, ''), one]);
    const old = [...new Map(names)].sort(([a], [b]) => (a < b ? -1 : 1));
    parts.push(
      `### Not the newest: ${old.length}`,
      old.length === 0
        ? 'None.'
        : table(
            ['Package', 'Here', 'Newest', ''],
            old.map(([name, { current, wanted, latest, isDeprecated }]) => [
              ...[name, current ?? wanted, latest],
              isDeprecated ? 'given up by its makers' : '',
            ]),
          ),
      'A new major version needs an entry in `docs/decisions.md`. A version is taken when it is two weeks old (B-04).',
    );
  }
  return `${parts.join('\n\n')}\n`;
}

function ask(command) {
  // Both end with 1 when they find something, so only what they print counts.
  const { stdout } = spawnSync(command, { cwd: ROOT, shell: true, encoding: 'utf8', maxBuffer: 50_000_000 });
  try {
    return JSON.parse(stdout);
  } catch {
    return undefined;
  }
}

if (process.argv[1]?.endsWith('packages-report.mjs'))
  process.stdout.write(report(ask('pnpm audit --json'), ask('pnpm outdated -r --format json')));
