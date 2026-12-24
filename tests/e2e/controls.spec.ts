import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { controlProblems } from './controls.ts';
import { PAGES } from './pages.ts';

const built: Record<string, string> = JSON.parse(
  readFileSync(new URL('../../apps/web/.next/server/app-paths-manifest.json', import.meta.url), 'utf8'),
);

test('every built page is opened by the tests below', () => {
  const pages = Object.keys(built)
    .filter((path) => path.endsWith('/page') && !path.startsWith('/_'))
    // Folders in brackets only group pages, and are not in the address.
    .map((path) => path.replace(/\/page$/, '').replace(/\/\([^/]+\)/g, '') || '/');
  expect(Object.keys(PAGES).sort()).toEqual(pages.sort());
});

for (const [path, states] of Object.entries(PAGES))
  for (const [state, open] of Object.entries(states))
    test(`${path}, ${state}: every control is registered, with the risk of its route`, async ({ page }) => {
      await open(page);
      expect(await controlProblems(page)).toEqual([]);
    });

test('the check itself finds what is wrong', async ({ page }) => {
  const problems = async (html: string) => {
    await page.setContent(html);
    return (await controlProblems(page)).map((problem) => problem.replace(/: <.*/s, ''));
  };
  const right = '<button data-control="visits.practise" data-risk="safe">Practise</button>';
  const choice = (inside: string) => `<fieldset data-control="me.theme" data-risk="change">${inside}</fieldset>`;
  expect(await problems(`<main>${right}${choice('<input type=radio><input type=radio>')}</main>`)).toEqual([]);
  for (const bare of ['<button>', '<a href="/">', '<input>', '<select>', '<p tabindex=0>', '<div role=button>'])
    expect(await problems(bare), bare).toEqual(['Not registered']);
  // Being inside something registered is not enough.
  expect(await problems(choice('<button>Other</button>'))).toEqual(['Not registered']);
  expect(await problems(right + right)).toEqual(['Two controls are called "visits.practise"']);
  expect(await problems('<button data-control="made.up" data-risk="safe">')).toEqual([
    'Not in the control list: "made.up"',
  ]);
  for (const risk of ['safe', 'critical'])
    expect(await problems(`<button data-control="me.sound" data-risk="${risk}">`)).toEqual([
      `"me.sound" says "${risk}", but its route "me.update" does not`,
    ]);
});
