import { expect, type Page, test } from '@playwright/test';
import { goInAs } from './landing.ts';

const bar = (page: Page) => page.getByRole('complementary', { name: 'You are looking around' });

test('from the landing page to the review of a trainer in three presses, without an account', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Look around first' }).click();
  await page.getByRole('button', { name: 'Go in: A trainer' }).click();
  await page.getByRole('link', { name: /^Open .* visit$/ }).click();
  await page.waitForURL('**/review/*');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(bar(page)).toContainText('Only in this demo can you review your own visits.');
});

const LANDS = {
  'A trainee': [/\/practise\/[0-9a-f-]{36}$/, 'button', 'Knock and go in'],
  'A trainer': [/\/review$/, 'link', /^Open .* visit$/],
  'A centre manager': [/\/centre\/people$/, 'link', 'Batches'],
  'A content reviewer': [/\/reviews$/, 'link', /^Decide/],
} as const;
for (const [who, [path, role, name]] of Object.entries(LANDS))
  test(`${who} lands where there is something to do, and no page of theirs is broken or closed`, async ({ page }) => {
    const wrong: string[] = [];
    page.on('response', (response) => {
      if (response.status() >= 400 && response.url().includes('/api/'))
        wrong.push(`${response.status()} ${new URL(response.url()).pathname}`);
    });
    await goInAs(page, who);
    await expect(page).toHaveURL(path);
    await expect(page.getByRole(role, { name }).first()).toBeVisible();
    if (who === 'A trainee') await page.goto('/visits');
    const links = page.getByRole('navigation').first().getByRole('link');
    await expect(links.first()).toBeVisible();
    const places = await links.evaluateAll((all) => all.map((link) => link.getAttribute('href') ?? ''));
    expect(places.length).toBeGreaterThan(2);
    expect(places).not.toContain('/centre/settings');
    for (const place of places) {
      await page.goto(place);
      await expect(page.getByRole('heading').first()).toBeVisible();
      await expect(bar(page)).toBeVisible();
      await page.waitForLoadState('networkidle');
    }
    expect(wrong).toEqual([]);
  });

test('a guest is offered nothing that is closed to guests', async ({ page }) => {
  await goInAs(page, 'A centre manager');
  await expect(page.getByText(/^DEMO-\d+$/).first()).toBeVisible();
  for (const name of [/^Invite/, /^More for/]) await expect(page.getByRole('button', { name })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /^Invite/ })).toHaveCount(0);
  await page.goto('/me');
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
  await expect(page.getByRole('link', { name: /PIN|password/ })).toHaveCount(0);
  // Nobody signs in here, so leaving leads to where they came from.
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Mr. Joshi doesn’t want a bath. What do you say?' })).toBeVisible();
});

test('INV-22 what a guest makes is seen by them as somebody else, and by no other guest', async ({ page, browser }) => {
  await goInAs(page, 'A centre manager');
  const make = async (url: string, data: object) => {
    const me = await (await page.request.get('/api/v1/me')).json();
    const headers = { 'X-Anti-Forgery': me.antiForgery, origin: new URL(page.url()).origin };
    return page.request.post(url, { data, headers });
  };
  const { items } = await (await page.request.get('/api/v1/batches')).json();
  const name = `Evening ${Date.now()}`;
  const id = '0193f2a0-9999-7abc-8def-012345678901'.replace(/.{6}$/, () => String(Date.now()).slice(-6));
  const made = await make('/api/v1/batches', {
    ...{ id, name, frameworkId: items[0].framework.id, trainerIds: [], memberIds: [] },
  });
  expect(made.status()).toBeLessThan(300);
  await page.goto('/centre/batches');
  await expect(page.getByText(name).first()).toBeVisible();
  const other = await (await browser.newContext()).newPage();
  await goInAs(other, 'A centre manager');
  await other.goto('/centre/batches');
  await expect(other.getByText(items[0].name).first()).toBeVisible();
  await expect(other.getByText(name)).toHaveCount(0);
  await other.context().close();
});

test('the demo is full: it says until when, and leads to what still works', async ({ page }) => {
  await page.route('**/api/v1/auth/guest', (route) =>
    route.fulfill({ status: 429, json: { code: 'DEMO_LIMIT', message: 'x', retry: 'tomorrow', requestId: 'x' } }),
  );
  await page.goto('/look-around');
  await page.getByRole('button', { name: 'Go in: A trainer' }).click();
  await expect(page.getByRole('heading', { name: 'The demo is full until tomorrow' })).toBeVisible();
  await page.getByRole('link', { name: 'Talk to Mr. Joshi' }).click();
  await expect(page.getByRole('heading', { name: 'Mr. Joshi doesn’t want a bath. What do you say?' })).toBeVisible();
});

test('INV-22 no AI is left: a guest inside a visit is led to the same scene without one', async ({ page }) => {
  await goInAs(page, 'A trainee');
  await page.getByRole('button', { name: 'Knock and go in' }).click();
  await page.waitForURL('**/visit/*');
  await page.getByRole('button', { name: 'Type' }).or(page.getByRole('textbox')).first().click();
  await page.getByRole('textbox').fill('How are you?');
  await page.getByRole('button', { name: 'Say it to him' }).click();
  await page.getByRole('link', { name: 'Try the version without AI' }).click({ timeout: 15_000 });
  await expect(page.getByRole('heading', { name: 'Mr. Joshi doesn’t want a bath. What do you say?' })).toBeVisible();
});

test('INV-22 with the API off the page of the four is there, says why nobody goes in, and leads to Mr. Joshi', async ({
  page,
}) => {
  await page.goto('http://localhost:3102/look-around');
  await page.getByRole('button', { name: 'Go in: A trainer' }).click();
  await expect(page.getByText('We can’t reach CareSim.')).toBeVisible();
  await page.getByRole('link', { name: 'Talk to Mr. Joshi' }).click();
  await expect(page.getByRole('heading', { name: 'Mr. Joshi doesn’t want a bath. What do you say?' })).toBeVisible();
});
