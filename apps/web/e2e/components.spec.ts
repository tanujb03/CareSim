import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, type Page, test } from '@playwright/test';

/** Which pictures are kept. Every other size is still checked for width. */
const kept = (lang: string, theme: string, width: number) =>
  lang === 'en' ? width !== 768 : theme === 'day' && width === 360;

const GROUPS = ['Pressing', 'Entering', 'Speaking', 'Progress', 'Working', 'Copilot', 'Telling', 'Pages'];
const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

async function open(page: Page, group: string, theme: string, lang: string) {
  await page.goto(`/dev/components?group=${group}&theme=${theme}&lang=${lang}`);
  await page.locator('main[data-ready=true]').waitFor();
  // The lamp waits a second before it shows itself.
  if (group === 'Telling') await page.locator('.diya').waitFor();
  await page.evaluate(() => document.fonts.ready);
}

/** Nothing may push the page wider than the screen. */
const tooWide = (page: Page) =>
  page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    return document.documentElement.scrollWidth > width
      ? [...document.querySelectorAll('main *')]
          .filter((e) => e.getBoundingClientRect().right > width + 1)
          .map((e) => `${e.closest('[id]')?.id}: ${e.className}`)
      : [];
  });

for (const group of GROUPS) {
  for (const lang of ['en', 'mr']) {
    test(`${group}, ${lang}: day and evening, on three widths`, async ({ page }) => {
      for (const theme of ['day', 'evening']) {
        await open(page, group, theme, lang);
        for (const width of [360, 768, 1280]) {
          await page.setViewportSize({ width, height: 900 });
          expect.soft(await tooWide(page), `${theme} ${width}`).toEqual([]);
          if (kept(lang, theme, width))
            await expect.soft(page.locator(`#${group}`)).toHaveScreenshot(`${group}-${lang}-${theme}-${width}.png`);
        }
      }
    });
  }

  test(`${group}: at 200% zoom, and at 320`, async ({ browser }) => {
    // Zoomed to 200%, a page 1280 wide has room for 640, drawn at double size.
    const context = await browser.newContext({
      viewport: { width: 640, height: 450 },
      deviceScaleFactor: 2,
      reducedMotion: 'reduce',
      baseURL: 'http://localhost:3100',
    });
    const page = await context.newPage();
    for (const lang of ['en', 'mr']) {
      await open(page, group, 'day', lang);
      await page.setViewportSize({ width: 640, height: 450 });
      expect.soft(await tooWide(page), `${lang} zoomed`).toEqual([]);
      await page.setViewportSize({ width: 320, height: 450 });
      expect.soft(await tooWide(page), `${lang} 320`).toEqual([]);
    }
    await context.close();
  });

  test(`${group}: axe finds nothing wrong`, async ({ page }) => {
    for (const theme of ['day', 'evening']) {
      await open(page, group, theme, 'en');
      await page.addScriptTag({ content: axe });
      const found = await page.evaluate(async () => {
        const { axe } = window as unknown as { axe: typeof import('axe-core') };
        const { violations } = await axe.run('main', {
          runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'],
        });
        return violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target} ${n.any[0]?.message ?? ''}`));
      });
      expect.soft(found, theme).toEqual([]);
    }
  });
}

const OPENED: [name: string, group: string, button: string | RegExp, opened: string][] = [
  ['Dialog', 'Telling', 'Publish…', '.dialog'],
  ['Toast', 'Telling', 'Show a toast', '.toast'],
  ['Menu', 'Pages', 'More for Kavita', '.menu'],
  ['Sheet', 'Pages', 'Open a sheet', '.sheet'],
  ['Date picker', 'Pages', /^Due/, '.cal-popover'],
];

test('what opens: dialog, toast, menu, sheet and calendar', async ({ page }) => {
  for (const theme of ['day', 'evening']) {
    for (const [name, group, button, opened] of OPENED) {
      for (const width of [360, 1280]) {
        await page.setViewportSize({ width, height: 700 });
        await open(page, group, theme, 'en');
        await page.getByRole('button', { name: button }).click();
        await page.locator(opened).waitFor();
        await expect.soft(page).toHaveScreenshot(`opened-${name.replace(' ', '-')}-${theme}-${width}.png`);
      }
    }
  }
});

test('materials: the wall, the dado, paper and clay with their light and grain', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  for (const theme of ['day', 'evening']) {
    for (const group of ['Pressing', 'Speaking']) {
      await open(page, group, theme, 'en');
      await expect.soft(page).toHaveScreenshot(`materials-${group}-${theme}.png`, { stylePath: [] });
    }
  }
});
