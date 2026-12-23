// pnpm sizes: compares the built pages with the limit in docs/02-system-design.md, section 20.
// 3D, sound and fonts have limits there too. They are measured here from the chapter that adds them.
import { existsSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { ROOT } from './files.mjs';

const NEXT = `${ROOT}apps/web/.next/`;

export function pageLimitKB(design) {
  const m = design.match(/^\| First JavaScript load, trainee pages \| (\d+) KB compressed \|$/m);
  if (!m) throw new Error('Section 20 of the design no longer has the line "First JavaScript load, trainee pages"');
  return Number(m[1]);
}

/** The scripts a browser loads for one page: the shared ones, then those of the page and its layouts. */
export function scriptsOf(shared, clientManifest) {
  const scope = {};
  new Function('globalThis', 'self', clientManifest)(scope, scope);
  const entries = Object.values(scope.__RSC_MANIFEST ?? {}).flatMap((m) => Object.values(m.entryJSFiles).flat());
  if (!entries.length)
    throw new Error('Next.js changed the shape of its build files. Fix scriptsOf in check-sizes.mjs');
  return [...new Set([...shared, ...entries])];
}

function main() {
  if (!existsSync(`${NEXT}build-manifest.json`)) throw new Error('There is no built app. Run "pnpm build" first');
  const limit = pageLimitKB(readFileSync(`${ROOT}docs/02-system-design.md`, 'utf8'));
  const json = (f) => JSON.parse(readFileSync(NEXT + f, 'utf8'));
  const shared = json('build-manifest.json').rootMainFiles;
  const pages = Object.keys(json('server/app-paths-manifest.json')).filter(
    (p) => /\/page$/.test(p) && !p.startsWith('/_'),
  );
  if (!pages.length) throw new Error('The built app has no pages');
  let tooBig = 0;
  for (const page of pages) {
    const files = scriptsOf(shared, readFileSync(`${NEXT}server/app${page}_client-reference-manifest.js`, 'utf8'));
    const kb = files.reduce((sum, f) => sum + gzipSync(readFileSync(NEXT + f)).length, 0) / 1024;
    const over = kb > limit;
    if (over) tooBig++;
    console.log(`${page.replace(/\/page$/, '') || '/'}  ${kb.toFixed(1)} KB of ${limit} KB${over ? '  TOO BIG' : ''}`);
  }
  if (tooBig) process.exit(1);
}

if (process.argv[1]?.endsWith('check-sizes.mjs')) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
