import { expect, test } from '@playwright/test';

test('INV-19 when the device takes the 3D away, the still picture is there', async ({ page }) => {
  await page.goto('/dev/room');
  const room = page.locator('[data-room]');
  await expect(room).toHaveAttribute('data-room', 'moving', { timeout: 40_000 });
  await expect(room.locator('img')).toHaveCount(0);

  await room.locator('canvas').evaluate((canvas: HTMLCanvasElement) => {
    canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
  });

  await expect(room).toHaveAttribute('data-room', 'still');
  await expect(room.locator('canvas')).toHaveCount(0);
  const picture = room.getByAltText('Mr. Joshi sits on his bed, holding a towel to his chest, looking away.');
  await expect(picture).toBeVisible();
  await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
});

test('at most 110,000 triangles are drawn, counting his shadow', async ({ page }) => {
  for (const warmth of [0, 1]) {
    await page.goto(`/dev/room?warmth=${warmth}`);
    const load = page.locator('[data-load]');
    await expect
      .poll(async () => JSON.parse((await load.getAttribute('data-load')) ?? '{}').triangles ?? 0, { timeout: 40_000 })
      .toBeGreaterThan(50_000);
    // Between two poses the shadow is not drawn again, so the largest of several counts is the one that matters.
    let most = 0;
    for (let i = 0; i < 6; i++) {
      most = Math.max(most, JSON.parse((await load.getAttribute('data-load')) ?? '{}').triangles);
      await page.waitForTimeout(500);
    }
    expect(most).toBeLessThanOrEqual(110_000);
  }
});

test('for somebody who asked for less movement nothing moves by itself, and a new cue still arrives', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/dev/room?warmth=1');
  await expect(page.locator('[data-room]')).toHaveAttribute('data-room', 'moving', { timeout: 40_000 });
  const canvas = page.locator('canvas').first();
  await page.waitForTimeout(1500);
  const before = await canvas.screenshot();
  // Longer than the wind and a glance need to come.
  await page.waitForTimeout(6000);
  expect(before.equals(await canvas.screenshot())).toBe(true);
  await page.getByLabel('What his body does').selectOption('looks_down');
  await expect.poll(async () => before.equals(await canvas.screenshot())).toBe(false);
});
