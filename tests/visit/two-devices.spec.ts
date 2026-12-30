import { type Browser, type BrowserContext, devices, expect, type Page, test } from '@playwright/test';
import { PIN } from '../e2e/people.ts';

// One visit, two phones, two real browsers (SDD 9.3). Repeat it with --repeat-each 20: it must never fail once.

const SAID = ['asked permission before I came in', 'gave time to think it over'] as const;
const ELSEWHERE = 'This visit is open somewhere else';
const MOVED = /^This visit moved to another device at \d{1,2}:\d{2}$/;

/** Every test has a trainee of its own, and every repeat a scenario of its own. */
const NAMES = ['copy', 'two tabs', 'middle', 'back', 'network', 'drop', 'fast'] as const;
type Name = (typeof NAMES)[number];
const loginOf = (name: Name) => `SHAKTI-0${370 + NAMES.indexOf(name)}`;
const scenarioOf = (round: number) => `0193f2a0-6688-7abc-8def-0123456789${String(round % 40).padStart(2, '0')}`;

const phones: BrowserContext[] = [];
test.afterEach(async () => {
  for (const phone of phones.splice(0)) await phone.close();
});

/** Another phone of the same person, already signed in. */
async function phone(browser: Browser, name: Name): Promise<Page> {
  const { baseURL: origin = '' } = test.info().project.use;
  const { defaultBrowserType: _, ...device } = devices['Pixel 7'];
  const context = await browser.newContext({ ...device, baseURL: origin });
  phones.push(context);
  const page = await context.newPage();
  const data = { login: loginOf(name), secret: PIN, sharedPhone: false };
  const res = await page.request.post('/api/v1/auth/sign-in', { data, headers: { origin } });
  expect(res.status(), await res.text()).toBe(200);
  return page;
}

/** Begins a visit and says the first thing in it. */
async function begin(page: Page): Promise<string> {
  await page.goto('/dev/visit');
  await page.getByLabel('ID of a published scenario').fill(scenarioOf(test.info().repeatEachIndex));
  await page.getByRole('button', { name: 'Begin' }).click();
  await page.waitForURL('**/dev/visit?id=*');
  await expect(page.getByText('Turn 0, active.')).toBeVisible();
  await say(page, SAID[0]);
  await expect(page.getByText('Turn 1, active.')).toBeVisible();
  return page.url();
}
async function say(page: Page, text: string) {
  await page.getByLabel('What you say').fill(text);
  await page.getByRole('button', { name: 'Say it' }).click();
}
async function bring(page: Page, button = 'Bring it here') {
  if (button === 'Bring it here') await page.getByLabel('Why are you moving it?').selectOption('Something else');
  await page.getByLabel('Your PIN').first().fill(PIN);
  await page.getByRole('button', { name: button }).click();
}

/** Nothing of the conversation, neither on the page nor in what the tab keeps. */
async function expectNothingOf(page: Page) {
  const kept = await page.evaluate(() =>
    [document.documentElement.outerHTML, JSON.stringify(sessionStorage), JSON.stringify(localStorage)].join('\n'),
  );
  for (const words of SAID) expect(kept).not.toContain(words);
  expect(kept).not.toMatch(/caresim\.visit\./);
}
const holds = (page: Page) => page.getByLabel('What you say').isVisible();

test('INV-07 a copied tab says that the visit is open in the other one, and goes on once that closes', async ({
  browser,
}) => {
  const page = await phone(browser, 'copy');
  await begin(page);
  // As with "Duplicate tab", the new one gets a copy of the session storage, and so the key.
  const [copy] = await Promise.all([
    page.waitForEvent('popup'),
    page.evaluate(() => void window.open(window.location.href)),
  ]);
  expect(await copy.evaluate(() => Object.keys(sessionStorage).length)).toBeGreaterThan(0);
  await expect(copy.getByRole('heading', { name: 'This visit is open in another tab' })).toBeVisible();
  expect(await copy.locator('main').textContent()).not.toContain(SAID[0]);
  await say(page, SAID[1]);
  await expect(page.getByText('Turn 2, active.')).toBeVisible();
  await page.close();
  await expect(copy.getByText('Turn 2, active.')).toBeVisible();
});

test('INV-07 two tabs both press "Carry on" after the first was closed: one can act, the other says so', async ({
  browser,
}) => {
  const page = await phone(browser, 'two tabs');
  const url = await begin(page);
  const context = page.context();
  const tabs = [await context.newPage(), await context.newPage()];
  await page.close();
  for (const tab of tabs) {
    await tab.goto(url);
    await expect(tab.getByRole('button', { name: 'Carry on' })).toBeVisible();
  }
  await Promise.all(tabs.map((tab) => bring(tab, 'Carry on')));
  const other = (tab: Page) => tab.getByRole('heading', { name: 'This visit is open in another tab' }).isVisible();
  const both = async () => Promise.all(tabs.map(async (tab) => [await holds(tab), await other(tab)].join()));
  await expect.poll(async () => (await both()).toSorted()).toEqual(['false,true', 'true,false']);
});

test('INV-07 moved in the middle of a turn: that turn is never saved, and can be said again', async ({ browser }) => {
  const [first, second] = [await phone(browser, 'middle'), await phone(browser, 'middle')];
  const url = await begin(first);
  await second.goto(url);
  await expect(second.getByRole('heading', { name: ELSEWHERE })).toBeVisible();
  await second.getByLabel('Why are you moving it?').selectOption('The network failed');
  await expectNothingOf(second);
  await second.getByLabel('Your PIN').first().fill(PIN);
  const accepted = first.waitForResponse((res) => res.url().endsWith('/turns'));
  await say(first, SAID[1]);
  await accepted;
  await second.getByRole('button', { name: 'Bring it here' }).click();
  await expect(second.getByText('Turn 1, active.')).toBeVisible();
  await expect(second.getByText(SAID[0])).toBeVisible();
  await expect(first.getByRole('heading', { name: MOVED })).toBeVisible();
  await expectNothingOf(first);
  await say(second, SAID[1]);
  await expect(second.getByText('Turn 2, active.')).toBeVisible();
  await expect(second.getByRole('listitem')).toHaveCount(2);
});

test('INV-07 moved, and back again: each time the whole conversation is on one phone only', async ({ browser }) => {
  const [first, second] = [await phone(browser, 'back'), await phone(browser, 'back')];
  await second.goto(await begin(first));
  await bring(second);
  await say(second, SAID[1]);
  await expect(second.getByText('Turn 2, active.')).toBeVisible();
  // Somebody looks at the first phone again: it asks at once.
  await first.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  await expect(first.getByRole('heading', { name: MOVED })).toBeVisible();
  await expectNothingOf(first);
  await bring(first);
  for (const words of SAID) await expect(first.getByText(words)).toBeVisible();
  await second.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  await expect(second.getByRole('heading', { name: MOVED })).toBeVisible();
  await expectNothingOf(second);
  // And after a refresh the phone that lost it still shows nothing.
  await second.reload();
  await expect(second.getByRole('heading', { name: ELSEWHERE })).toBeVisible();
  await expectNothingOf(second);
});

test('INV-07 moved while the first phone has no network: it forgets everything as soon as it has one', async ({
  browser,
}) => {
  const [first, second] = [await phone(browser, 'network'), await phone(browser, 'network')];
  await second.goto(await begin(first));
  await first.context().setOffline(true);
  await bring(second);
  await expect(second.getByText('Turn 1, active.')).toBeVisible();
  await say(first, SAID[1]);
  await expect(first.getByText('noConnection')).toBeVisible();
  await first.context().setOffline(false);
  // At once if the browser says that the network is back, and otherwise with the next question, 5 seconds later.
  await expect(first.getByRole('heading', { name: MOVED })).toBeVisible();
  await expectNothingOf(first);
  await say(second, SAID[1]);
  await expect(second.getByText('Turn 2, active.')).toBeVisible();
});

test('a short time without network is no move: the visit stays, and goes on', async ({ browser }) => {
  const page = await phone(browser, 'drop');
  await begin(page);
  await page.context().setOffline(true);
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  await expect(page.getByText('Turn 1, active.')).toBeVisible();
  await page.context().setOffline(false);
  await say(page, SAID[1]);
  await expect(page.getByText('Turn 2, active.')).toBeVisible();
});

test('INV-07 five fast moves: only the last phone has it, and the visit is whole', async ({ browser }) => {
  const [first, second] = [await phone(browser, 'fast'), await phone(browser, 'fast')];
  const url = await begin(first);
  for (let i = 0; i < 5; i++) {
    const [to, from] = i % 2 === 0 ? [second, first] : [first, second];
    await to.goto(url);
    await bring(to);
    await expect(to.getByText('Turn 1, active.')).toBeVisible();
    await from.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  }
  await expect(first.getByRole('heading', { name: MOVED })).toBeVisible();
  await expectNothingOf(first);
  expect(await holds(second)).toBe(true);
  await say(second, SAID[1]);
  await expect(second.getByText('Turn 2, active.')).toBeVisible();
  await expect(second.getByRole('listitem')).toHaveCount(2);
});
