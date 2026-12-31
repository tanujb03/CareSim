import { type Browser, type BrowserContext, devices, expect, type Page, test } from '@playwright/test';
import { PIN } from '../e2e/people.ts';

// The page of a visit in a real browser, against the real API. The stand-in hears an event when its name is said, and
// takes 12 seconds longer when somebody says "think 12" (../slow-api.mjs).

const NAMES = [
  'keyboard',
  'phone',
  'slow',
  'network',
  'saving',
  'reload',
  'ai',
  'sheet',
  'refresh',
  'none',
  'asleep',
  'moved',
  'long',
] as const;
type Name = (typeof NAMES)[number];
const SCENARIO = '0193f2a0-6688-7abc-8def-012345678939';
const LAPTOP = { viewport: { width: 1280, height: 800 } };

const open: BrowserContext[] = [];
test.afterEach(async () => {
  for (const one of open.splice(0)) await one.close();
});

async function signIn(browser: Browser, name: Name, device: object): Promise<Page> {
  const { baseURL: origin = '' } = test.info().project.use;
  const context = await browser.newContext({ ...device, baseURL: origin });
  open.push(context);
  const page = await context.newPage();
  const data = { login: `SHAKTI-0${380 + NAMES.indexOf(name)}`, secret: PIN, sharedPhone: false };
  const res = await page.request.post('/api/v1/auth/sign-in', { data, headers: { origin } });
  expect(res.status(), await res.text()).toBe(200);
  return page;
}
/** Signs in and opens a new visit on its own page. */
async function begin(browser: Browser, name: Name, device: object = LAPTOP): Promise<Page> {
  const page = await signIn(browser, name, device);
  await page.goto('/dev/visit');
  await page.getByLabel('ID of a published scenario').fill(SCENARIO);
  await page.getByRole('button', { name: 'Begin' }).click();
  await page.waitForURL('**/dev/visit?id=*');
  await page.goto(`/visit/${new URL(page.url()).searchParams.get('id')}`);
  await expect(page.getByRole('button', { name: 'Leave the visit' })).toBeVisible();
  return page;
}
const phone = () => {
  const { defaultBrowserType: _, ...pixel } = devices['Pixel 7'];
  return { ...pixel, viewport: { width: 390, height: 844 } };
};
const field = (page: Page) => page.getByLabel('What do you say?');
const answer = (page: Page) => page.locator('.line--arriving');
/** What the server has saved. */
async function saved(page: Page): Promise<string[]> {
  const id = new URL(page.url()).pathname.split('/').at(-1);
  const kept = await page.evaluate((visit) => sessionStorage.getItem(`caresim.visit.${visit}`), id);
  const [no = '', key = ''] = kept?.split('.') ?? [];
  const headers = { 'x-device-key': key, 'x-device-no': no };
  const res = await page.request.get(`/api/v1/attempts/${id}`, { headers });
  const { turns } = (await res.json()) as { turns: { text?: string }[] };
  return turns.map(({ text }) => text ?? '');
}
/** Tab, until the focus is there. No mouse and no finger. */
async function tabTo(page: Page, name: string) {
  for (let i = 0; i < 20; i++) {
    const at = await page.evaluate(() => {
      const one = document.activeElement;
      const label = one?.id ? document.querySelector(`label[for="${one.id}"]`)?.textContent : undefined;
      return one?.getAttribute('aria-label') ?? label ?? one?.textContent;
    });
    if (at === name) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`The Tab key never reaches "${name}"`);
}

test('a whole visit by keyboard only, up to the good ending', async ({ browser }) => {
  const page = await begin(browser, 'keyboard');
  await tabTo(page, 'What do you say?');
  // In the empty field the arrow down has no other work.
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('button', { name: 'Stand up' })).toBeVisible();
  for (const words of [
    'asked permission, offered choice, acknowledged feeling',
    'asked open question',
    'acknowledged feeling',
  ]) {
    const before = await page.locator('.line').textContent();
    await page.keyboard.type(words);
    await page.keyboard.press('Enter');
    await expect(page.locator('.visit .mine')).toHaveText(words);
    await expect(answer(page)).toBeVisible();
    expect(await page.locator('.line').textContent()).not.toBe(before);
    // The field never lost the focus.
    await expect(field(page)).toBeFocused();
  }
  await tabTo(page, 'Break');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Take your time' })).toBeFocused();
  await tabTo(page, 'Go back to him');
  await page.keyboard.press('Enter');
  await tabTo(page, 'What do you say?');
  await page.keyboard.type('invited participation');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('link', { name: 'Go to my visits' })).toBeVisible();
  await tabTo(page, 'Go to my visits');
  await page.keyboard.press('Enter');
  await page.waitForURL('**/visits');
});

test('INV-19 on a phone, without 3D: typing opens and closes, and every word is there', async ({ browser }) => {
  const page = await begin(browser, 'phone', phone());
  await page.getByRole('button', { name: 'Type' }).click();
  await expect(field(page)).toBeFocused();
  await field(page).fill('asked permission');
  await page.getByRole('button', { name: 'Say it to him' }).click();
  await expect(page.getByRole('button', { name: 'Type' })).toBeFocused();
  await expect(answer(page)).toBeVisible();
  await expect(page.locator('.cue')).not.toBeEmpty();
  await expect(page.getByText(/^Hint:/)).toBeVisible();
});

test('the keyboard of a phone never covers his words, the field or the button', async ({ browser }) => {
  const page = await begin(browser, 'sheet', phone());
  await page.getByRole('button', { name: 'Type' }).click();
  // What is left above the keyboard of an ordinary phone, and of a small one.
  for (const height of [508, 380]) {
    await page.evaluate((left) => {
      const view = window.visualViewport;
      Object.defineProperty(view, 'height', { configurable: true, value: left });
      view?.dispatchEvent(new Event('resize'));
    }, height);
    for (const one of [
      page.locator('.line'),
      page.locator('.line .who'),
      field(page),
      page.getByRole('button', { name: 'Say it to him' }),
    ])
      await expect
        .poll(async () => {
          const box = await one.boundingBox();
          return box && box.y >= 0 && box.y + box.height <= height;
        })
        .toBe(true);
  }
});

test('however long he speaks, his name, the buttons and the bar stay where they are', async ({ browser }) => {
  const page = await begin(browser, 'long');
  // The longest line that a scenario may hold (500 characters).
  await page.locator('.line .spoken').evaluate((line) => {
    line.textContent = 'Every morning it is the same. '.repeat(17).slice(0, 500);
  });
  for (const [width, height] of [
    [1280, 800],
    [1024, 768],
    [390, 844],
    [360, 640],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.locator(`.visit[data-view=${width < 760 ? 'talking' : 'wide'}]`)).toBeVisible();
    const place = async (one: string) => {
      const box = await page.locator(one).first().boundingBox();
      return { top: box?.y ?? Number.NaN, bottom: (box?.y ?? Number.NaN) + (box?.height ?? 0) };
    };
    const bar = await place('.visit-bar');
    expect(bar.bottom).toBeCloseTo(height, 0);
    expect((await place('.line .who')).top).toBeGreaterThan((await place('.visit-top button')).bottom);
    expect((await place('.visit-below')).bottom).toBeLessThanOrEqual(bar.top);
    await page.getByRole('button', { name: 'Break' }).click({ trial: true });
  }
});

test('he thinks for 13 seconds: he looks down, and one can begin a break in the middle of it', async ({ browser }) => {
  const page = await begin(browser, 'slow');
  await field(page).fill('asked permission, think 11');
  await field(page).press('Enter');
  await expect(page.locator('.cue')).toHaveText('Mr. Joshi looks down.', { timeout: 10_000 });
  await page.getByRole('button', { name: 'Break' }).click();
  await expect(page.getByRole('heading', { name: 'Take your time' })).toBeVisible();
  // The answer comes all the same, is saved, and waits.
  await expect.poll(() => saved(page), { timeout: 15_000 }).toEqual(['asked permission, think 11']);
  await page.getByRole('button', { name: 'Go back to him' }).click();
  await expect(page.locator('.line')).toBeVisible();
});

test('INV-08 the network is gone when somebody speaks: the words stay, and are saved exactly once', async ({
  browser,
}) => {
  const page = await begin(browser, 'network');
  await page.context().setOffline(true);
  await field(page).fill('asked permission');
  await field(page).press('Enter');
  await field(page).fill('and what I write meanwhile');
  await expect(page.getByText('Reconnecting')).toBeVisible();
  await expect(page.locator('.visit .mine')).toHaveText('asked permission');
  await page.context().setOffline(false);
  await expect(answer(page)).toBeVisible();
  await expect(field(page)).toHaveValue('and what I write meanwhile');
  expect(await saved(page)).toEqual(['asked permission']);
});

test('INV-08 nothing can be saved for a while: no answer is shown, and then the turn is saved once', async ({
  browser,
}) => {
  const page = await begin(browser, 'saving');
  const down = { code: 'DB_UNAVAILABLE', message: '', retry: 'later', requestId: 'x' };
  await page.route('**/turns', (route) => route.fulfill({ status: 503, json: down }));
  await field(page).fill('asked permission');
  await field(page).press('Enter');
  await expect(page.getByText('We can’t save right now.')).toBeVisible();
  await expect(page.locator('.line')).toHaveCount(0);
  await page.unroute('**/turns');
  await expect(answer(page)).toBeVisible();
  expect(await saved(page)).toEqual(['asked permission']);
});

test('INV-08 the page is loaded again in the middle of a turn: the answer still comes', async ({ browser }) => {
  const page = await begin(browser, 'reload');
  await field(page).fill('asked permission, think 3');
  await field(page).press('Enter');
  await page.waitForTimeout(500);
  await page.reload();
  await expect(answer(page)).toBeVisible();
  expect(await saved(page)).toEqual(['asked permission, think 3']);
});

test('INV-08 stopped for today with words that were never sent: they are said when one comes back', async ({
  browser,
}) => {
  const page = await begin(browser, 'refresh');
  const visit = page.url();
  await page.route('**/turns', (route) => route.abort());
  await field(page).fill('asked permission');
  await field(page).press('Enter');
  await expect(page.getByText('Reconnecting')).toBeVisible();
  await page.getByRole('button', { name: 'Break' }).click();
  await page.getByRole('button', { name: 'Stop for today' }).click();
  // The page stays while something is not saved. Whoever presses again goes.
  await page.waitForTimeout(3500);
  if (page.url() === visit) await page.getByRole('button', { name: 'Stop for today' }).click();
  await page.waitForURL('**/visits');
  await page.unroute('**/turns');
  await page.goto(visit);
  await page.getByRole('button', { name: 'Go back to him' }).click();
  await expect(answer(page)).toBeVisible();
  expect(await saved(page)).toEqual(['asked permission']);
  expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain('asked permission');
});

test('INV-08 the server is asleep: the page says that it reconnects, and says the words once it is awake', async ({
  browser,
}) => {
  const page = await begin(browser, 'asleep');
  // What the hosting service answers in its place.
  await page.route('**/api/v1/**', (route) => route.fulfill({ status: 502, body: '<h1>Bad gateway</h1>' }));
  await field(page).fill('asked permission');
  await field(page).press('Enter');
  await expect(page.getByText('Reconnecting')).toBeVisible();
  await expect(page.locator('.visit .mine')).toHaveText('asked permission');
  await page.unroute('**/api/v1/**');
  await expect(answer(page)).toBeVisible();
  expect(await saved(page)).toEqual(['asked permission']);
});

test('INV-07 another device takes the visit while words are not saved: nothing of it stays here', async ({
  browser,
}) => {
  const page = await begin(browser, 'moved');
  await page.route('**/turns', (route) => route.abort());
  await field(page).fill('asked permission');
  await field(page).press('Enter');
  await expect(page.getByText('Reconnecting')).toBeVisible();
  const other = await signIn(browser, 'moved', phone());
  await other.goto(page.url());
  await other.getByLabel('Why are you moving it?').selectOption('Something else');
  await other.getByLabel('Your PIN').first().fill(PIN);
  await other.getByRole('button', { name: 'Bring it here' }).click();
  await expect(other.getByRole('button', { name: 'Type' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^This visit moved to another device/ })).toBeVisible({
    timeout: 20_000,
  });
  // Without the words of the app itself, which came with the page: the first page speaks of a bath too.
  const kept = await page.evaluate(() => {
    const all = document.documentElement.cloneNode(true) as HTMLElement;
    for (const one of all.querySelectorAll('script')) one.remove();
    return all.outerHTML + JSON.stringify(sessionStorage);
  });
  expect(kept).not.toContain('asked permission');
  expect(kept).not.toContain('want a bath');
});

test('no AI service answers: nothing is saved, the words stay, and a minute later one may try at once', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const page = await begin(browser, 'ai');
  await field(page).fill('nobody there');
  await field(page).press('Enter');
  await expect(page.getByText('Taking a moment. Your message is safe.')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.visit .mine')).toHaveText('nobody there');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible({ timeout: 65_000 });
  expect(await saved(page)).toEqual([]);
});

test('no AI call is left today: the page says so at once, and the words are said on the next day', async ({
  browser,
}) => {
  const page = await begin(browser, 'none');
  const visit = page.url();
  await field(page).fill('asked permission, none left');
  await field(page).press('Enter');
  await expect(page.getByText('Practice is busy today.')).toBeVisible();
  await expect(page.locator('.visit .mine')).toHaveText('asked permission, none left');
  await page.getByRole('button', { name: 'Break' }).click();
  const stop = page.getByRole('button', { name: 'Stop for today' });
  await stop.click();
  await page.waitForTimeout(3500);
  if (page.url() === visit) await stop.click();
  await page.waitForURL('**/visits');
  await page.waitForTimeout(15_000);
  await page.goto(visit);
  await page.getByRole('button', { name: 'Go back to him' }).click();
  await expect(answer(page)).toBeVisible();
  expect(await saved(page)).toEqual(['asked permission, none left']);
});
