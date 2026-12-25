import { expect, type Page, test } from '@playwright/test';
import { complete } from '../../packages/engine/src/examples/complete.ts';
import { largest } from '../../packages/engine/src/examples/largest.ts';

// The largest scenario the contract allows, with close to 100,000 situations.
const content = complete(largest);

async function start(page: Page) {
  await page.goto('/dev/checker');
  await page.getByLabel('A scenario, as JSON').fill(JSON.stringify(content));
  await page.getByRole('button', { name: 'Check' }).click();
}

test('the largest scenario is checked in 2 seconds, and the page still scrolls', async ({ page }) => {
  await page.goto('/dev/checker');
  await page.getByLabel('A scenario, as JSON').fill(JSON.stringify(content));
  // From the click until the answer is there: how long each picture took, and how often the page had moved.
  const seen = page.evaluate(
    () =>
      new Promise<{ took: number; pauses: { at: number; ms: number }[]; pictures: number; moved: number }>(
        (resolve) => {
          const button = [...document.querySelectorAll('button')].find((one) => one.textContent === 'Check');
          button?.click();
          const began = performance.now();
          let last = began;
          const pauses: { at: number; ms: number }[] = [];
          let pictures = 0;
          let moved = 0;
          let at = window.scrollY;
          const look = () => {
            const now = performance.now();
            if (now - last > 50) pauses.push({ at: Math.round(now - began), ms: Math.round(now - last) });
            last = now;
            pictures++;
            if (window.scrollY !== at) moved++;
            at = window.scrollY;
            if (document.querySelector('[data-ms]')) resolve({ took: now - began, pauses, pictures, moved });
            else requestAnimationFrame(look);
          };
          requestAnimationFrame(look);
        },
      ),
  );
  await page.mouse.move(600, 500);
  let isDone = false;
  void seen.then(() => {
    isDone = true;
  });
  while (!isDone) {
    await page.mouse.wheel(0, 40);
    await page.waitForTimeout(20);
  }
  const { took, pauses, pictures, moved } = await seen;
  const inside = Number(await page.locator('[data-ms]').getAttribute('data-ms'));
  console.log({ took, inside, pauses, pictures, moved });
  await expect(page.locator('[data-ms]')).toContainText('Walked 95838 situations');
  expect(took).toBeLessThan(2_000);
  // Walked by the page itself, the longest pause would be as long as the whole walk.
  expect(Math.max(0, ...pauses.map((one) => one.ms))).toBeLessThan(inside / 4);
  expect(moved).toBeGreaterThan(10);
});

test('it shows how far it is, and can be stopped', async ({ page }) => {
  await start(page);
  const progress = page.locator('[data-situations]');
  await expect.poll(async () => Number(await progress.getAttribute('data-situations'))).toBeGreaterThan(1_000);
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.locator('main').getByRole('alert')).toHaveText('Stopped');
  const at = await progress.getAttribute('data-situations');
  expect(Number(at)).toBeLessThan(95_838);
  await page.waitForTimeout(500);
  expect(await progress.getAttribute('data-situations')).toBe(at);
  await expect(page.locator('[data-ms]')).toHaveCount(0);
});
