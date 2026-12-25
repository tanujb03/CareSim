import { expect, type Page, test } from '@playwright/test';
import { PASSWORD, PIN, someTrainee } from './people.ts';

const secret = (page: Page) => page.getByLabel('PIN, 6 digits');
const open = (page: Page) => page.getByRole('button', { name: 'Open the door' });
const said = (page: Page) => page.locator('.field .wrong');

async function tryPin(page: Page, login: string, pin: string) {
  await page.getByLabel('Your ID').fill(login);
  await secret(page).fill(pin);
  await open(page).click();
}

/** Tab, until the control with this name has the focus. */
async function tabTo(page: Page, name: string) {
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate(() => document.activeElement?.getAttribute('data-control'));
    if (at === name) return;
  }
  throw new Error(`The Tab key never reaches ${name}`);
}

test('INV-19 from the printed code to the visits by keyboard only, with no 3D, camera or voice', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { value: () => null });
    for (const name of ['mediaDevices', 'gpu']) Object.defineProperty(navigator, name, { value: undefined });
    for (const name of ['speechSynthesis', 'SpeechRecognition', 'webkitSpeechRecognition', 'AudioContext'])
      Object.defineProperty(window, name, { value: undefined });
  });
  const start = Date.now();
  await page.goto('/sign-in');
  await open(page).waitFor();
  await tabTo(page, 'signIn.firstTime');
  await page.keyboard.press('Enter');
  await page.waitForURL('**/activate');
  await page.getByLabel('Your ID').waitFor();
  await tabTo(page, 'activate.id');
  // As somebody types it from a card: small letters, and a space in the code.
  await page.keyboard.type('shakti-9002', { delay: 60 });
  await tabTo(page, 'activate.code');
  await page.keyboard.type('abc 234', { delay: 60 });
  await tabTo(page, 'activate.secret');
  await page.keyboard.type('730164', { delay: 60 });
  await tabTo(page, 'activate.adult');
  await page.keyboard.press('Space');
  await tabTo(page, 'activate.save');
  await page.keyboard.press('Enter');
  // Only English is ready, so there is no language to choose.
  await page.waitForURL('**/welcome/privacy');
  await page.getByRole('link', { name: 'I understand' }).waitFor();
  await expect(page.locator('body')).not.toContainText('[EN]');
  await tabTo(page, 'privacy.understood');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Nobody is expecting you today' })).toBeVisible();
  await expect(page.locator('body')).not.toContainText('[EN]');
  const seconds = (Date.now() - start) / 1000;
  console.log(`From the door to the visits: ${seconds.toFixed(1)} s`);
  expect(seconds).toBeLessThan(60);
});

test('the PIN is one field: a paste fills it, and a screen reader hears one name', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByLabel('Your ID').fill(someTrainee());
  await expect(secret(page)).toHaveCount(1);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate((pin) => navigator.clipboard.writeText(`${pin.slice(0, 3)} ${pin.slice(3)}`), PIN);
  await secret(page).focus();
  await page.keyboard.press('Control+V');
  await expect(secret(page)).toHaveValue(PIN);
  await page.keyboard.press('Enter');
  await page.waitForURL('**/visits');
});

test('the door opens when it was right, and stands still for somebody who wants less movement', async ({ page }) => {
  await page.goto('/sign-in');
  await tryPin(page, someTrainee(), PIN);
  await expect(page.locator('.entry-door.is-opening')).toBeVisible();
  await page.waitForURL('**/visits');
  await page.context().clearCookies();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/sign-in');
  await tryPin(page, someTrainee(), PIN);
  await page.waitForURL('**/visits');
});

test('wrong: how many tries are left, never which of the two; then locked, with the minutes', async ({ page }) => {
  await page.goto('/sign-in');
  for (const login of ['SHAKTI-0001', someTrainee()]) {
    await tryPin(page, login, '111222');
    await expect(said(page)).toHaveText('That ID and PIN don’t match. 4 tries left.');
    await expect(secret(page)).toHaveValue('');
    await expect(secret(page)).toBeFocused();
  }
  await expect(page.getByRole('heading', { name: 'Forgot your PIN?' })).toBeVisible();
  const login = someTrainee();
  for (const left of ['4 tries', '3 tries', '2 tries', '1 try', '0 tries']) {
    await tryPin(page, login, '111222');
    await expect(said(page)).toHaveText(`That ID and PIN don’t match. ${left} left.`);
  }
  await tryPin(page, login, PIN);
  await expect(said(page)).toHaveText('Too many tries. Try again in 15 minutes, or ask your trainer.');
});

test('an ID closed to new phones says so, and the page does not try again by itself', async ({ page }) => {
  let calls = 0;
  await page.route('**/auth/sign-in', (route) => {
    calls += 1;
    const json = { code: 'SIGN_IN_LOCKED', message: '', retry: 'later', requestId: 'x' };
    return route.fulfill({ status: 429, json });
  });
  await page.goto('/sign-in');
  await tryPin(page, 'SHAKTI-0417', PIN);
  await expect(said(page)).toHaveText('This ID is closed on new phones. Ask your centre for a new sign-in code.');
  await page.waitForTimeout(6000);
  expect(calls).toBe(1);
});

test('staff type an email and get a password; nothing they typed stays when it was wrong', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByLabel('Your ID').fill('neha@example.org');
  await page.getByLabel('Password').fill('not-the-password');
  await open(page).click();
  await expect(said(page)).toHaveText('That email and password don’t match. 4 tries left.');
  await page.getByLabel('Password').fill(PASSWORD);
  await open(page).click();
  await expect(page.locator('.nav-who')).toContainText('Neha Joglekar');
});

test('staff who forgot their password, or tried too often, are sent to their centre manager', async ({ page }) => {
  await page.goto('/sign-in');
  // Nobody's, so that no other test is locked out.
  const email = 'nobody@example.org';
  await page.getByLabel('Your ID').fill(email);
  await page.getByRole('button', { name: 'I forgot my password' }).click();
  await expect(page.locator('.card')).toHaveText('Forgot your password?Ask your centre manager for a new code.');
  await expect(page.locator('.card')).toBeFocused();
  for (const left of ['4 tries', '3 tries', '2 tries', '1 try', '0 tries']) {
    await page.getByLabel('Password').fill('not-the-password');
    await open(page).click();
    await expect(said(page)).toHaveText(`That email and password don’t match. ${left} left.`);
  }
  await page.getByLabel('Password').fill('not-the-password');
  await open(page).click();
  await expect(said(page)).toHaveText('Too many tries. Try again in 15 minutes, or ask your centre manager.');
  await expect(page.locator('.card')).not.toContainText('trainer');
});

test('activating with a wrong code: a trainee asks the trainer, staff ask their centre', async ({ page }) => {
  await page.goto('/activate');
  await page.getByLabel('Your ID').fill(someTrainee());
  await page.getByLabel('Code from your trainer').fill('AAA222');
  await page.getByLabel('New PIN, 6 digits').fill('730164');
  await page.getByLabel('I am 18 or older').check();
  await page.getByRole('button', { name: 'Save my PIN' }).click();
  await expect(said(page)).toHaveText('That code no longer works. Ask your trainer for a new one.');
  await page.getByLabel('Your ID').fill('nobody@example.org');
  await expect(page.getByLabel('Code from your centre')).toHaveValue('AAA222');
  await page.getByLabel('New password').fill('another-long-one');
  await page.getByRole('button', { name: 'Save my password' }).click();
  await expect(said(page)).toHaveText('That code no longer works. Ask your centre for a new one.');
});

test('a forgotten PIN: what to do takes the place of the link', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByRole('button', { name: 'I forgot my PIN' }).click();
  await expect(page.getByRole('heading', { name: 'Forgot your PIN?' })).toBeVisible();
  await expect(page.getByText('Ask your trainer for a new code.')).toBeVisible();
  await expect(page.locator('.card')).toBeFocused();
});

test('activating: an easy PIN, and someone who does not say they are 18', async ({ page }) => {
  await page.goto('/activate');
  await page.getByLabel('Your ID').fill('SHAKTI-9003');
  await page.getByLabel('Code from your trainer').fill('ABC234');
  await page.getByLabel('New PIN, 6 digits').fill('123456');
  const save = page.getByRole('button', { name: 'Save my PIN' });
  await save.click();
  await expect(page.locator('.dado [role=alert]')).toContainText('Something is missing or not filled in right.');
  const adult = page.getByLabel('I am 18 or older');
  await expect(adult).toBeFocused();
  await expect(adult).toHaveAttribute('aria-invalid', 'true');
  await adult.check();
  await save.click();
  await expect(said(page)).toHaveText('Too easy to guess. Try another.');
});

test('a phone that others use: said to the server, and the browser is not asked to remember the PIN', async ({
  page,
  context,
}) => {
  await page.goto('/sign-in');
  await expect(page.getByLabel('Other people use this phone too')).not.toBeChecked();
  await page.getByLabel('Other people use this phone too').check();
  await expect(secret(page)).toHaveAttribute('autocomplete', 'off');
  await expect(page.getByLabel('Your ID')).toHaveAttribute('autocomplete', 'off');
  await tryPin(page, someTrainee(), PIN);
  await page.waitForURL('**/visits');
  const me = await (await page.request.get('/api/v1/me')).json();
  expect(me.sharedPhone).toBe(true);
  expect((await context.cookies()).map(({ name }) => name).sort()).toEqual(['cs_device', 'cs_session']);
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
});

test('only languages that are ready are offered; whoever chose another one reads English, without a mark', async ({
  page,
  context,
}) => {
  // As a phone remembers it from the time when Marathi could be chosen.
  await context.addCookies([{ name: 'cs_look', value: 'mr.day', url: 'http://localhost:3100' }]);
  await page.goto('/sign-in');
  await tryPin(page, 'SHAKTI-0412', PIN);
  await page.waitForURL('**/visits');
  expect((await (await page.request.get('/api/v1/me')).json()).settings.language).toBe('mr');
  for (const path of ['/visits', '/me', '/welcome', '/welcome/privacy']) {
    await page.goto(path);
    await page.getByRole('heading', { level: 1 }).waitFor();
    await expect(page.locator('html'), path).toHaveAttribute('lang', 'en');
    await expect(page.locator('body'), path).not.toContainText('[EN]');
    if (path === '/me') await expect(page.getByRole('button', { name: /^Language/ })).toHaveCount(0);
    if (path === '/welcome') await expect(page.getByRole('radio')).toHaveCount(1);
    if (path === '/welcome') await expect(page.getByRole('radio', { name: 'English' })).toBeChecked();
  }
});

test('an ID that is no ID: the page points at the ID, not at the PIN', async ({ page }) => {
  await page.goto('/sign-in');
  await tryPin(page, 'SHAKTI0417', PIN);
  await expect(page.getByLabel('Your ID')).toBeFocused();
  await expect(page.getByLabel('Your ID')).toHaveAttribute('aria-invalid', 'true');
  await expect(secret(page)).not.toHaveAttribute('aria-invalid');
});

test('an iPhone with iOS 16 has no AbortSignal.any, and still comes in', async ({ page }) => {
  await page.addInitScript(() => Reflect.deleteProperty(AbortSignal, 'any'));
  await page.goto('/sign-in');
  await tryPin(page, someTrainee(), PIN);
  await page.waitForURL('**/visits');
});

test('pressing the big button first: the ID is marked, nothing is sent, and "First time here" stays', async ({
  page,
}) => {
  let calls = 0;
  page.on('request', (request) => {
    if (request.url().includes('/auth/')) calls += 1;
  });
  await page.goto('/sign-in');
  await open(page).click();
  await expect(said(page)).toHaveText('Something is missing or not filled in right. Look at the marked places.');
  await expect(page.getByLabel('Your ID')).toBeFocused();
  await expect(page.getByRole('link', { name: 'First time here' })).toBeVisible();
  await page.getByRole('link', { name: 'First time here' }).click();
  await page.getByRole('button', { name: 'Save my PIN' }).click();
  await expect(said(page)).toHaveCount(1);
  await expect(page.getByLabel('Your ID')).toBeFocused();
  await expect(page.getByText('That code no longer works')).toHaveCount(0);
  expect(calls).toBe(0);
});

test('no connection while signing in: not said under the PIN, which stays as typed', async ({ page }) => {
  await page.goto('/sign-in');
  await page.route('**/auth/sign-in', (route) => route.abort());
  await tryPin(page, 'SHAKTI-0417', PIN);
  await expect(page.getByText('We can’t reach CareSim.')).toBeVisible();
  await expect(said(page)).toHaveCount(0);
  await expect(secret(page)).toHaveValue(PIN);
});
