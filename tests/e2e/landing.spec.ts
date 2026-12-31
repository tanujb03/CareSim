import { readdirSync, readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { openLanding, suggest, winHim } from './landing.ts';

const LABEL = 'Demonstration content, not clinically reviewed';
// The same built app, whose API is off.
const ALONE = 'http://localhost:3102/';
const say = async (page: Page, words: string) => {
  await page.getByLabel('What do you say to him?').fill(words);
  await page.keyboard.press('Enter');
};

test('INV-22 with the API off a stranger talks to him, to the end, and nothing speaks of an error', async ({
  page,
}) => {
  const broken: string[] = [];
  page.on('pageerror', (error) => broken.push(error.message));
  await openLanding(page, { at: ALONE });
  await winHim(page);
  const main = page.getByRole('main');
  await expect(main).toContainText('You found out because you asked instead of insisting.');
  await expect(main).toContainText('He agreed to bathe, slowly, holding your hand.');
  await expect(main).not.toContainText(/error|wrong|try again|offline|AI/);
  await page.getByRole('button', { name: 'Start again' }).click();
  await expect(page.getByRole('heading', { name: 'Mr. Joshi doesn’t want a bath. What do you say?' })).toBeVisible();
  expect(broken).toEqual([]);
});

test('INV-22 with the API off words of one’s own win him too', async ({ page }) => {
  await openLanding(page, { isAlone: true });
  for (const said of [
    'Hello Mr. Joshi, how are you feeling?',
    'You don’t look happy about the bath',
    'What are you worried about?',
    'That must have been scary',
    'Let’s do it together',
  ]) {
    await page.getByLabel('What do you say to him?').fill(said);
    await page.getByRole('button', { name: 'Say it' }).click();
    await expect(page.locator('.mine')).toBeHidden({ timeout: 15_000 });
  }
  await expect(page.getByRole('heading', { name: 'He told you why' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('You found out because you asked instead of insisting.')).toBeVisible();
});

test('INV-22 the demo lets a visitor in at the first words, and goes on when there is no AI', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (request.method() === 'POST') asked.push(pathname);
  });
  await openLanding(page);
  await page.waitForLoadState('networkidle');
  // Whoever only looks costs nothing.
  expect(asked).toEqual([]);
  await say(page, 'आप कैसे हैं?');
  await expect(page.getByText('नहीं, नहीं। मुझे नहीं नहाना।')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('5 lines left')).toBeVisible();
  expect(asked.map((path) => path.replace(/[0-9a-f-]{36}/, ':id'))).toEqual([
    '/api/v1/auth/guest',
    '/api/v1/attempts',
    '/api/v1/attempts/:id/turns',
  ]);
});

test('INV-08 what the server has saved is what he says, and its feedback is the end', async ({ page }) => {
  const event = (name: string, data: object) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
  await page.route('**/api/v1/attempts/*/turns', (route) =>
    route.fulfill({
      contentType: 'text/event-stream',
      body:
        event('accepted', { turnId: '0193f2a0-7777-7abc-8def-012345678901' }) +
        event('cue', { cue: 'open_hands', description: 'He opens his hands.', mood: 5 }) +
        event('reply', { turn: { n: 0, reply: { text: 'Come, child.' } }, ended: 'good', closed: true }),
    }),
  );
  const over = { garland: ['bloom'], ending: 'He agreed to bathe.', endedAs: 'good', turns: [{ n: 0, events: [] }] };
  await openLanding(page);
  await page.route(/\/api\/v1\/attempts\/[0-9a-f-]{36}$/, (route) => route.fulfill({ json: over }));
  await say(page, 'Come, let us talk.');
  await expect(page.getByText('Come, child.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'He told you why' })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('You found out because you asked')).toBeHidden();
  await expect(page.getByText('He agreed to bathe.')).toBeVisible();
  await expect(page.getByText('Come, let us talk.')).toBeVisible();
});

test('INV-20 that nothing here was clinically reviewed stands on every part of the landing page', async ({ page }) => {
  await openLanding(page, { isAlone: true });
  await expect(page.getByText(LABEL)).toBeVisible();
  await suggest(page, 'Tell him it is bath time', 'No, no. I don’t want a bath.');
  await expect(page.getByText(LABEL)).toBeVisible();
  await page.reload();
  await winHim(page);
  await expect(page.getByText(LABEL)).toBeVisible();
});

test.describe('INV-19', () => {
  test.use({ javaScriptEnabled: false });
  test('INV-19 without any script the picture, the first line and the way in are there', async ({ page }) => {
    await openLanding(page);
    await expect(page.getByAltText(/Mr\. Joshi/).first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
    await expect(page.getByText(LABEL)).toBeVisible();
  });
});

test('INV-19 without 3D, on a phone: he is seen, and nothing covers his face or runs out of the page', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openLanding(page, { isAlone: true });
  await suggest(page, 'Ask how he is feeling', 'No, no. I don’t want a bath.');
  expect(await page.locator('canvas').count()).toBe(0);
  const line = await page.getByText('No, no. I don’t want a bath.').boundingBox();
  // His face is in the upper half of the room.
  expect(line?.y).toBeGreaterThan(280);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('on a very small phone and at 200% nothing covers his face either', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const size of [
    { width: 360, height: 640 },
    { width: 640, height: 400 },
  ]) {
    await page.setViewportSize(size);
    await openLanding(page, { isAlone: true });
    await suggest(page, 'Ask how he is feeling', 'No, no. I don’t want a bath.');
    const room = await page.locator('.landing-room').boundingBox();
    const line = await page.getByText('Mr. Joshi', { exact: true }).last().boundingBox();
    expect(line?.y).toBeGreaterThanOrEqual((room?.y ?? 0) + (room?.height ?? 0) - 1);
  }
});

test('the whole scene goes by keyboard: after each press the next words can be typed, and it can start again', async ({
  page,
}) => {
  await openLanding(page, { isAlone: true });
  await page.getByLabel('What do you say to him?').focus();
  await page.getByRole('button', { name: 'Ask how he is feeling' }).press('Enter');
  await expect(page.getByLabel('What do you say to him?')).toBeFocused();
  await expect(page.getByText('No, no. I don’t want a bath.')).toBeVisible({ timeout: 15_000 });
  await page.reload();
  await winHim(page);
  await expect(page.getByRole('heading', { name: 'He told you why' })).toBeFocused();
  await page.getByRole('button', { name: 'Start again' }).press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
});

test('INV-01 nothing that the other two people keep to themselves is in what every browser gets', () => {
  const secrets = ['floor', 'tablet'].flatMap((name) => {
    const { content } = JSON.parse(
      readFileSync(new URL(`../../content/scenarios/${name}.json`, import.meta.url), 'utf8'),
    );
    const hidden = content.facts.filter((one: { visibility: string }) => one.visibility !== 'known');
    return Object.values(content.text).flatMap((words) =>
      hidden.flatMap(({ id }: { id: string }) => {
        const { fact, said, tell } = (words as { facts: Record<string, Record<string, string>> }).facts[id] ?? {};
        return [fact, said, tell].filter((one) => typeof one === 'string' && one.length > 0);
      }),
    );
  }) as string[];
  expect(secrets.length).toBeGreaterThan(8);
  const root = new URL('../../apps/web/.next/static/', import.meta.url);
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.js'));
  const all = files.map((name) => readFileSync(new URL(name, root), 'utf8')).join('\n');
  // A built file may hold the letters of Hindi as they are, or by their numbers.
  const numbers = (text: string) =>
    text.replace(/[^\x20-\x7e]/g, (one) => `\\u${one.charCodeAt(0).toString(16).padStart(4, '0')}`);
  // That the search finds something at all: Mr. Joshi may tell it (SDD 12.6).
  expect(all.includes('गिर गया था मैं।') || all.includes(numbers('गिर गया था मैं।'))).toBe(true);
  for (const secret of secrets)
    expect([secret, all.includes(secret) || all.includes(numbers(secret))]).toEqual([secret, false]);
});
