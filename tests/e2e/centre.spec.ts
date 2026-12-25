import { expect, type Page, test } from '@playwright/test';
import { invite } from './pages.ts';
import { signIn } from './people.ts';

/** Every call that changes something, or that asks for a confirmation. */
function changesOf(page: Page): string[] {
  const seen: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET' && request.url().includes('/api/v1/'))
      seen.push(`${request.method()} ${new URL(request.url()).pathname.replace('/api/v1', '')}`);
  });
  return seen;
}
const names = (page: Page) => page.getByLabel('Names, one on each line');

const CLASS = [
  ...['आशा पवार', 'फरहान अली', 'सना कुरेशी', 'रोहित मोरे', 'पूजा नाईक', 'सूर्‍याजी म्हात्रे', 'ज्ञानेश्वरी कुलकर्णी'],
  ...['इम्रान शेख', 'वैष्णवी क्षीरसागर', 'नेहा जोगळेकर', 'श्रद्धा भोसले', 'राजेश काळे', 'कविता देशमुख', 'मीनाक्षी ठाकूर'],
  ...['योगेश माने', 'आरती गायकवाड', 'संतोष शिंदे', 'सुनीता जाधव', 'प्रकाश चव्हाण', 'लता साळुंखे', 'गणेश वाघमारे'],
  ...['रुक्मिणी त्र्यंबके', 'अॅलिस डिसोझा', 'कृष्णा धुमाळ', 'स्मिता पाटील'],
];

test('a class of 25 from a pasted Marathi list: the wrong line is said, and then each has a card', async ({ page }) => {
  await signIn(page, 'manager');
  const changes = changesOf(page);
  await page.goto('/centre/people/invite');
  // As it comes from a phone message: numbered, with an empty line, and one line with a telephone number.
  const pasted = CLASS.map((name, i) => `${i + 1}. ${name}${i === 13 ? ' 98220 12345' : ''}`);
  await names(page).fill(['\u200e', ...pasted].join('\n'));
  await page.getByRole('button', { name: 'Invite 25 trainees' }).click();
  await expect(page.locator('.field .wrong')).toHaveText(
    'Nobody is invited yet.\nLine 15, “14. मीनाक्षी ठाकूर 98220 12345”: a name has no numbers in it.',
  );
  expect(changes).toEqual([]);
  // The person is at that line: what they type takes its place.
  await expect(names(page)).toBeFocused();
  await page.keyboard.insertText('मीनाक्षी ठाकूर');
  await page.getByRole('button', { name: 'Invite 25 trainees' }).click();
  await expect(page.getByRole('heading', { name: '25 cards to hand out' })).toBeVisible();
  expect(changes).toEqual(['POST /confirmations', 'POST /people']);
  await expect(page.locator('.sign-in-card h2')).toHaveText(CLASS);
  const cards = await page.locator('.sign-in-card').allInnerTexts();
  const logins = cards.map((card) => card.match(/SHAKTI-\d{4}/)?.[0]);
  expect(new Set(logins).size).toBe(25);
  expect(cards.every((card) => /Code [A-HJ-NP-Z2-9]{3} [A-HJ-NP-Z2-9]{3}\n/.test(card))).toBe(true);
});

test('the cards print four to a sheet of A4, black on white, also in the evening', async ({ page }, info) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await invite(page, CLASS.slice(0, 9));
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'evening');
  const pdf = await page.pdf({ path: info.outputPath('cards.pdf'), preferCSSPageSize: true });
  const text = pdf.toString('latin1');
  expect(text.match(/\/Type\s*\/Page\b/g)).toHaveLength(3);
  // 210 by 297 mm, in points.
  expect(text.match(/\/MediaBox\s*\[0 0 59[45][.\d]* 84[12][.\d]*\]/g)?.length).toBeGreaterThan(0);
  await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
  await expect(page.getByText('This code is shown once.').first()).toBeVisible();
  for (const away of [page.getByRole('navigation'), page.getByRole('button', { name: 'Print' })])
    await expect(away).toBeHidden();
  const look = await page
    .locator('.sign-in-card h2')
    .first()
    .evaluate((name) => [getComputedStyle(name).color, getComputedStyle(name).backgroundColor]);
  expect(look).toEqual(['rgb(0, 0, 0)', 'rgb(255, 255, 255)']);
});

test('the codes are in no address, cookie or storage, and a reload has none', async ({ page, context }) => {
  await invite(page, ['आशा पवार']);
  const code = (await page.locator('.sign-in-card').textContent())?.match(/Code (\w{3}) (\w{3})/);
  const kept = async () => {
    const stored = await page.evaluate(() =>
      JSON.stringify([{ ...localStorage }, { ...sessionStorage }, history.state]),
    );
    return [page.url(), stored, JSON.stringify(await context.cookies())].join(' ');
  };
  expect(code).not.toBeNull();
  for (const part of [`${code?.[1]}${code?.[2]}`, `${code?.[1]} ${code?.[2]}`])
    expect(await kept()).not.toContain(part);
  page.on('dialog', (dialog) => void dialog.accept());
  await page.reload();
  await expect(page.getByRole('heading', { name: 'These codes are gone' })).toBeVisible();
  await expect(page.getByText('needs a new one. Make it under People')).toBeVisible();
  await page.getByRole('link', { name: 'Go to People' }).click();
  await page.waitForURL('**/centre/people');
});

test('leaving without printing asks once; after printing it does not ask', async ({ page }) => {
  await invite(page, ['रोहित मोरे']);
  const question = page.getByRole('dialog', { name: 'Leave without printing?' });
  await page.getByRole('link', { name: 'Batches' }).click();
  await expect(question).toBeVisible();
  await page.getByRole('button', { name: 'Stay here' }).click();
  await expect(question).toBeHidden();
  await expect(page.getByRole('heading', { name: '1 card to hand out' })).toBeVisible();
  // Once is enough.
  await page.getByRole('link', { name: 'Done' }).click();
  await page.waitForURL('**/centre/people');

  await invite(page, ['पूजा नाईक']);
  await page.evaluate(() => {
    window.print = () => void window.dispatchEvent(new Event('beforeprint'));
  });
  await page.getByRole('button', { name: 'Print' }).click();
  await page.getByRole('link', { name: 'Done' }).click();
  await page.waitForURL('**/centre/people');
});

test('INV-10 Enter in any field of Invite invites nobody, and neither does a script', async ({ page }) => {
  await signIn(page, 'manager');
  const changes = changesOf(page);
  await page.goto('/centre/people/invite');
  await names(page).fill('Pooja Naik\nRohit More');
  for (const field of [names(page), page.getByLabel('They will be'), page.getByLabel('Batch', { exact: true })]) {
    await field.press('Enter');
    await field.press('Control+Enter');
    await page.keyboard.press('Escape');
  }
  await expect(page.locator('form')).toHaveCount(0);
  await page.getByRole('button', { name: /^Invite/ }).evaluate((button: HTMLButtonElement) => button.click());
  await expect(page.getByText('Something broke here')).toBeVisible();
  expect(changes).toEqual([]);
});

test('staff are invited by email, with the name beside it; one already here is named by the line', async ({ page }) => {
  await signIn(page, 'manager');
  await page.goto('/centre/people/invite');
  await page.getByLabel('They will be').selectOption('Content reviewers');
  await expect(page.getByLabel('Batch', { exact: true })).toHaveCount(0);
  const box = page.getByLabel('Email addresses, one on each line');
  await box.fill('Bina Rao, bina.rao@example.org\nneha@example.org');
  await page.getByRole('button', { name: 'Invite 2 content reviewers' }).click();
  await expect(page.locator('.field .wrong')).toHaveText(
    'Nobody is invited yet.\nLine 2, “neha@example.org”: this person already belongs to your centre.',
  );
  await box.fill('Bina Rao, bina.rao@example.org');
  await page.getByRole('button', { name: 'Invite 1 content reviewer' }).click();
  await expect(page.locator('.sign-in-card')).toContainText('Bina Rao');
  await expect(page.locator('.sign-in-card')).toContainText('ID bina.rao@example.org');
});

test('People: searching in another script, the four views, and by keyboard to what can be done', async ({ page }) => {
  await signIn(page, 'manager');
  await page.goto('/centre/people');
  const rows = page.getByRole('row');
  await page.getByLabel('Search people').fill('कविता देशमुख');
  await expect(page.getByRole('row', { name: /Kavita Deshmukh/ })).toContainText('Trainer');
  await page.getByLabel('Search people').fill('nobody at all');
  await expect(page.getByText('Nobody found')).toBeVisible();
  await page.getByLabel('Search people').fill('');
  await page.getByRole('tab', { name: 'Staff' }).click();
  await expect(page.getByRole('row', { name: /Tara Mane/ })).toBeVisible();
  await expect(rows.filter({ hasText: 'SHAKTI-' })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Trainees' }).click();
  await expect(page.getByRole('row', { name: /SHAKTI-0417/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Show more' }).click();
  await page.getByRole('tab', { name: 'Invited' }).click();
  await expect(page.getByRole('row', { name: /Rajesh Kale/ })).toContainText('Code not working?');
  // A trainee's code has no such trouble.
  await expect(page.getByRole('row', { name: /SHAKTI-9001/ })).not.toContainText('Code not working?');

  await page.getByRole('tab', { name: 'Staff' }).click();
  await rows.nth(1).focus();
  await page.keyboard.press('ArrowDown');
  const name = (await page.locator('tr[aria-selected=true] th').textContent()) ?? '';
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menu', { name: `More for ${name}` })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: `More for ${name}` })).toBeFocused();
});
