import { type Browser, type BrowserContext, devices, expect, type Page, test } from '@playwright/test';
import { newFromExample, tickLooks } from '../e2e/pages.ts';
import { PASSWORD, PIN } from '../e2e/people.ts';

// The whole circle, once on a phone and once on a laptop: somebody writes a visit, a trainee makes it, and the trainer
// and the manager see what came of it. Each test goes on where the one before it ended, from the sign-in page. The
// stand-in hears an event when its name is said (practice.spec.ts).

const { defaultBrowserType: _, ...PHONE } = devices['Pixel 7'];
const ON = [
  { device: 'a phone', size: PHONE, trainee: 'SHAKTI-0402' },
  {
    device: 'a laptop',
    size: { viewport: { width: 1280, height: 800 } },
    trainee: 'SHAKTI-0403',
  },
];
const CHANGED = 'He likes to be called Ajoba.';
const SAID = 'Marigolds at the door, asked permission, offered choice, acknowledged feeling';
const GOAL = 'Asks before acting';
const OPINION = 'I asked him first, and he told me.';
const [REASON, COMMENT] = ['You asked before you touched the towel.', 'A good beginning.'];

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const open: BrowserContext[] = [];
test.afterEach(async () => {
  for (const one of open.splice(0)) await one.close();
});
/** Each person on a device of their own, from the sign-in page to the page that is their first. */
async function comeIn(browser: Browser, size: object, login: string, first: string): Promise<Page> {
  const { baseURL = '' } = test.info().project.use;
  const context = await browser.newContext({ ...size, baseURL });
  open.push(context);
  const page = await context.newPage();
  await page.goto('/sign-in');
  await page.getByLabel('Your ID').fill(login);
  const isStaff = login.includes('@');
  await page.getByLabel(isStaff ? 'Password' : 'PIN, 6 digits', { exact: true }).fill(isStaff ? PASSWORD : PIN);
  await press(page, 'Open the door');
  await page.waitForURL(`**${first}`);
  return page;
}

for (const { device, size, trainee: login } of ON)
  test.describe
    .serial(`on ${device}`, () => {
      test.use({ actionTimeout: 20_000 });
      let title = '';

      test('a trainer writes a visit, a reviewer tries and approves it, and a batch gets it', async ({ browser }) => {
        test.setTimeout(120_000);
        title = `The circle ${Date.now()}`;
        const trainer = await comeIn(browser, size, 'kavita@example.org', '/review');
        await newFromExample(trainer, title);
        await trainer.getByRole('link', { name: 'Words', exact: true }).click();
        await trainer.getByLabel('Which words').selectOption('About the visit');
        await trainer.getByRole('button', { name: /^What the trainee reads before the door, English:/ }).click();
        const briefing = trainer.getByRole('textbox', { name: 'What the trainee reads before the door' });
        const before = await briefing.inputValue();
        await briefing.fill(before.replace('He likes to be called Dadaji or Kaka.', CHANGED));
        await expect(trainer.getByText('Saved just now')).toBeVisible();
        await trainer.getByRole('link', { name: 'Check', exact: true }).click();
        await expect(trainer.getByRole('heading', { name: /^Nothing is broken\./ })).toBeVisible();
        await press(trainer, 'Send for review');
        await trainer.getByLabel('What should the reviewer look at?').fill('Is Ajoba right?');
        await press(trainer, 'Send it');
        await expect(trainer.getByText('Sent. A content reviewer looks at it now.')).toBeVisible();

        const reviewer = await comeIn(browser, size, 'neha@example.org', '/reviews');
        await reviewer.getByRole('link', { name: `Decide on ${title}` }).click();
        await expect(reviewer.getByText(/“Is Ajoba right\?”$/)).toBeVisible();
        await press(reviewer, 'Try it');
        await reviewer.waitForURL(/\/visit\/[\w-]+$/);
        await say(reviewer, 'asked permission');
        await press(reviewer, 'Leave the visit');
        await press(reviewer, 'Give up this visit');
        await reviewer.waitForURL(/\/reviews\/.+/);
        await reviewer.getByLabel('Why', { exact: true }).fill('He is met as a person.');
        await reviewer.getByRole('checkbox', { name: 'English' }).check();
        await tickLooks(reviewer);
        await press(reviewer, 'Approve version 1');
        await expect(reviewer.getByText('Version 1 is approved.')).toBeVisible();

        await trainer.goto('/scenarios');
        await trainer.getByRole('link', { name: `Open ${title}` }).click();
        await press(trainer, 'Publish version 1');
        await expect(trainer.getByText('Version 1 is published. You can set it now.')).toBeVisible();
        await trainer.goto('/assignments/new');
        await trainer.getByLabel('Which visit').selectOption(`${title} (version 1)`);
        await trainer.getByLabel('For', { exact: true }).selectOption('Everyone in Batch 2');
        await press(trainer, 'Open to Batch 2');
        await trainer.waitForURL(/\/assignments\/[0-9a-f-]{36}$/);
        await expect(trainer.getByText(/^Open until/)).toBeVisible();
      });

      test('a trainee reads what is recorded, visits him to a good end, and reads the feedback', async ({
        browser,
      }) => {
        const trainee = await comeIn(browser, size, login, '/visits');
        // A door, or a row below the doors when more than three are expecting them.
        await trainee.getByRole('link', { name: new RegExp(title) }).click();
        // The sentence that the trainer changed.
        await expect(trainee.getByText(CHANGED)).toBeVisible();
        await expect(trainee.getByText('What is recorded:')).toBeVisible();
        await expect(trainee.getByText(/^What you write or say, as text, and what is answered\./)).toBeVisible();
        await expect(trainee.getByText('Demonstration content, not clinically reviewed')).toBeVisible();
        await press(trainee, 'Knock and go in');
        for (const words of [SAID, 'asked open question', 'acknowledged feeling', 'invited participation'])
          await say(trainee, words);
        await trainee.waitForURL(/\/visit\/[\w-]+\/after$/);
        await expect(trainee.getByRole('heading', { level: 1 })).toHaveText(
          'He agreed to bathe, slowly, holding your hand.',
        );
        await trainee.getByRole('radio', { name: 'Well', exact: true }).check();
        await trainee.getByLabel('What makes you say so?').fill(OPINION);
        await press(trainee, 'Show me');
        await expect(trainee.getByRole('heading', { name: 'What went well' })).toBeVisible({ timeout: 30_000 });
        await expect(trainee.getByText(/not yet reviewed by .*Kavita/).first()).toBeVisible();
        await expect(trainee.getByText('What your trainer changed')).toHaveCount(0);
      });

      test('the trainer finds the visit, comments, changes a result and marks it, and the trainee reads it', async ({
        browser,
      }) => {
        test.setTimeout(90_000);
        const trainer = await comeIn(browser, size, 'kavita@example.org', '/review');
        await trainer.getByRole('row', { name: new RegExp(title) }).click();
        await expect(trainer.getByRole('heading', { name: 'The conversation' })).toBeVisible();
        // One visit in ten is drawn at random, and is scored first.
        const save = trainer.getByRole('button', { name: 'Save and show the AI’s view' });
        const finish = trainer.getByRole('button', { name: 'Mark as reviewed' });
        await expect(save.or(finish)).toBeVisible();
        if (await save.isVisible()) {
          for (const goal of await trainer.locator('.review-scores').getByRole('group').all())
            await goal.getByLabel('Can’t tell').check();
          await save.click();
        }
        await expect(trainer.getByText(`Well. “${OPINION}”`)).toBeVisible();
        const dialog = trainer.getByRole('dialog');
        await press(trainer, 'Add a comment');
        await dialog.getByLabel('Your comment').fill(COMMENT);
        await dialog.getByRole('button', { name: 'Add it' }).click();
        await expect(dialog).toBeHidden();
        await trainer.getByRole('button', { name: `Change the result of “${GOAL}”` }).click();
        await dialog.getByRole('radio', { name: 'Partly shown', exact: true }).check();
        await dialog.getByLabel('Why').fill(REASON);
        await dialog.getByLabel('Turns that show it').fill('1');
        await dialog.getByRole('button', { name: 'Change to Partly shown' }).click();
        await expect(dialog).toBeHidden();
        await finish.click();
        await dialog.getByRole('button', { name: 'Mark as reviewed' }).click();
        await expect(trainer.getByText(/^Reviewed\. .+ has been told\.$/)).toBeVisible();

        const trainee = await comeIn(browser, size, login, '/visits');
        await trainee.goto('/messages');
        await trainee.getByRole('listitem').filter({ hasText: title }).filter({ hasText: 'Kavita' }).first().click();
        await trainee.waitForURL(/\/visit\/[\w-]+\/after$/);
        await expect(trainee.getByText('Reviewed by Kavita Deshmukh').first()).toBeVisible();
        await expect(trainee.getByText(COMMENT)).toBeVisible();
        const changed = trainee.locator('section').filter({ hasText: 'What your trainer changed' }).last();
        await expect(changed).toContainText(GOAL);
        await expect(changed).toContainText('Now: Partly shown.');
        await expect(changed).toContainText(REASON);
        await expect(changed).toContainText('The first result: Shown.');
      });

      test('INV-01 the manager sees the batch and who changed what, and no word of the visit', async ({ browser }) => {
        const manager = await comeIn(browser, size, 'sameer@example.org', '/centre/people');
        // Not only what the page shows: whatever the server sends.
        const sent: Promise<string>[] = [];
        manager.on('response', (one) => {
          if (one.url().includes('/api/v1/')) sent.push(one.text().catch(() => ''));
        });
        await manager.goto('/centre/batches');
        await manager.getByRole('row', { name: /Batch 2/ }).click();
        await manager.goto('/centre/activity');
        const did = (what: string) =>
          manager.getByRole('row', { name: new RegExp(`Kavita Deshmukh.*${what}`) }).first();
        for (const what of ['Published a scenario', 'Changed a result of a visit', 'Marked a visit as reviewed'])
          await expect(did(what)).toBeVisible();
        await did('Changed a result of a visit').click();
        const words = (await Promise.all(sent)).join('\n');
        expect(words).toContain('review.override');
        for (const secret of [SAID, OPINION, REASON, COMMENT]) expect(words).not.toContain(secret);
      });
    });

async function say(page: Page, words: string) {
  const field = page.getByLabel('What do you say?');
  const type = page.getByRole('button', { name: 'Type' });
  // On a wide screen the field stands there already.
  await expect(field.or(type)).toBeVisible();
  if (await type.isVisible()) await type.click();
  await field.fill(words);
  await page.getByRole('button', { name: 'Say it to him' }).click();
  await expect(page.locator('.line--arriving')).toBeVisible();
}
