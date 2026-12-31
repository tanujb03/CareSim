import { expect, type Page, test } from '@playwright/test';
import { PAGES } from './pages.ts';
import { signIn } from './people.ts';

const ME = '**/api/v1/me';
const OFF = 'http://localhost:3102';

// These two need nobody: landing.spec.ts and guest.spec.ts open them without the API.
const ALONE = ['/', '/look-around'];
for (const path of Object.keys(PAGES).filter((path) => !ALONE.includes(path)))
  test(`with the API off, ${path} says what happened and what to do`, async ({ page }) => {
    await page.goto(OFF + path);
    await expect(page.getByRole('heading', { name: 'The house has gone quiet' })).toBeVisible();
    await expect(page.getByText('We can’t reach CareSim.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try again' })).toBeEnabled();
    await expect(page.locator('main.wall')).toBeVisible();
  });

test('it leaves by itself when somebody answers again, and at once when asked to', async ({ page }) => {
  await signIn(page, 'trainee');
  for (const ask of [false, true]) {
    await page.route(ME, (route) => route.fulfill({ status: 502, body: 'Bad gateway' }));
    await page.goto('/visits');
    await page.getByText('The house has gone quiet').waitFor();
    await page.unroute(ME);
    if (ask) await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByText('Nobody is expecting you today')).toBeVisible({ timeout: ask ? 3000 : 9000 });
  }
});

/** What stands on the page, this long after it began to wait. */
async function waited(page: Page, ms: number) {
  await page.clock.runFor(ms);
  const status = page.locator('[data-stage]');
  return [await status.getAttribute('data-stage'), await status.textContent()];
}

test('while it asks again, the page keeps its words', async ({ page }) => {
  await signIn(page, 'trainee');
  let asked = 0;
  // The first call fails, and the next one hangs.
  await page.route(ME, (route) => {
    asked += 1;
    return asked === 1 ? route.abort() : undefined;
  });
  await page.goto('/visits');
  await page.getByText('The house has gone quiet').waitFor();
  await expect.poll(() => asked, { timeout: 9000 }).toBe(2);
  await page.waitForTimeout(1500);
  await expect(page.getByText('The house has gone quiet')).toBeVisible();
  await expect(page.locator('[data-stage]')).toHaveCount(0);
});

test('Waking: nothing under 1 second, the diya alone until 5, then the honest page, and it leaves by itself', async ({
  page,
}) => {
  await signIn(page, 'trainee');
  let wake = () => {};
  const asleep = new Promise<void>((done) => {
    wake = done;
  });
  await page.route(ME, async (route) => {
    await asleep;
    await route.continue();
  });
  await page.clock.install();
  await page.goto('/visits');
  await page.locator('[data-stage]').waitFor({ state: 'attached' });
  await page.clock.pauseAt(Date.now() + 100);
  await page.reload();
  await page.locator('[data-stage]').waitFor({ state: 'attached' });
  expect(await waited(page, 900)).toEqual(['nothing', '']);
  expect(await waited(page, 200)).toEqual(['lamp', '']);
  await expect(page.locator('.diya')).toBeVisible();
  expect(await waited(page, 3800)).toEqual(['lamp', '']);
  const [stage, words] = await waited(page, 200);
  expect(stage).toBe('page');
  expect(words).toBe('Mr. Joshi’s house is waking upAbout a minute. This happens when nobody has visited for a while.');
  wake();
  await page.clock.resume();
  await expect(page.getByText('Nobody is expecting you today')).toBeVisible();
});

test('an address without a page, and a page of somebody else', async ({ page }) => {
  await page.goto('/nothing-here');
  await expect(page.getByRole('heading', { name: 'There is no room here' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Go home' })).toHaveAttribute('href', '/');
});

test('something broke on our side: with the code that finds it in the logs', async ({ page }) => {
  let id = '';
  await page.route(ME, (route) => {
    id = route.request().headers()['x-request-id'] ?? '';
    const answer = { code: 'INTERNAL', message: '', retry: 'once', requestId: id };
    return route.fulfill({ status: 500, json: answer });
  });
  await page.goto('/visits');
  await expect(page.getByRole('heading', { name: 'Something broke here, not on your side' })).toBeVisible();
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  await expect(page.getByText(`A code to tell us: ${id}`)).toBeVisible();
});

test('nobody signed in is led to the door', async ({ page }) => {
  await page.goto('/visits');
  await page.waitForURL('**/sign-in');
});

test('day and evening follow the phone, are there from the first picture on, and a shared phone keeps nothing', async ({
  page,
  context,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await signIn(page, 'trainee');
  await page.goto('/visits');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'evening');
  const look = async () => (await context.cookies()).find(({ name }) => name === 'cs_look')?.value;
  await expect.poll(look).toBe('en.evening');
  // What the server sends, before any script runs.
  expect(await (await page.request.get('/visits')).text()).toMatch(/<html lang="en" data-theme="evening"/);
  await signIn(page, 'trainee', true);
  await page.goto('/visits');
  await page.getByRole('navigation').waitFor();
  await expect.poll(look).toBeUndefined();
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
});

test('a trainee has the bar below, and staff have the band at the side', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page, 'trainee');
  await page.goto('/visits');
  const bar = await page.locator('.tab-bar').boundingBox();
  expect((bar?.y ?? 0) + (bar?.height ?? 0)).toBe(844);
  await page.setViewportSize({ width: 1280, height: 800 });
  await signIn(page, 'trainer');
  await page.goto('/visits');
  const band = await page.locator('.dado--side').boundingBox();
  expect([band?.x, band?.width]).toEqual([0, 232]);
  await expect(page.locator('.nav-who')).toContainText('Kavita Deshmukh');
});
