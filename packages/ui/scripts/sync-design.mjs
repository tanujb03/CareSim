// pnpm --filter @caresim/ui run sync-design
// Copies the design's colours, sizes, fonts and pictures into this package. docs/design/project stays the
// source: change it there, run this, and commit both. A test fails when the two differ.
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DESIGN = new URL('../../../docs/design/project/', import.meta.url);
const UI = new URL('../', import.meta.url);
const ICONS = [new URL('../build/icons/', DESIGN), new URL('../../05-screens/build/icons/', DESIGN)];
const HEAD = '/* Made by scripts/sync-design.mjs from docs/design/project. Do not edit: change the design. */\n';

const names = (list) => list.map((t) => t.name);

/** tokens.css as designed, with the fonts found in ../../assets, and one value for each text style. */
export function tokensCss(css, tokens) {
  const fonts = css.replaceAll('url("fonts/', 'url("../../assets/fonts/');
  const styles = tokens.type.groups.flatMap((g) =>
    g.styles.map((s) => {
      const font = `${s.fontWeight} ${s.fontSize}/${s.lineHeight} var(--font-${g.family})`;
      return `  --text-${s.name}: ${font};`;
    }),
  );
  return `${HEAD}${fonts.trimEnd()}\n:root {\n${styles.join('\n')}\n}\n`;
}

/** The same names for Tailwind. Its own colours, sizes, corners and shadows are switched off. */
export function themeCss(tokens) {
  const map = (prefix, cut, list) => names(list).map((n) => `  --${prefix}-${n.replace(cut, '')}: var(--${n});`);
  const off = ['color', 'spacing', 'radius', 'shadow', 'inset-shadow', 'drop-shadow', 'text-shadow', 'font', 'text'];
  const lines = [
    ...off.map((n) => `  --${n}-*: initial;`),
    ...['font-weight', 'tracking', 'leading', 'ease', 'animate', 'blur', 'container'].map(
      (n) => `  --${n}-*: initial;`,
    ),
    '  --spacing: initial;',
    // Not a size: without it Tailwind has no min-w-0 or inset-0.
    '  --spacing-0: 0rem;',
    ...map('color', '', tokens.color.tokens),
    ...map('spacing', 'space-', tokens.spacing.tokens),
    ...map('radius', 'radius-', tokens.radius.tokens),
    ...map('shadow', 'shadow-', tokens.shadow.tokens),
    ...map('ease', 'ease-', tokens.easing.tokens),
    ...Object.keys(tokens.type.families).map((n) => `  --font-${n}: var(--font-${n});`),
  ];
  return `${HEAD}@theme inline {\n${lines.join('\n')}\n}\n`;
}

/** The times, as numbers, for the few places where code has to wait. */
export function tokensTs(tokens) {
  const lines = tokens.duration.tokens.map((t) => `  ${t.name.replace('time-', '')}: ${Number.parseInt(t.value, 10)},`);
  return `${HEAD}export const TIME = {\n${lines.join('\n')}\n} as const;\n`;
}

const iconName = (file) =>
  `${file
    .replace('.svg', '')
    .split('-')
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join('')}Icon`;

/** The Lucide icons the design uses, as one small component each, so a page loads only its own. */
export function iconsTs(folders) {
  const icons = new Map();
  for (const folder of folders) {
    for (const file of readdirSync(folder).filter((f) => f.endsWith('.svg'))) {
      const svg = readFileSync(new URL(file, folder), 'utf8').replace(/<metadata>[\s\S]*?<\/metadata>/g, '');
      const shapes = [...svg.matchAll(/<(path|circle|rect|line|polyline|polygon|ellipse)\b([^>]*?)\/?>/g)].map((m) => {
        const props = Object.fromEntries([...m[2].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]));
        return [m[1], props];
      });
      if (!shapes.length) throw new Error(`${file} has no shapes`);
      icons.set(iconName(file), shapes);
    }
  }
  const lines = [...icons]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([name, shapes]) => `export const ${name} = /*#__PURE__*/ icon(${JSON.stringify(shapes)});`);
  return `${HEAD}import { icon } from './icon.tsx';\n\n${lines.join('\n')}\n`;
}

/** Everything this package takes from the design: path inside the package, and its contents. */
export function designFiles() {
  const read = (path) => readFileSync(new URL(path, DESIGN));
  const tokens = JSON.parse(read('tokens.json').toString('utf8'));
  const files = new Map([
    ['src/styles/tokens.css', Buffer.from(tokensCss(read('tokens.css').toString('utf8'), tokens))],
    ['src/styles/theme.css', Buffer.from(themeCss(tokens))],
    ['src/tokens.ts', Buffer.from(tokensTs(tokens))],
    ['src/icons.ts', Buffer.from(iconsTs(ICONS))],
  ]);
  for (const [from, to] of [
    ['fonts', 'fonts'],
    ['assets/Clay', 'clay'],
    ['assets/Texture', 'texture'],
  ]) {
    for (const name of readdirSync(new URL(`${from}/`, DESIGN)).sort()) {
      if (!name.endsWith('.md')) files.set(`assets/${to}/${name}`, read(`${from}/${name}`));
    }
  }
  return files;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // Everything in assets/ comes from here, so a picture taken out of the design also goes away.
  rmSync(new URL('assets/', UI), { recursive: true, force: true });
  const files = designFiles();
  for (const [path, bytes] of files) {
    const to = new URL(path, UI);
    mkdirSync(new URL('./', to), { recursive: true });
    writeFileSync(to, bytes);
  }
  console.log(`${files.size} files copied from the design.`);
}
