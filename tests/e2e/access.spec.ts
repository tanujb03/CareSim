import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, type Page, test } from '@playwright/test';
import { PAGES } from './pages.ts';

const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

async function wrong(page: Page): Promise<string[]> {
  await page.addScriptTag({ content: axe });
  return page.evaluate(async () => {
    const { axe } = window as unknown as { axe: typeof import('axe-core') };
    const runOnly = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
    const { violations } = await axe.run(document, { runOnly });
    return violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target} ${n.any[0]?.message ?? ''}`));
  });
}

for (const [path, states] of Object.entries(PAGES))
  for (const [state, open] of Object.entries(states))
    test(`${path}, ${state}: axe finds nothing in day and evening, and nothing is wider than a phone or a page at 200%`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 360, height: 740 });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await open(page);
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme });
        await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme === 'dark' ? 'evening' : 'day');
        expect.soft(await wrong(page), colorScheme).toEqual([]);
      }
      // 640 wide is a laptop at 200%, 320 the narrowest phone, and 195 a phone at 200%.
      for (const width of [360, 320, 195, 640]) {
        await page.setViewportSize({ width, height: 740 });
        const wide = await page.evaluate(() => document.documentElement.scrollWidth);
        expect.soft(wide, `${width} wide`).toBeLessThanOrEqual(width);
      }
    });

for (const [path, states] of Object.entries(PAGES)) {
  const [first] = Object.entries(states);
  if (first && path !== '/')
    test(`${path}: whatever the Tab key reaches is not hidden behind the bar`, async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 420 });
      await first[1](page);
      const hidden: string[] = [];
      for (let i = 0; i < 25; i++) {
        await page.keyboard.press('Tab');
        const under = await page.evaluate(() => {
          const at = document.activeElement;
          const bar = document.querySelector('.tab-bar, .foot-bar');
          if (!at || !bar || at === document.body || bar.contains(at)) return undefined;
          return at.getBoundingClientRect().bottom > bar.getBoundingClientRect().top + 1
            ? at.getAttribute('data-control')
            : undefined;
        });
        if (under) hidden.push(under);
      }
      expect(hidden).toEqual([]);
    });
}

for (const colorScheme of ['light', 'dark'] as const)
  test(`the break of a visit is one press away on a phone at 200%, ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.setViewportSize({ width: 195, height: 422 });
    await PAGES['/visit/[id]']?.['on this device']?.(page);
    const button = page.getByRole('button', { name: 'Break' });
    await expect(button).toBeInViewport({ ratio: 1 });
    await page.getByText('He holds the towel and looks away.').scrollIntoViewIfNeeded();
    await expect(button).toBeInViewport({ ratio: 1 });
    // The real API knows nothing of this visit, and the break begins without it.
    await page.route('**/api/v1/attempts/*/pause', (route) => route.abort());
    await button.click();
    await expect(page.getByRole('button', { name: 'Go back to him' })).toBeVisible();
  });
