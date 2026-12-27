import { expect, type Page, test } from '@playwright/test';

const room = (page: Page) => page.locator('[data-room]');
const moving = async (page: Page) => expect(room(page)).toHaveAttribute('data-room', 'moving', { timeout: 40_000 });
/** In ms: how late pictures are made, how often the room is looked at, and how long a slow picture takes. */
const [LATE, LOOK, SLOW] = [60, 15, 1500];
const pictureIsThere = (page: Page, name: string) =>
  expect
    .poll(() =>
      room(page)
        .locator(`img[data-still="${name}"]`)
        .evaluateAll((all) =>
          (all as HTMLImageElement[]).some((i) => i.naturalWidth > 0 && getComputedStyle(i).opacity === '1'),
        ),
    )
    .toBe(true);

test('INV-19 when the device takes the 3D away, the still picture is there', async ({ page }) => {
  await page.goto('/dev/room?level=medium');
  await moving(page);
  // The still picture lies ready under the moving one. From here on nothing more can be loaded.
  await pictureIsThere(page, '1-wary-phone');
  await page.route('**/*.webp', (r) => r.abort());

  await room(page)
    .locator('canvas')
    .evaluate((canvas: HTMLCanvasElement) => {
      canvas.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
    });

  await expect(room(page)).toHaveAttribute('data-room', 'still');
  await expect(room(page).locator('canvas')).toHaveCount(0);
  await pictureIsThere(page, '1-wary-phone');
});

test('INV-19 with 3D blocked completely the whole visit can be seen, and nothing of the 3D is loaded', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind.startsWith('webgl') ? null : (get as (...all: unknown[]) => unknown).call(this, kind, ...rest);
    } as typeof get;
  });
  const loaded: string[] = [];
  page.on('request', (r) => loaded.push(r.url()));
  await page.goto('/dev/room');
  await pictureIsThere(page, '1-wary-phone');
  const trust = page.getByLabel('Wary to trusting');
  const cue = page.getByLabel('What his body does');
  for (const [warmth, name, picture] of [
    ['0.25', 'wary', '2-wary'],
    ['0.25', 'looks_to_window', '2-wary--looks_to_window'],
    ['0.5', 'looks_up', '3-looks_up'],
    ['0.5', 'looks_down', '3-looks_up--looks_down'],
    ['1', 'open_hands', '5-open_hands'],
    ['1', 'settled', '5-settled'],
  ] as const) {
    await trust.fill(warmth);
    await cue.selectOption(name);
    await pictureIsThere(page, `${picture}-phone`);
    await expect(room(page)).toHaveAttribute('aria-label', `Mr. Joshi: ${name}`);
  }
  expect(loaded.filter((url) => url.includes('.glb') || url.includes('light-'))).toEqual([]);
  // Only what was needed: seven pictures, and one more each time two choices were made one after the other.
  expect(new Set(loaded.filter((url) => url.includes('-phone'))).size).toBeLessThanOrEqual(11);
  expect(loaded.filter((url) => url.includes('-wide'))).toEqual([]);
});

test('when pictures come too slowly he goes from High to Medium to still pictures by himself, and nothing is lost', async ({
  page,
}) => {
  test.slow();
  await page.addInitScript(
    ([late = 0, look = 0]) => {
      // First the page is told that pictures come 60 times a second, whatever this computer can do. Then they really come late.
      const state = { late: false, clock: 0, before: 0 };
      Object.assign(window, { state });
      const next = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (draw) =>
        next((now) => {
          const tell = () => {
            // Everybody who asked for the same picture is told the same time.
            if (now !== state.before) state.clock += state.late ? late : 1000 / 60;
            state.before = now;
            draw(state.clock);
          };
          if (state.late) setTimeout(tell, late);
          else tell();
        });
      const seen: { levels: string[]; empty: number; words: string[] } = { levels: [], empty: 0, words: [] };
      Object.assign(window, { seen });
      setInterval(() => {
        const room = document.querySelector<HTMLElement>('[data-room]');
        if (!room) return;
        const level = room.dataset.level ?? '';
        if (seen.levels.at(-1) !== level) seen.levels.push(level);
        const words = room.getAttribute('aria-label') ?? '';
        if (seen.words.at(-1) !== words) seen.words.push(words);
        const canvas = room.querySelector('canvas');
        const holder = canvas?.closest<HTMLElement>('[style*="opacity"]');
        const drawn = holder ? Number(getComputedStyle(holder).opacity) : 0;
        const still = [...room.querySelectorAll('img')].some(
          (i) => i.naturalWidth > 0 && getComputedStyle(i).opacity === '1',
        );
        if (room.dataset.began === undefined && (drawn === 1 || still)) room.dataset.began = '';
        if (room.dataset.began !== undefined && drawn < 1 && !still) seen.empty++;
      }, look);
    },
    [LATE, LOOK],
  );
  await page.goto('/dev/room?warmth=0.5');
  await expect(room(page)).toHaveAttribute('data-level', 'high', { timeout: 40_000 });
  await page.evaluate(() => {
    (window as unknown as { state: { late: boolean } }).state.late = true;
  });
  await expect(room(page)).toHaveAttribute('data-level', 'medium', { timeout: 15_000 });
  await expect(room(page)).toHaveAttribute('data-room', 'moving');
  await expect(room(page)).toHaveAttribute('data-level', 'low', { timeout: 15_000 });
  await expect(room(page).locator('canvas')).toHaveCount(0);
  await pictureIsThere(page, '3-looks_up-phone');
  const seen = await page.evaluate(() => (window as unknown as { seen: object }).seen);
  expect(seen).toEqual({
    levels: ['low', 'medium', 'high', 'medium', 'low'],
    empty: 0,
    words: ['Mr. Joshi: as his trust says'],
  });

  // The next visit begins where this one ended.
  await page.reload();
  await page.evaluate(() => {
    (window as unknown as { state: { late: boolean } }).state.late = false;
  });
  await pictureIsThere(page, '3-looks_up-phone');
  await expect(room(page)).toHaveAttribute('data-level', 'low');
});

test('at most 110,000 triangles are drawn in 60 calls, counting his shadow, at both levels', async ({ page }) => {
  for (const [level, warmth] of [
    ['medium', 0],
    ['high', 1],
  ]) {
    await page.goto(`/dev/room?level=${level}&warmth=${warmth}`);
    const load = page.locator('[data-load]');
    await expect
      .poll(async () => JSON.parse((await load.getAttribute('data-load')) ?? '{}').triangles ?? 0, { timeout: 40_000 })
      .toBeGreaterThan(50_000);
    for (let i = 0; i < 4; i++) {
      const { triangles, drawCalls } = JSON.parse((await load.getAttribute('data-load')) ?? '{}');
      expect(triangles).toBeLessThanOrEqual(110_000);
      expect(drawCalls).toBeLessThanOrEqual(60);
      await page.waitForTimeout(500);
    }
  }
});

test('for somebody who asked for less movement nothing moves by itself, and a new cue still arrives', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/dev/room?warmth=1&level=medium');
  await moving(page);
  const canvas = page.locator('canvas').first();
  await page.waitForTimeout(1500);
  const before = await canvas.screenshot();
  // Longer than the wind and a glance need to come.
  await page.waitForTimeout(6000);
  expect(before.equals(await canvas.screenshot())).toBe(true);
  await page.getByLabel('What his body does').selectOption('looks_down');
  await expect.poll(async () => before.equals(await canvas.screenshot())).toBe(false);
});

test('by button or by key you come down to his level, and stand up again, at every level of quality', async ({
  page,
}) => {
  for (const level of ['medium', 'low']) {
    await page.goto(`/dev/room?level=${level}`);
    if (level === 'medium') await moving(page);
    else await pictureIsThere(page, '1-wary-phone');
    // Without the glances, which would change the picture by themselves.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForTimeout(800);
    const standing = await room(page).screenshot();
    const looks = async (same: boolean) =>
      expect.poll(async () => standing.equals(await room(page).screenshot()), { timeout: 10_000 }).toBe(same);
    await page.getByRole('button', { name: 'Come down to his level' }).click();
    await looks(false);
    await page.getByRole('button', { name: 'Stand up' }).click();
    await looks(true);
    await page.locator('body').click({ position: { x: 5, y: 820 } });
    await page.keyboard.press('ArrowDown');
    await looks(false);
    await expect(page.getByRole('button', { name: 'Stand up' })).toBeVisible();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
  }
});

test('INV-19 without 3D and without any picture the words stand on the wall, and the picture comes when it can', async ({
  page,
}) => {
  await page.route('**/*.webp', (r) => r.abort());
  await page.goto('/dev/room?level=low&cue=wary');
  await expect(room(page).getByText('Mr. Joshi: wary')).toBeVisible();
  await page.unroute('**/*.webp');
  await pictureIsThere(page, '1-wary-phone');
  await expect(room(page).getByText('Mr. Joshi: wary')).toHaveCount(0);

  // The next picture is slow. The one before stays until it is there.
  await page.route('**/*.webp', async (r) => {
    await new Promise((done) => setTimeout(done, SLOW));
    await r.continue();
  });
  await page.getByLabel('What his body does').selectOption('looks_down');
  await page.waitForTimeout(700);
  await pictureIsThere(page, '1-wary-phone');
  await pictureIsThere(page, '1-wary--looks_down-phone');
});

test('still pictures fade into each other, also for somebody who asked for less movement', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/dev/room?level=low&cue=wary');
  await pictureIsThere(page, '1-wary-phone');
  await page.evaluate(() => {
    const seen: number[] = [];
    Object.assign(window, { seen });
    const look = () => {
      const img = document.querySelector('img[data-still="1-wary--looks_down-phone"]');
      if (img) seen.push(Number(getComputedStyle(img).opacity));
      requestAnimationFrame(look);
    };
    look();
  });
  await page.getByLabel('What his body does').selectOption('looks_down');
  await pictureIsThere(page, '1-wary--looks_down-phone');
  await page.waitForTimeout(600);
  const between = await page.evaluate(
    () => (window as unknown as { seen: number[] }).seen.filter((o) => o > 0.05 && o < 0.95).length,
  );
  expect(between).toBeGreaterThan(3);
});
