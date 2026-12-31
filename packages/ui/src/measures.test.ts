import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const plain = (css: string) =>
  css
    .replace(/\s+/g, ' ')
    .replace(/ ?([,/()]) ?/g, '$1')
    .replace(/(?<![\d.])0\./g, '.');

const design = plain(
  [
    'project/components/bundle.css',
    '../05-screens/html/screens.css',
    '../05-screens/html/InviteCodes.html',
    'build/build_previews.py',
    '../05-screens/build/b3.py',
    'project/tokens.css',
  ]
    .map((f) => read(`../../../docs/design/${f}`))
    .join('\n'),
);
const measures = [...read('styles/measures/tokens.css').matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(
  ([, name = '', value = '']) => ({ name, value: plain(value) }),
);

// Given in words, not in CSS: "about 100ms a flower" (Garland), 0.7 s (the screen PathNotTaken), and the 30px line of Hindi and Marathi (part 1, Type).
const IN_WORDS = new Set(['--flower-time', '--part-time', '--text-body-tall']);

test('every component size is one the design uses', () => {
  const strange = measures.filter(({ name, value }) => {
    if (value.startsWith('var(') || IN_WORDS.has(name)) return false;
    return !new RegExp(
      `(?<![\\w.-])${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${/\w$/.test(value) ? '(?![\\w.%])' : ''}`,
    ).test(design);
  });
  expect(strange).toEqual([]);
});

test('every component size is used, and every name used exists', () => {
  const files = readdirSync(new URL('styles/', import.meta.url)).filter((f) => f.endsWith('.css'));
  const css = files.map((f) => read(`styles/${f}`)).join('\n');
  const all = css + read('styles/measures/tokens.css');
  const known = new Set([...all.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
  const used = new Set([...all.matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]));
  // Set by a component while it runs.
  const running = new Set(['--turns', '--apart', '--radix-popover-content-available-height']);
  expect([...used].filter((n) => !known.has(n) && !running.has(n ?? ''))).toEqual([]);
  expect(measures.map((m) => m.name).filter((n) => !used.has(n))).toEqual([]);
});
