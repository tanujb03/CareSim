import { type Browser, expect, type Page, test } from '@playwright/test';
import { invite } from './pages.ts';
import { PIN, signIn } from './people.ts';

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
  ...['रुक्मिणी त्र्यंबके', 'ॲलिस डिसोझा', 'कृष्णा धुमाळ', 'स्मिता पाटील'],
];

test('a class of 25 from a pasted Marathi list: the wrong line is said, and then each has a card', async ({ page }) => {
  await signIn(page, 'manager');
  const changes = changesOf(page);
  await page.goto('/centre/people/invite');
  await page.getByLabel('Batch', { exact: true }).selectOption('Evening class');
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

/** Two managers of one centre, each in a browser of their own. */
async function twoManagers(browser: Browser, path: string) {
  const pages = [];
  for (const who of ['manager', 'secondManager'] as const) {
    const context = await browser.newContext({ baseURL: 'http://localhost:3100' });
    const page = await context.newPage();
    await signIn(page, who);
    await page.goto(path);
    pages.push(page);
  }
  const [sameer, ila] = pages;
  if (!sameer || !ila) throw new Error('Two pages were opened');
  return { sameer, ila };
}
const save = (page: Page) => page.getByRole('button', { name: 'Save' }).click();

test('two managers change one batch: it is said who was first, each choice is theirs, and nothing is lost', async ({
  browser,
}) => {
  const { sameer, ila } = await twoManagers(browser, '/centre/batches');
  for (const page of [sameer, ila]) await page.getByRole('row', { name: /^Night class/ }).click();
  const name = (page: Page) => page.getByLabel('Name', { exact: true });
  const night = async () => {
    const { items } = await (await sameer.request.get('/api/v1/batches?limit=100')).json();
    return items.find((batch: { name: string }) => batch.name.startsWith('Night'));
  };
  await name(ila).fill('Night class, Thane');
  await save(ila);
  await expect(ila.getByText('Night class, Thane is saved.')).toBeVisible();

  await name(sameer).fill('Night class, Pune');
  await sameer.getByRole('checkbox', { name: 'Omkar Jadhav' }).check();
  await save(sameer);
  await expect(sameer.getByRole('heading', { name: 'Ila Rane saved this first' })).toBeVisible();
  const theirs = sameer.getByRole('radio', { name: 'Theirs: Night class, Thane' });
  await expect(theirs).not.toBeChecked();
  await expect(sameer.getByRole('radio', { name: 'Yours: Night class, Pune' })).toBeChecked();
  await expect(name(sameer)).toHaveValue('Night class, Pune');
  expect(await night()).toMatchObject({ name: 'Night class, Thane', trainers: [{ name: 'Leena Bapat' }] });
  await theirs.check();
  await expect(name(sameer)).toHaveValue('Night class, Thane');
  await save(sameer);
  await expect(sameer.getByText('Night class, Thane is saved.')).toBeVisible();
  const both = await night();
  expect(both.name).toBe('Night class, Thane');
  expect(both.trainers.map((one: { name: string }) => one.name).sort()).toEqual(['Leena Bapat', 'Omkar Jadhav']);

  // Looking at another batch keeps what was begun, and a change of something else is said too, not only taken.
  await ila.reload();
  await ila.getByRole('row', { name: /^Night class/ }).click();
  await name(ila).fill('Night class, Nashik');
  await ila.getByRole('row', { name: /^Batch 1/ }).click();
  await expect(name(ila)).toHaveValue('Batch 1');
  await ila.getByRole('row', { name: /^Night class/ }).click();
  await expect(name(ila)).toHaveValue('Night class, Nashik');
  await sameer.getByRole('checkbox', { name: 'Omkar Jadhav' }).uncheck();
  await save(sameer);
  await expect(sameer.getByRole('checkbox', { name: 'Omkar Jadhav' })).not.toBeChecked();
  await expect(sameer.getByText('is saved.')).toBeVisible();
  await save(ila);
  await expect(ila.getByRole('radio', { name: 'Theirs: Leena Bapat' })).toBeChecked();
  await expect(name(ila)).toHaveValue('Night class, Nashik');
  await save(ila);
  await expect(ila.getByText('Night class, Nashik is saved.')).toBeVisible();
  expect(await night()).toMatchObject({ name: 'Night class, Nashik', trainers: [{ name: 'Leena Bapat' }] });
  for (const page of [sameer, ila]) await page.context().close();
});

test('two managers change the settings; then who changed them last, and what was before and after', async ({
  browser,
}) => {
  const { sameer, ila } = await twoManagers(browser, '/centre/settings');
  const tries = (page: Page) => page.getByLabel('Tries for independent visits');
  await tries(sameer).selectOption('2');
  await tries(ila).selectOption('1');
  await save(ila);
  await expect(ila.getByText('The settings are saved.')).toBeVisible();
  await expect(ila.getByText(/^Changed by Ila Rane, \d+ \w+$/)).toBeVisible();
  await save(sameer);
  await expect(sameer.getByRole('radio', { name: 'Theirs: 1' })).not.toBeChecked();
  await expect(sameer.getByRole('radio', { name: 'Yours: 2' })).toBeChecked();
  await save(sameer);
  await expect(sameer.getByText('The settings are saved.')).toBeVisible();
  await expect(sameer.getByText(/^Changed by Sameer Patil/)).toBeVisible();

  await sameer.goto('/centre/activity');
  await sameer.getByLabel('Who').selectOption('Ila Rane');
  const line = sameer.getByRole('row', { name: /Changed the settings of the centre/ }).first();
  await line.click();
  await expect(line).toHaveAttribute('aria-expanded', 'true');
  await expect(sameer.locator('.table-below')).toHaveText('Tries for independent visitsBefore 3After 1');
  await expect(sameer.getByRole('row', { name: /^Sameer Patil/ })).toHaveCount(0);
  await line.click();
  await expect(sameer.locator('.table-below')).toHaveCount(0);
  for (const page of [sameer, ila]) await page.context().close();
});

test('a new batch is made once, keeps a trainer, and can be archived', async ({ page }) => {
  await signIn(page, 'manager');
  const changes = changesOf(page);
  await page.goto('/centre/batches');
  await page.getByRole('button', { name: 'New batch' }).click();
  await save(page);
  await expect(page.locator('.field .wrong')).toHaveText('Write a name.');
  expect(changes).toEqual([]);
  await page.getByLabel('Name', { exact: true }).fill('Winter class');
  await page.getByRole('checkbox', { name: 'Leena Bapat' }).check();
  await page.getByRole('button', { name: 'Save' }).dblclick();
  await expect(page.getByText('Winter class is saved.')).toBeVisible();
  await expect(page.getByRole('row', { name: /^Winter class/ })).toHaveCount(1);
  await expect(page.getByRole('row', { name: /^Winter class/ })).toContainText('Leena Bapat');
  await page.getByRole('checkbox', { name: 'Leena Bapat' }).uncheck();
  await save(page);
  await expect(page.getByText('A batch that has a trainer keeps at least one.')).toBeVisible();
  await page.getByRole('button', { name: 'Archive Winter class' }).click();
  await expect(page.getByText('Winter class is archived. Its visits stay.')).toBeVisible();
  await expect(page.getByRole('row', { name: /^Winter class/ })).toHaveCount(0);
});

test('a batch with open assignments says how many to close first', async ({ page }) => {
  await signIn(page, 'manager');
  await page.goto('/centre/batches');
  // No chapter sets visits yet, so the answer is the one that the API gives for two.
  const details = { assignments: [{ id: '1' }, { id: '2' }] };
  const json = { code: 'HAS_OPEN_WORK', message: '', retry: 'no', requestId: 'x', details };
  await page.route('**/archive', (route) => route.fulfill({ status: 409, json }));
  await page.getByRole('button', { name: 'Archive Rainy class' }).click();
  await expect(page.getByText('Close 2 assignments first')).toBeVisible();
});

test('Activity: what the Copilot did carries its name, and a kind that is not known yet is still a line', async ({
  page,
}) => {
  await signIn(page, 'manager');
  const line = {
    at: new Date().toISOString(),
    actor: { id: '1', name: 'Kavita Deshmukh' },
    target: { kind: 'x', id: '1' },
  };
  const items = [
    { ...line, id: '1', byCopilot: true, action: 'goals.create', after: { wording: 'Ask before you touch' } },
    { ...line, id: '2', byCopilot: false, action: 'something.new' },
  ];
  await page.route('**/api/v1/audit?*', (route) => route.fulfill({ json: { items } }));
  await page.goto('/centre/activity');
  await expect(page.getByRole('row', { name: /Added a goal/ })).toContainText('Kavita Deshmukh by Copilot');
  await expect(page.getByRole('row', { name: /Changed something/ })).not.toContainText('Copilot');
});

test('a trainer gives a trainee a new code: shown once, copied, and it lets them in', async ({ page, browser }) => {
  await signIn(page, 'trainer');
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await page.getByRole('link', { name: 'Batches' }).click();
  await page.waitForURL('**/batches/*');
  await page.getByLabel('Batch', { exact: true }).selectOption('Batch 3');
  const give = page.getByRole('button', { name: 'New sign-in code: Amol Chavan' });
  await give.click();
  const box = page.getByRole('dialog', { name: 'Amol’s new code' });
  await expect(box).toContainText('Shown once. It works once, for 7 days. Amol is now signed out everywhere');
  const code = ((await box.locator('.code').textContent()) ?? '').replace(' ', '');
  expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  // A press beside it does not lose the code.
  await page.mouse.click(5, 5);
  await expect(box).toBeVisible();
  await box.getByRole('button', { name: 'Copy' }).click();
  await expect(box.getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code);
  await box.getByRole('button', { name: 'I’ve given it to them' }).click();
  await expect(box).toBeHidden();
  await expect(give).toBeFocused();
  await expect(page.locator('body')).not.toContainText(code);

  const phone = await (await browser.newContext({ baseURL: 'http://localhost:3100' })).newPage();
  await phone.goto('/activate');
  await phone.getByLabel('Your ID').fill('SHAKTI-0428');
  await phone.getByLabel('Code from your trainer').fill(code);
  await phone.getByLabel('New PIN, 6 digits').fill(PIN);
  await phone.getByLabel('I am 18 or older').check();
  await phone.getByRole('button', { name: 'Save my PIN' }).click();
  await phone.waitForURL('**/welcome/privacy');
  await phone.context().close();
});

test('nobody can give themselves a new code: it would sign them out before they could read it', async ({ page }) => {
  await signIn(page, 'manager');
  await page.goto('/centre/people');
  await page.getByLabel('Search people').fill('Sameer');
  await page.getByRole('button', { name: 'More for Sameer Patil' }).click();
  await expect(page.getByRole('menuitem', { name: 'Change what they do' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'New sign-in code' })).toHaveCount(0);
});
