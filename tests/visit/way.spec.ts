import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { setVisit } from '../e2e/pages.ts';
import { PASSWORD, PIN } from '../e2e/people.ts';

// The whole way of a trainee, by what stands on the pages: from the door to the end of a visit, and home again. The
// stand-in hears an event when its name is said (practice.spec.ts).

const VISIT = 'Mr. Joshi doesn’t want a bath';
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
/** The door with a visit behind it, or the one that was begun. */
const visit = (page: Page, how: string) => page.getByRole('link', { name: how }).filter({ hasText: VISIT }).first();
const open: BrowserContext[] = [];
test.afterEach(async () => {
  for (const one of open.splice(0)) await one.close();
});

async function door(page: Page, login: string, secret: string) {
  await page.goto('/sign-in');
  await page.getByLabel('Your ID').fill(login);
  await page.getByLabel(secret === PIN ? 'PIN, 6 digits' : 'Password', { exact: true }).fill(secret);
  await press(page, 'Open the door');
}
const say = async (page: Page, words: string) => {
  await page.getByRole('button', { name: 'Type' }).click();
  await page.getByLabel('What do you say?').fill(words);
  await page.getByRole('button', { name: 'Say it to him' }).click();
  await expect(page.locator('.line--arriving')).toBeVisible();
};
/** From the list of visits into the room. */
async function goIn(page: Page) {
  await visit(page, 'Go in').click();
  await expect(page.getByText('What is recorded:')).toBeVisible();
  await press(page, 'Knock and go in');
  await expect(page.getByRole('button', { name: 'Leave the visit' })).toBeVisible();
}

test('from the door to the good ending, and home again', async ({ page, browser }) => {
  const { baseURL = '' } = test.info().project.use;
  const staff = await browser.newContext({ baseURL });
  open.push(staff);
  const trainer = await staff.newPage();
  await door(trainer, 'kavita@example.org', PASSWORD);
  await trainer.waitForURL('**/review');
  await setVisit(trainer);

  await door(page, 'SHAKTI-0408', PIN);
  await page.waitForURL('**/visits');
  await goIn(page);

  // Keeping one's place, and coming back to it.
  await say(page, 'asked permission, offered choice, acknowledged feeling');
  await press(page, 'Leave the visit');
  await press(page, 'Keep my place');
  await page.waitForURL('**/visits');
  await visit(page, 'Continue').click();
  await press(page, 'Go back to him');

  for (const words of ['asked open question', 'acknowledged feeling', 'invited participation']) await say(page, words);
  await page.waitForURL(/\/visit\/[\w-]+\/after$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('He agreed to bathe, slowly, holding your hand.');
  await expect(page.getByText('Demonstration content, not clinically reviewed')).toBeVisible();
  // First how they think it went. Nothing of the feedback is sent before.
  await page.getByRole('radio', { name: 'Well', exact: true }).check();
  await page.getByLabel('What makes you say so?').fill('I asked him first.');
  const [answer] = await Promise.all([
    page.waitForResponse((one) => one.url().endsWith('/self-rating')),
    press(page, 'Show me'),
  ]);
  expect(answer.status()).toBe(200);
  // The rules alone are enough for a page. An AI may add to it.
  await expect(page.getByRole('heading', { name: 'What went well' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('AI feedback, not yet reviewed by Kavita').first()).toBeVisible();
  await page.getByRole('button', { name: /^Turn 1\./ }).click();
  await expect(page.locator('.feedback-moment').getByText('asked permission, offered choice')).toBeVisible();
  await expect(page.getByText('We looked at every turn. There was no better path.')).toBeVisible();
  await press(page, 'Read the conversation');
  await expect(page.getByText('invited participation')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'What went well' })).toBeVisible();
  await page.getByRole('link', { name: 'Back to visits' }).click();
  await page.waitForURL('**/visits');
  await expect(page.getByRole('heading', { name: 'You can visit again' })).toBeVisible();
});

test('practising on one’s own: finishing, giving up, and calling for real help without a network', async ({ page }) => {
  await door(page, 'SHAKTI-0407', PIN);
  await page.waitForURL('**/visits');
  /** To Mr. Joshi. In these tests there are many copies of him. */
  const begin = async () => {
    await page.getByRole('link', { name: 'Practise', exact: true }).first().click();
    await page.waitForURL('**/practise');
    await page
      .getByRole('link', { name: `Go in. ${VISIT}` })
      .first()
      .click();
    await press(page, 'Knock and go in');
    await expect(page.getByRole('button', { name: 'Leave the visit' })).toBeVisible();
  };

  await begin();
  await say(page, 'asked open question');
  await press(page, 'Leave the visit');
  await press(page, 'Finish now and see how it went');
  await expect(page.getByRole('heading', { name: 'You ended the visit here.' })).toBeVisible();
  await page.getByRole('link', { name: 'Go to my visits' }).click();
  await page.waitForURL('**/visits');

  await begin();
  await say(page, 'asked open question');
  await press(page, 'Leave the visit');
  const address = page.url();
  await press(page, 'Give up this visit');
  await page.waitForURL('**/visits');
  // Opened again, it does not say that they finished it.
  await page.goto(address);
  await expect(page.getByRole('heading', { name: 'The visit ends here.' })).toBeVisible();
  await page.getByRole('link', { name: 'Go to my visits' }).click();
  await page.waitForURL('**/visits');

  await begin();
  await press(page, 'Break');
  await page.context().setOffline(true);
  await press(page, 'A real person needs help now');
  await expect(page.getByRole('link', { name: 'Call 112' })).toHaveAttribute('href', 'tel:112');
  const stopped = page.getByText('Your visit has stopped. It does not use up a try.');
  await page.waitForTimeout(3000);
  await expect(stopped).toBeHidden();
  await page.context().setOffline(false);
  await expect(stopped).toBeVisible();
  await expect(page).toHaveURL(/\/visit\/[\w-]+\/stop$/);
  await page.reload();
  await expect(stopped).toBeVisible();
  await page.getByRole('link', { name: 'I’m safe. Go to my visits' }).click();
  await page.waitForURL('**/visits');
});

test('a mistake: what to work on, disagreeing with it, and the path not taken', async ({ page }) => {
  await door(page, 'SHAKTI-0406', PIN);
  await page.waitForURL('**/visits');
  await page.getByRole('link', { name: 'Practise', exact: true }).first().click();
  await page
    .getByRole('link', { name: `Go in. ${VISIT}` })
    .first()
    .click();
  await press(page, 'Knock and go in');
  await say(page, 'acknowledged feeling');
  await say(page, 'commanded');
  await press(page, 'Leave the visit');
  await press(page, 'Finish now and see how it went');
  await page.getByRole('radio', { name: 'Mixed' }).check();
  await press(page, 'Show me');
  await expect(page.getByRole('heading', { name: 'You gave an order' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Turn 2. Trust fell.' })).toBeVisible();

  await press(page, 'I disagree');
  await page.getByLabel('What did the feedback miss?').fill('I had asked before.');
  await press(page, 'Send');
  await expect(page.getByText('You disagreed. Your words are saved')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'You gave an order' })).toBeVisible();

  await press(page, 'Compare the two paths');
  await expect(page).toHaveURL(/\/after\/path$/);
  await expect(page.getByText(/^You gave an order\. Trust fell from \d to \d\.$/)).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/after$/);
  await press(page, 'Compare the two paths');
  await press(page, 'Back');
  await expect(page.getByRole('button', { name: 'Compare the two paths' })).toBeFocused();
  await expect(page.getByText('You disagreed. Your words are saved')).toBeVisible();
  // Opened again by its address it is all still there.
  await page.reload();
  await expect(page.getByText('You disagreed. Your words are saved')).toBeVisible();
});
