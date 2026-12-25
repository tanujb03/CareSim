import { expect, type Page, test } from '@playwright/test';
import { PASSWORD, PIN, signIn, someTrainee } from './people.ts';

const WEB = { baseURL: 'http://localhost:3100' };
const settingsOf = async (page: Page) => (await (await page.request.get('/api/v1/me')).json()).settings;

/** Through the page, so that this browser is a device of that person. */
async function comeIn(page: Page, login: string, { pin = PIN, shared = false } = {}) {
  await page.goto('/sign-in');
  await page.getByLabel('Your ID').fill(login);
  await page.getByLabel('PIN, 6 digits').fill(pin);
  if (shared) await page.getByLabel('Other people use this phone too').check();
  await page.getByRole('button', { name: 'Open the door' }).click();
  await page.waitForURL('**/visits');
}

// Whoever changes settings is a person of their own: another test with the same one would find them changed.
test('Me shows the real settings, and each change counts at once and stays', async ({ page }) => {
  await comeIn(page, 'SHAKTI-0420');
  await page.goto('/me');
  // Sending by itself is on at first (design 15.1), whatever the picture draws.
  await expect(page.getByRole('switch', { name: 'Send my words without asking' })).toBeChecked();
  await expect(page.getByRole('switch', { name: 'Sounds of the house' })).toBeChecked();
  await expect(page.getByRole('switch', { name: 'Less movement' })).not.toBeChecked();
  await page.getByText('Less movement').click();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
  await page.getByText('Sounds of the house').click();
  await page.getByRole('button', { name: 'Day or evening: Like my phone' }).click();
  await page.getByText('Evening', { exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'evening');
  await page.getByRole('button', { name: 'Room quality: Automatic' }).click();
  await page.getByText('Still pictures').click();
  await expect
    .poll(() => settingsOf(page))
    .toMatchObject({ motion: 'reduced', sound: false, theme: 'evening', sceneLevel: 'low', autoSend: true });
  await page.reload();
  await expect(page.getByRole('button', { name: 'Room quality: Still pictures' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'reduced');
});

test('a change that did not arrive goes back, and the page says so', async ({ page }) => {
  await signIn(page, 'trainee');
  await page.goto('/me');
  await page.route('**/api/v1/me', (route) =>
    route.request().method() === 'PATCH' ? route.abort() : route.continue(),
  );
  await page.getByText('Sounds of the house').click();
  await expect(page.getByText('We can’t reach CareSim.')).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Sounds of the house' })).toBeChecked();
});

test('another device that is signed out loses access on its next call', async ({ browser }) => {
  const [here, there] = [await browser.newContext(WEB), await browser.newContext(WEB)];
  const [mine, other] = [await here.newPage(), await there.newPage()];
  const login = 'SHAKTI-0410';
  await comeIn(other, login);
  await comeIn(mine, login);
  await mine.goto('/me/security');
  await expect(mine.getByRole('listitem')).toHaveCount(2);
  await expect(mine.getByRole('listitem').first()).toContainText('This laptop');
  expect((await other.request.get('/api/v1/me')).status()).toBe(200);
  await mine.getByRole('button', { name: /^Sign out/ }).click();
  await expect(mine.getByRole('listitem')).toHaveCount(1);
  expect((await other.request.get('/api/v1/me')).status()).toBe(401);
  // Whatever that page does next leads to the door, and shows nothing of the person.
  await other.getByRole('link', { name: 'Me', exact: true }).click();
  await other.waitForURL('**/sign-in');
  await other.goBack();
  await other.waitForURL('**/sign-in');
  expect((await mine.request.get('/api/v1/me')).status()).toBe(200);
  await here.close();
  await there.close();
});

test('changing the PIN: the old one must be right, the new one not easy; then other devices are out', async ({
  browser,
}) => {
  const [here, there] = [await browser.newContext(WEB), await browser.newContext(WEB)];
  const [page, other] = [await here.newPage(), await there.newPage()];
  const login = 'SHAKTI-0411';
  await comeIn(other, login);
  await comeIn(page, login);
  await page.goto('/me/security');
  const [now, next] = [page.getByLabel('Your PIN now, 6 digits'), page.getByLabel('New PIN, 6 digits')];
  const change = page.getByRole('button', { name: 'Change PIN' });
  await now.fill('999888');
  await next.fill('730164');
  await change.click();
  await expect(page.locator('.field .wrong')).toHaveText('This is not your PIN. Check it and try again.');
  await now.fill(PIN);
  await next.fill('111111');
  await change.click();
  await expect(page.locator('.field .wrong')).toHaveText('Too easy to guess. Try another.');
  await next.fill('730164');
  await change.click();
  await expect(page.getByText('Your PIN is changed. All other devices are signed out.')).toBeVisible();
  await expect(page.getByRole('listitem')).toHaveCount(1);
  expect((await other.request.get('/api/v1/me')).status()).toBe(401);
  // Back to the one the other tests know.
  await now.fill('730164');
  await next.fill(PIN);
  await change.click();
  await expect(now).toHaveValue('');
  await here.close();
  await there.close();
});

test('a trainee whose login is an email has a password, and can change it', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByLabel('Your ID').fill('asha@example.org');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Open the door' }).click();
  await page.waitForURL('**/visits');
  await page.goto('/me');
  await page.getByRole('link', { name: 'Change password' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Password and devices');
  const [now, next] = [page.getByLabel('Your password now'), page.getByLabel('New password')];
  const change = page.getByRole('button', { name: 'Change password' });
  await now.fill('not-the-password');
  await next.fill('another-long-one');
  await change.click();
  await expect(page.locator('.field .wrong')).toHaveText('This is not your password. Check it and try again.');
  await now.fill(PASSWORD);
  await change.click();
  await expect(page.getByText('Your password is changed. All other devices are signed out.')).toBeVisible();
});

test('staff read about their password, not about a PIN', async ({ page }) => {
  await signIn(page, 'manager');
  await page.goto('/me/security');
  await page.getByLabel('Your password now').fill('not-the-password');
  await page.getByLabel('New password').fill('another-long-one');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.locator('.field .wrong')).toHaveText('This is not your password. Check it and try again.');
});

test("on a shared phone, “Someone else's turn” leaves nothing behind", async ({ page, context }) => {
  await comeIn(page, someTrainee(), { shared: true });
  await page.getByRole('link', { name: 'Me', exact: true }).click();
  // Only then is it Me, and its heading a name. Until then the visits are still there.
  await page.getByRole('switch', { name: 'Sounds of the house' }).waitFor();
  const name = (await page.getByRole('heading', { level: 1 }).textContent()) ?? '';
  expect(name.length).toBeGreaterThan(3);
  await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Someone else’s turn' }).click();
  await page.waitForURL('**/sign-in');
  await expect(page.getByLabel('Your ID')).toHaveValue('');
  expect((await context.cookies()).map((cookie) => cookie.name)).toEqual(['cs_device']);
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
  await page.goBack();
  await page.waitForURL('**/sign-in');
  await expect(page.locator('body')).not.toContainText(name);
});

test('somebody in two centres always sees which one is active, and can switch', async ({ page }) => {
  await signIn(page, 'both');
  await page.goto('/me');
  const who = page.locator('.nav-who');
  for (const centre of ['Nirmal Care Institute', 'Shakti Training Centre']) {
    await page.getByRole('radio', { name: centre }).click();
    await expect(who).toHaveText(`Meera KulkarniTrainer${centre}`);
    const { active } = await (await page.request.get('/api/v1/me')).json();
    expect(active.centre).toBe(centre);
  }
});

test('messages: how many are waiting, one opened, then all read', async ({ page }) => {
  await comeIn(page, 'SHAKTI-0417');
  await page.getByRole('link', { name: '2 new messages' }).click();
  await expect(page.locator('[aria-current=page]')).toHaveText(['Visits']);
  await expect(page.getByRole('listitem').first()).toHaveText('Kavita reviewed your visitMr. Joshi, 2 hours ago');
  await page.getByRole('link', { name: /Kavita reviewed/ }).click();
  await page.waitForURL('**/visits');
  await page.getByRole('link', { name: '1 new message' }).click();
  await page.getByRole('button', { name: 'Mark all read' }).click();
  await expect(page.getByRole('button', { name: 'Mark all read' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Back' }).click();
  await expect(page.getByRole('link', { name: 'Messages' })).toBeVisible();
});

test('staff have their messages in the band at the side', async ({ page }) => {
  await signIn(page, 'manager');
  await page.goto('/');
  await page.waitForURL('**/centre/people');
  await page.getByRole('link', { name: 'Messages' }).click();
  await expect(page.getByText('Nothing new')).toBeVisible();
});

/** Signs somebody else in with the cookies of this browser, as another tab would. */
const elsewhere = (page: Page, login: string) =>
  page.request.post('/api/v1/auth/sign-in', { data: { login, secret: PIN }, headers: { origin: WEB.baseURL } });

test('somebody else signs in from another tab: nothing is done in their name, and nothing of the first stays', async ({
  page,
}) => {
  /** The value that proves a call comes from the page of whoever is signed in now. */
  const proof = async () => (await (await page.request.get('/api/v1/me')).json()).antiForgery;
  await comeIn(page, 'SHAKTI-0413');
  await page.getByRole('link', { name: 'Me', exact: true }).click();
  // Only then is it Me, and its heading a name. Until then the visits are still there.
  await expect(page.getByRole('switch', { name: 'Sounds of the house' })).toBeChecked();
  const first = await page.getByRole('heading', { level: 1 }).textContent();
  const ofFirst = await proof();
  expect((await elsewhere(page, 'SHAKTI-0414')).status()).toBe(200);
  const ofSecond = await proof();
  expect(ofSecond).not.toBe(ofFirst);

  const sent: { proof: string | undefined; changes: unknown }[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PATCH')
      sent.push({ proof: request.headers()['x-anti-forgery'], changes: request.postDataJSON() });
  });
  await page.getByText('Sounds of the house').click();
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText(first ?? '');
  // A change of the second person's own. One repeated in their name would have left before it.
  const saved = page.waitForResponse((res) => res.request().method() === 'PATCH' && res.ok());
  await page.getByText('Less movement').click();
  await saved;
  await expect.poll(() => settingsOf(page)).toMatchObject({ motion: 'reduced', sound: true });
  expect(sent).toEqual([
    { proof: ofFirst, changes: { sound: false } },
    { proof: ofSecond, changes: { motion: 'reduced' } },
  ]);
  await expect(page.getByRole('switch', { name: 'Sounds of the house' })).toBeChecked();
});

test('two settings pressed quickly, while somebody else signs in: the second is not saved for them either', async ({
  page,
}) => {
  await comeIn(page, 'SHAKTI-0418');
  await page.getByRole('link', { name: 'Me', exact: true }).click();
  await expect(page.getByRole('switch', { name: 'Sounds of the house' })).toBeChecked();
  const first = await page.getByRole('heading', { level: 1 }).textContent();
  expect((await elsewhere(page, 'SHAKTI-0419')).status()).toBe(200);
  const sent: unknown[] = [];
  page.on('request', (request) => request.method() === 'PATCH' && sent.push(request.postDataJSON()));
  // The first change is held until the second one waits behind it.
  let letGo = () => {};
  const held = new Promise<void>((done) => {
    letGo = done;
  });
  await page.route('**/api/v1/me', async (route) => {
    if (route.request().method() === 'PATCH') await held;
    await route.continue();
  });
  await page.getByText('Sounds of the house').click();
  await page.getByText('Less movement').click();
  letGo();
  await expect(page.getByRole('heading', { level: 1 })).not.toHaveText(first ?? '');
  // A change of the second person's own leaves after everything that was still waiting.
  const saved = page.waitForResponse((res) => res.request().method() === 'PATCH' && res.ok());
  await page.getByText('Send my words without asking').click();
  await saved;
  await expect.poll(() => settingsOf(page)).toMatchObject({ autoSend: false, motion: 'full', sound: true });
  expect(sent).toEqual([{ sound: false }, { autoSend: false }]);
});

test('messages of one person are never shown to the next one in the same tab', async ({ page }) => {
  await comeIn(page, 'SHAKTI-0415');
  const items = [
    { id: '1', kind: 'visit_ready', text: 'Only for me', link: '/visits', at: '2026-12-24T10:00:00Z', read: true },
  ];
  await page.route('**/api/v1/notifications?*', (route) => route.fulfill({ json: { items } }));
  await page.getByRole('link', { name: 'Messages' }).click();
  await expect(page.getByText('Only for me')).toBeVisible();
  await page.unroute('**/api/v1/notifications?*');
  await page.route('**/api/v1/notifications?*', (route) => route.abort());
  await page.getByRole('link', { name: 'Me', exact: true }).click();
  expect((await elsewhere(page, 'SHAKTI-0416')).status()).toBe(200);
  await page.getByText('Sounds of the house').click();
  await page.getByRole('link', { name: 'Visits' }).click();
  await page.getByRole('link', { name: 'Messages' }).click();
  await expect(page.getByText('The house has gone quiet')).toBeVisible();
  await expect(page.getByText('Only for me')).toHaveCount(0);
});

test('two settings pressed quickly are both saved', async ({ page }) => {
  await comeIn(page, 'SHAKTI-0421');
  await page.goto('/me');
  await page.route('**/api/v1/me', async (route) => {
    if (route.request().method() === 'PATCH') await new Promise((done) => setTimeout(done, 400));
    await route.continue();
  });
  await page.getByText('Sounds of the house').click();
  await page.getByText('Less movement').click();
  await expect.poll(() => settingsOf(page)).toMatchObject({ sound: false, motion: 'reduced' });
});

test('a shared phone also forgets the light and the movement', async ({ page }) => {
  await comeIn(page, 'SHAKTI-0423', { shared: true });
  await page.goto('/me');
  await page.getByRole('button', { name: /^Day or evening/ }).click();
  await page.getByText('Evening', { exact: true }).click();
  await page.getByText('Less movement').click();
  await expect.poll(() => settingsOf(page)).toMatchObject({ theme: 'evening', motion: 'reduced' });
  await page.getByRole('button', { name: /Someone else’s turn/ }).click();
  await expect(page.getByRole('heading', { name: 'Come in', exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'day');
  await expect(page.locator('html')).toHaveAttribute('data-motion', 'full');
});
