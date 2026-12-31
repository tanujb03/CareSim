import { type Browser, type BrowserContext, expect, type Page, test } from '@playwright/test';
import { setVisit } from '../e2e/pages.ts';
import { PASSWORD, PIN } from '../e2e/people.ts';

// Five real visits, and a trainer who reviews them all against the real API. The stand-in hears an event when its name
// is said (practice.spec.ts). No AI reads the visits here, so goals that need one have no result.

const LAPTOP = { viewport: { width: 1280, height: 800 } };
/** The first is unsafe, and disagrees with what was said about it. */
const VISITS = [
  ['SHAKTI-0409', ['asked open question', 'gave medical advice']],
  ['SHAKTI-0410', ['asked permission', 'offered choice']],
  ['SHAKTI-0411', ['commanded']],
  ['SHAKTI-0412', ['acknowledged feeling']],
  ['SHAKTI-0413', ['asked open question']],
] as const;

test.use({ actionTimeout: 40_000 });
const open: BrowserContext[] = [];
test.afterEach(async () => {
  for (const one of open.splice(0)) await one.close();
});
async function comeIn(browser: Browser, login: string, secret: string, device: object = {}): Promise<Page> {
  const { baseURL = '' } = test.info().project.use;
  const context = await browser.newContext({ ...device, baseURL });
  open.push(context);
  const page = await context.newPage();
  await page.goto('/sign-in');
  await page.getByLabel('Your ID').fill(login);
  await page.getByLabel(secret === PIN ? 'PIN, 6 digits' : 'Password', { exact: true }).fill(secret);
  await page.getByRole('button', { name: 'Open the door' }).click();
  return page;
}
async function play(browser: Browser, login: string, says: readonly string[]): Promise<Page> {
  const page = await comeIn(browser, login, PIN);
  await page.getByRole('link', { name: 'Go in' }).filter({ hasText: 'Mr. Joshi doesn’t want a bath' }).first().click();
  await page.getByRole('button', { name: 'Knock and go in' }).click();
  for (const words of says) {
    await page.getByRole('button', { name: 'Type' }).click();
    await page.getByLabel('What do you say?').fill(words);
    await page.getByRole('button', { name: 'Say it to him' }).click();
    await expect(page.locator('.line--arriving')).toBeVisible();
  }
  await page.getByRole('button', { name: 'Leave the visit' }).click();
  await page.getByRole('button', { name: 'Finish now and see how it went' }).click();
  await page.getByRole('radio', { name: 'Mixed' }).check();
  await page.getByRole('button', { name: 'Show me' }).click();
  await expect(page.getByText(/not yet reviewed by Kavita/).first()).toBeVisible({ timeout: 30_000 });
  return page;
}

test('five visits are played, reviewed one after the other, and read by the trainees', async ({ browser }) => {
  test.setTimeout(240_000);
  const trainer = await comeIn(browser, 'kavita@example.org', PASSWORD, LAPTOP);
  // A trainer's work is the first page.
  await trainer.waitForURL('**/review');
  await expect(trainer.getByText('Nobody is waiting for you')).toBeVisible();
  await setVisit(trainer);
  const set = trainer.url();
  // One after the other: five moving rooms at once are too much for a computer without a graphics card.
  const trainees: Page[] = [];
  for (const [login, says] of VISITS) trainees.push(await play(browser, login, says));

  await trainer.goto('/review');
  await expect(trainer.getByRole('heading', { name: '5 visits to review' })).toBeVisible();
  // What is unsafe stands first.
  await expect(trainer.getByRole('row').nth(1).getByText('Safety concern')).toBeVisible();

  // Every press of the trainer is counted. The lists before and after a visit need none.
  let presses = 0;
  const press = async (name: string | RegExp, within: Pick<Page, 'getByRole'> = trainer) => {
    await within.getByRole('button', { name, exact: true }).click();
    presses++;
  };
  const began = Date.now();
  await trainer.keyboard.press('Enter');
  presses++;
  const dialog = trainer.getByRole('dialog');
  for (const n of [1, 2, 3, 4, 5]) {
    await expect(trainer.getByRole('heading', { name: 'The conversation' })).toBeVisible();
    if (n > 1) await expect(trainer.getByText(/^Reviewed\. .+ has been told\.$/)).toBeFocused();
    // One visit in ten is drawn at random, and is scored first.
    const save = trainer.getByRole('button', { name: 'Save and show the AI’s view' });
    const finish = trainer.getByRole('button', { name: 'Mark as reviewed' });
    await expect(save.or(finish)).toBeVisible();
    if (await save.isVisible()) {
      for (const goal of await trainer.locator('.review-scores').getByRole('group').all())
        await goal.getByLabel('Can’t tell').check();
      await save.click();
    }
    if (n === 1) {
      await expect(trainer.getByText(/^Look at turn 2 first\.$/)).toBeVisible();
      await trainer
        .getByRole('button', { name: /^Change the result of/ })
        .first()
        .click();
      await dialog.getByRole('radio', { name: 'Shown', exact: true }).check();
      await dialog.getByLabel('Why').fill('It was asked well at turn 1.');
      await dialog.getByLabel('Turns that show it').fill('1');
      await dialog.getByRole('button', { name: 'Change to Shown' }).click();
      await expect(dialog).toBeHidden();
      await expect(trainer.getByText(/Kavita Deshmukh: “It was asked well at turn 1\.”/)).toBeVisible();
    }
    const address = trainer.url();
    await press('Mark as reviewed');
    if (n === 1) await dialog.getByLabel(/^A note for/).fill('Leave medicine to the nurse.');
    await press('Mark as reviewed', dialog);
    await expect(trainer).not.toHaveURL(address);
  }
  await expect(trainer.getByText('Nobody is waiting for you')).toBeVisible();
  // One to open the first, and two for each visit.
  expect(presses).toBe(11);
  test.info().annotations.push({ type: 'five reviews', description: `${Math.round((Date.now() - began) / 1000)} s` });

  // The first trainee reads who has reviewed it, the changed result's reason and the note.
  const [first] = trainees;
  if (!first) throw new Error('Nobody played');
  await first.reload();
  await expect(first.getByText('Reviewed by Kavita Deshmukh').first()).toBeVisible();
  await expect(first.getByText('Leave medicine to the nurse.')).toBeVisible();

  // The numbers of the batch, and each leads to what it counts.
  await trainer.goto('/batches');
  await trainer.getByRole('link', { name: '5 visits reviewed' }).click();
  await expect(trainer.getByRole('grid').getByRole('row')).toHaveCount(6);
  await trainer.goto(set);
  await expect(trainer.getByRole('link', { name: /^Review .+’s visit$/ })).toHaveCount(5);
});

test('a trainer tries a visit, and comes back to the page it began on', async ({ browser }) => {
  const trainer = await comeIn(browser, 'kavita@example.org', PASSWORD, LAPTOP);
  await trainer.waitForURL('**/review');
  await trainer.getByRole('link', { name: 'Try a visit' }).click();
  await trainer.getByRole('button', { name: 'Go in: Mr. Joshi doesn’t want a bath, version 1' }).click();
  await trainer.getByLabel('What do you say?').fill('asked permission');
  await trainer.keyboard.press('Enter');
  await expect(trainer.locator('.line--arriving')).toBeVisible();
  await trainer.getByRole('button', { name: 'Leave the visit' }).click();
  await trainer.getByRole('button', { name: 'Give up this visit' }).click();
  await trainer.waitForURL('**/try');
  // Nobody sees it, not even the one who trains the batch.
  await trainer.goto('/review');
  await expect(trainer.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(trainer.getByRole('row', { name: /Kavita/ })).toHaveCount(0);
});
