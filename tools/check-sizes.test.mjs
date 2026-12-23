import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { pageLimitKB, scriptsOf } from './check-sizes.mjs';
import { ROOT } from './files.mjs';

test('the limit comes from the design', () => {
  expect(pageLimitKB(readFileSync(`${ROOT}docs/02-system-design.md`, 'utf8'))).toBeGreaterThan(0);
  expect(() => pageLimitKB('something else')).toThrow('Section 20');
});

test('a page loads the shared scripts and its own, each once', () => {
  const manifest = `globalThis.__RSC_MANIFEST = { '/page': { entryJSFiles: { layout: ['b.js'], page: ['b.js', 'c.js'] } } };`;
  expect(scriptsOf(['a.js'], manifest)).toEqual(['a.js', 'b.js', 'c.js']);
});

test('stops when Next.js changes its files, instead of measuring too little', () => {
  expect(() => scriptsOf(['a.js'], '')).toThrow('changed the shape');
});
