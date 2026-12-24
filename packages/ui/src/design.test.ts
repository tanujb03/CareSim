import { readdirSync, readFileSync, statSync } from 'node:fs';
import { expect, test } from 'vitest';
import { designFiles } from '../scripts/sync-design.mjs';

const ui = new URL('../', import.meta.url);
const design = new URL('../../../docs/design/', import.meta.url);
const text = (path: string, from = ui) => readFileSync(new URL(path, from), 'utf8');

test('tokens, theme, fonts and pictures are the ones in the design', () => {
  const files = designFiles();
  const old = [...files].filter(([path, bytes]) => !readFileSync(new URL(path, ui)).equals(bytes)).map(([p]) => p);
  expect(old, 'run "pnpm --filter @caresim/ui run sync-design"').toEqual([]);
  const here = readdirSync(new URL('assets/', ui), { recursive: true, withFileTypes: true });
  expect(here.filter((f) => f.isFile())).toHaveLength([...files.keys()].filter((f) => f.startsWith('assets/')).length);
});

type Pair = [text: string, ground: string, theme: 'day' | 'evening', ratio: number, least: number, passes: boolean];
type Token = { name: string; value: { day: string; evening: string } };

function light(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// The pairs and their limits are the ones docs/design/build/build_tokens.py checks. It needs Python, this does not.
const pairs: Pair[] = JSON.parse(text('build/contrast.json', design));
const colours = new Map<string, Token['value']>(
  JSON.parse(text('project/tokens.json', design)).color.tokens.map((t: Token) => [t.name, t.value]),
);

test('the contrast list covers both themes', () => {
  expect(pairs).toHaveLength(80);
  expect(new Set(pairs.map((p) => p[2]))).toEqual(new Set(['day', 'evening']));
});

test.each(pairs)('contrast of %s on %s, %s', (front, back, theme, _ratio, least) => {
  const a = light(colours.get(front)?.[theme] ?? '');
  const b = light(colours.get(back)?.[theme] ?? '');
  expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toBeGreaterThanOrEqual(least);
});

test('fonts stay inside the limits of design section 20', () => {
  const kb = (...files: string[]) =>
    files.reduce((sum, f) => sum + statSync(new URL(`assets/fonts/${f}.woff2`, ui)).size, 0) / 1024;
  const anek = ['AnekDevanagari-400', 'AnekDevanagari-700'];
  expect(kb('AnekLatin', 'TiroHindi-Latin')).toBeLessThan(80);
  expect(kb(...anek, 'TiroHindi-Devanagari')).toBeLessThan(290);
  expect(kb(...anek, 'TiroMarathi-Devanagari')).toBeLessThan(290);
});

test('Marathi uses its own letters before the Hindi ones', () => {
  expect(text('src/styles/tokens.css')).toMatch(/--font-person-mr: "Tiro Marathi", "Tiro",/);
  expect(text('src/styles/base.css')).toMatch(/\.quote:lang\(mr\) \{\s*font-family: var\(--font-person-mr\)/);
});

test('Devanagari files are asked for only by Devanagari letters, and text never waits for a font', () => {
  const faces = text('src/styles/tokens.css').match(/@font-face \{[^}]+\}/g) ?? [];
  expect(faces).toHaveLength(8);
  for (const face of faces) {
    expect(face).toContain('font-display: swap');
    if (face.includes('Devanagari')) expect(face).toMatch(/unicode-range: U\+0900-097F/);
  }
});

test('INV-19 the components need no 3D, camera or sound library', () => {
  const { dependencies } = JSON.parse(text('package.json'));
  expect(Object.keys(dependencies).sort()).toEqual(['radix-ui', 'react', 'react-dom']);
});
