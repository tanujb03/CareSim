import { expect, test } from '@playwright/test';
import { copyScenario } from './pages.ts';
import { signIn } from './people.ts';

const words = (page: import('@playwright/test').Page) => page.getByLabel('What Mr. Joshi lets slip');

test('closing the page in the middle of a word loses no more than a second', async ({ page, context }) => {
  await copyScenario(page, 'Closed in the middle');
  const { origin, pathname } = new URL(page.url());
  await words(page).fill('');
  // A letter every tenth of a second, for three seconds, and then the page is gone.
  const text = 'He looks at the door and does';
  await words(page).pressSequentially(text, { delay: 100 });
  await page.close();

  const again = await context.newPage();
  await again.goto(origin + pathname);
  await expect(words(again)).toHaveValue(/^He looks at the do/);
  const kept = await words(again).inputValue();
  expect(text.startsWith(kept)).toBe(true);
  expect(text.length - kept.length).toBeLessThanOrEqual(10);
});

test('what is written saves by itself, and says so', async ({ page }) => {
  await copyScenario(page, 'Saves by itself');
  await page.getByLabel('Age').fill('81');
  await expect(page.getByText('Version 1, draft. Saved just now')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Mr. Joshi, 81' })).toBeVisible();
});

test('without a connection it says that nothing is saved, and saves when the connection is back', async ({ page }) => {
  await copyScenario(page, 'Without a connection');
  const saves = '**/api/v1/scenarios/*/versions/1';
  await page.route(saves, (route) => (route.request().method() === 'PUT' ? route.abort() : route.continue()));
  await page.getByLabel('Age').fill('80');
  await expect(page.getByRole('alert').getByText('Not saved yet. Keep this page open.')).toBeVisible();
  await page.unroute(saves);
  await expect(page.getByText('Saved just now')).toBeVisible({ timeout: 15_000 });
});

test('two trainers write in one draft, and nothing of either is lost', async ({ page, browser }) => {
  await copyScenario(page, 'Written by two');
  const other = await (await browser.newContext()).newPage();
  await signIn(other, 'both');
  await other.goto(page.url());
  await other.getByLabel('Age').fill('70');
  await expect(other.getByText('Saved just now')).toBeVisible();

  // Another field: both stay. The same field: this person chooses.
  await words(page).fill('He looks away.');
  await expect(page.getByText('Saved just now')).toBeVisible();
  await expect(page.getByLabel('Age')).toHaveValue('70');
  const saved = other.waitForResponse((res) => res.request().method() === 'PUT' && res.ok());
  await other.getByLabel('Age').fill('71');
  await saved;
  await page.getByLabel('Age').fill('72');
  await expect(page.getByRole('heading', { name: /saved this first$/ })).toBeVisible();
  // The question goes with the answer, so nothing is left to be ticked.
  await page.getByLabel('Theirs: 71').click();
  await expect(page.getByRole('heading', { name: /saved this first$/ })).toBeHidden();
  await expect(page.getByLabel('Age')).toHaveValue('71');
  await other.close();
});

test('a new secret shows its lock, what stands for it, and what opens it', async ({ page }) => {
  await copyScenario(page, 'With a new secret');
  await page.getByRole('button', { name: 'Add a fact' }).click();
  await page.getByLabel('What it is').fill('He owes his son money');
  const row = page.getByRole('listitem').filter({ hasText: 'He owes his son money' });
  await expect(row).toContainText('Known from the start');
  await page.getByRole('radio', { name: /^Secret/ }).check();
  await expect(row).toContainText('Secret');
  await expect(row).toContainText('Say what this person lets slip');
  await words(page).fill('He puts the bank book away.');
  await expect(row).toContainText('Until then: He puts the bank book away.');
  await page.getByLabel('Words that give it away, English').fill('money, owe,');
  await expect(page.getByLabel('Words that give it away, English')).toHaveValue('money, owe,');
  await expect(page.getByText('Nothing opens it yet.')).toBeVisible();
  await page.getByLabel('Opens when they').selectOption('ask an open question');
  await page.getByLabel('And trust is').selectOption('7 or more');
  await expect(page.getByText('Saved just now')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'He owes his son money' }).click();
  await expect(page.getByLabel('Words that give it away, English')).toHaveValue('money, owe');
  await expect(page.getByLabel('And trust is')).toHaveValue('7');
});

test('INV-01 a manager without another role is told that something is hidden, and not what', async ({ page }) => {
  await signIn(page, 'anyManager');
  await page.goto('/scenarios');
  const answered = page.waitForResponse(/\/scenarios\/[^/]+\/versions\/1$/);
  await page.getByRole('link', { name: 'Open Mr. Joshi doesn’t want a bath' }).click();
  await expect(page.getByText('Part of this is hidden from you')).toBeVisible();
  expect(await (await answered).text()).not.toMatch(/fell|slipped/);
  await expect(page.locator('main')).not.toContainText(/fell|slipped/);
});

test('a trainer pauses a scenario, and a reviewer starts it again', async ({ page, browser }) => {
  await signIn(page, 'trainer');
  await page.goto('/scenarios');
  const name = 'Found on the floor';
  await page.getByRole('button', { name: `More for ${name}` }).click();
  await page.getByRole('menuitem', { name: 'Pause' }).click();
  await page.getByRole('button', { name: 'Pause it' }).click();
  await expect(page.getByText('Say why in a few words.')).toBeVisible();
  await page.getByLabel('Why').fill('Line 2 is wrong');
  await page.getByRole('button', { name: 'Pause it' }).click();
  await expect(page.getByText(`“${name}” is paused.`)).toBeVisible();
  await expect(page.getByRole('row', { name: new RegExp(name) })).toContainText('Paused');

  const other = await (await browser.newContext()).newPage();
  await signIn(other, 'reviewer');
  await other.goto('/scenarios');
  await other.getByRole('button', { name: `More for ${name}` }).click();
  await other.getByRole('menuitem', { name: 'Start again' }).click();
  await other.getByLabel('Why is it safe now?').fill('Line 2 is mended');
  await other.getByRole('button', { name: 'Start it again' }).click();
  await expect(other.getByText(`“${name}” can be started again.`)).toBeVisible();
  await other.close();
});

test('the list finds scenarios by name and by goal', async ({ page }) => {
  await signIn(page, 'trainer');
  await page.goto('/scenarios');
  await page.getByLabel('Search scenarios').fill('tablet');
  await expect(page.getByRole('row', { name: /The extra tablet/ })).toBeVisible();
  await expect(page.getByRole('row', { name: /Found on the floor/ })).toBeHidden();
  await page.getByLabel('Search scenarios').fill('xyzzy');
  await expect(page.getByText('Nothing found for “xyzzy”.')).toBeVisible();
});

test('a removed fact can be brought back, with all that belongs to it', async ({ page }) => {
  await copyScenario(page, 'With a fact removed');
  await page.getByRole('button', { name: 'Remove this fact' }).click();
  await expect(page.getByText('The fact is removed.')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'He slipped and fell' })).toHaveCount(0);
  await expect(page.getByText('Saved just now')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).press('Enter');
  await expect(words(page)).toHaveValue(/glances at the bathroom door/);
  await expect(page.getByLabel('Opens when they')).toHaveCount(2);
});

test('a line is written beside the same line in the other languages, and no letter is cut', async ({ page }) => {
  await copyScenario(page, 'In three languages');
  await page.getByRole('link', { name: 'Words', exact: true }).click();
  await page.getByRole('button', { name: /^Willing, Marathi:/ }).click();
  await expect(page.getByRole('heading', { name: 'Willing, Marathi' })).toBeFocused();
  await page.getByRole('textbox', { name: 'Prepared line' }).fill('');
  const row = page.getByRole('row', { name: /^Willing/ });
  await expect(row).toContainText('Missing');
  await page.getByRole('textbox', { name: 'Prepared line' }).fill('ठीक आहे… सावकाश.\nहळू चला, बाळा.');
  await expect(row).toContainText('हळू चला, बाळा.');
  await expect(row).not.toContainText('Missing');

  // Every letter, with the marks above and below it, lies inside the line drawn for it, and that inside the row.
  const cut = await page.getByRole('row').evaluateAll((rows) =>
    rows.flatMap((one) => {
      const box = one.getBoundingClientRect();
      return [...one.querySelectorAll('span[lang]')].flatMap((line) => {
        const range = document.createRange();
        range.selectNodeContents(line);
        const letters = range.getBoundingClientRect();
        const isCut = letters.top < box.top || letters.bottom > box.bottom || line.scrollWidth > line.clientWidth + 1;
        return isCut ? [line.textContent] : [];
      });
    }),
  );
  expect(cut).toEqual([]);
  await expect(page.getByText('Saved just now')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('row', { name: /^Willing/ })).toContainText('हळू चला, बाळा.');
});

test('a goal of the centre is written, added, and shown by what a trainee does', async ({ page }) => {
  await copyScenario(page, 'With a new goal');
  await page.getByRole('link', { name: 'Goals', exact: true }).click();
  const list = page.getByRole('list', { name: 'Goals of this scenario' });
  await expect(list.getByRole('listitem').filter({ hasText: 'From the course: HSS/Q6002, version 2.0' })).toHaveCount(
    4,
  );
  await page.getByRole('button', { name: 'Add a goal' }).click();
  await page.getByLabel('Write a new one for your centre').check();
  await page.getByRole('button', { name: 'Add it' }).click();
  await expect(page.getByText('Write the goal.')).toBeVisible();
  const goal = `Sits down before speaking ${Date.now()}`;
  await page.getByLabel('The goal, in a few words').fill(goal);
  await page.getByRole('button', { name: 'Add it' }).click();
  const row = list.getByRole('listitem').filter({ hasText: goal });
  await expect(row).toContainText('Added by centre');
  await expect(row).toContainText('Nothing shows it yet');
  await expect(page.getByText('Written by your centre, not by the course.')).toBeVisible();
  await page.getByLabel('come down to eye level').check();
  await expect(row).toContainText('1 thing can show it');
  // This scenario lists 30 events already, so none of the others is offered.
  await expect(page.getByText('A scenario listens for 30 things at most, and this one is full.')).toBeVisible();
  await page.getByLabel('greet the person').check();
  await expect(row).toContainText('2 things can show it');
  await expect(page.getByText('Saved just now')).toBeVisible();
  await page.reload();
  await expect(row).toContainText('2 things can show it');
});
