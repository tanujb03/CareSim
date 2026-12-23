import { describe, expect, test } from 'vitest';
import { styleProblems } from './check-style.mjs';

const count = (text, file = 'packages/ui/src/a.tsx') => styleProblems(file, text).length;

describe('refused in code', () => {
  test.each([
    ['hex colour', "const c = '#c65d3b';"],
    ['short hex colour in a class', 'const a = <p className="text-[#fff]" />;'],
    ['rgb colour', "const c = 'rgb(1 2 3)';"],
    ['colour name', "const s = { color: 'white' };"],
    ['pixels in a string', "const s = '12px';"],
    ['pixels in a template', 'const s = `calc(100% - 12px)`;'],
    ['a number of pixels in a style', 'const a = <p style={{ marginTop: 8 }} />;'],
    ['time in a string', "const s = 'opacity 200ms';"],
    ['time as a number', 'const t = { duration: 0.3 };'],
    ['time in a timer', 'setTimeout(f, 500);'],
  ])('%s', (_what, text) => expect(count(text)).toBe(1));
});

describe('allowed in code', () => {
  test.each([
    ['a token', "const s = 'var(--clay-600)';"],
    ['zero', 'const a = <p style={{ margin: 0 }} />;'],
    ['a link to a place on the page', 'const a = <a href="#fade">x</a>;'],
    ['a comment', '// about 12px, #fff, 200ms'],
    ['ordinary words and numbers', "const s = 'Visit 12 of 40'; const n = 12;"],
    ['a timer with a token', 'setTimeout(f, times.short);'],
  ])('%s', (_what, text) => expect(count(text)).toBe(0));
  test('the tokens themselves, tests, and other packages', () => {
    expect(count("export const c = '#c65d3b';", 'packages/ui/src/tokens.ts')).toBe(0);
    expect(count("const c = '#c65d3b';", 'packages/ui/src/a.test.tsx')).toBe(0);
    expect(count("const c = '#c65d3b';", 'packages/scene/src/a.ts')).toBe(0);
  });
});

test('styles in CSS files', () => {
  const css = (text) => count(text, 'apps/web/src/app/a.css');
  expect(css('.a { color: #fff; }')).toBe(1);
  expect(css('.a { color: black }')).toBe(1);
  expect(css('.a { padding: 4px }')).toBe(1);
  expect(css('.a { transition: opacity .2s; }')).toBe(1);
  expect(css('#fade:hover { color: var(--ink); /* 4px */ }')).toBe(0);
  expect(css('@media (min-width: 768px) { .a { margin: 0 } }')).toBe(0);
});

test('@ts-ignore needs a reason, in every package', () => {
  const file = 'packages/engine/src/a.ts';
  expect(count('// @ts-ignore\nf();', file)).toBe(1);
  expect(count('/* @ts-expect-error */\nf();', file)).toBe(1);
  expect(count('// @ts-expect-error the library has no types for this\nf();', file)).toBe(0);
});

test('names the line', () => {
  expect(styleProblems('packages/ui/src/a.ts', "\n\nconst c = '#fff';")[0]).toMatchObject({ line: 3 });
});
