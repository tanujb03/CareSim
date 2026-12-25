import { type Browser, expect, type Page, type Route, test } from '@playwright/test';
import { invite } from './pages.ts';
import { PASSWORD, PIN, signIn } from './people.ts';

/** Every call that changes something, or that asks for a confirmation. */
function changesOf(page: Page): string[] {
  const seen: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET' && request.url().includes('/api/v1/'))
      seen.push(`${request.method()} ${new URL(request.url()).pathname.replace('/api/v1', '')}`);
  });
  return seen;
}
/** Calls that a test counts: the critical one itself, not the question for its code. */
const critical = (changes: string[]) => changes.filter((one) => one !== 'POST /confirmations');
const names = (page: Page) => page.getByLabel('Names, one on each line');

const CLASS = [
  ...['आशा पवार', 'फरहान अली', 'सना कुरेशी', 'रोहित मोरे', 'पूजा नाईक', 'सूर्‍याजी म्हात्रे', 'ज्ञानेश्वरी कुलकर्णी'],
  ...['इम्रान शेख', 'वैष्णवी क्षीरसागर', 'नेहा जोगळेकर', 'श्रद्धा भोसले', 'राजेश काळे', 'कविता देशमुख', 'मीनाक्षी ठाकूर'],
  ...['योगेश माने', 'आरती गायकवाड', 'संतोष शिंदे', 'सुनीता जाधव', 'प्रकाश चव्हाण', 'लता साळुंखे', 'गणेश वाघमारे'],
  ...['रुक्मिणी त्र्यंबके', 'ॲलिस डिसोझा', 'कृष्णा धुमाळ', 'स्मिता पाटील'],
];

test('a class of 25 from a pasted Marathi list: the wrong line is said, and then each has a card', async ({ page }) => {
  await signIn(page, 'anyManager');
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

test('somebody else who signs in from another tab never sees the codes of the first', async ({ page }) => {
  await invite(page, ['संतोष शिंदे'], 'signedOutManager');
  await expect(page.locator('.sign-in-card')).toHaveCount(1);
  const data = { login: 'ila@example.org', secret: PASSWORD };
  const headers = { origin: 'http://localhost:3100' };
  expect((await page.request.post('/api/v1/auth/sign-in', { data, headers })).status()).toBe(200);
  // Coming back to this tab asks who is here.
  await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
  await expect(page.locator('.nav-who')).toContainText('Ila Rane');
  await expect(page.getByRole('heading', { name: 'These codes are gone' })).toBeVisible();
  await expect(page.locator('.sign-in-card')).toHaveCount(0);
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
  // Done is done: the Back button does not bring them again.
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'These codes are gone' })).toBeVisible();
});

test('INV-10 Enter in any field of Invite invites nobody, and neither does a script', async ({ page }) => {
  await signIn(page, 'anyManager');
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
  await signIn(page, 'anyManager');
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
  await signIn(page, 'anyManager');
  await page.goto('/centre/people');
  const rows = page.getByRole('row');
  // Twenty at once, so that there are more.
  await page.route('**/api/v1/people?*', (route) =>
    route.continue({ url: route.request().url().replace('limit=100', 'limit=20') }),
  );
  await page.getByLabel('Search people').fill('कविता देशमुख');
  await expect(page.getByRole('row', { name: /Kavita Deshmukh/ })).toContainText('Trainer');
  await page.getByLabel('Search people').fill('nobody at all');
  await expect(page.getByText('Nobody found')).toBeVisible();
  await page.getByLabel('Search people').fill('');
  await page.getByRole('tab', { name: 'Staff' }).click();
  await expect(page.getByRole('row', { name: /Tara Mane/ })).toBeVisible();
  await expect(rows.filter({ hasText: 'SHAKTI-' })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Trainees' }).click();
  await expect(rows).toHaveCount(21);
  await page.getByRole('button', { name: 'Show more' }).click();
  await expect(rows).toHaveCount(41);
  await page.unroute('**/api/v1/people?*');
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
  // The old list stays until the new one has come, and its first line is Sameer's.
  await expect(sameer.getByRole('row', { name: /^Sameer Patil/ })).toHaveCount(0);
  const line = sameer.getByRole('row', { name: /Changed the settings of the centre/ }).first();
  await line.click();
  await expect(line).toHaveAttribute('aria-expanded', 'true');
  await expect(sameer.locator('.table-below')).toHaveText('Tries for independent visitsBefore 3After 1');
  await expect(sameer.getByRole('row', { name: /^Sameer Patil/ })).toHaveCount(0);
  await line.click();
  await expect(sameer.locator('.table-below')).toHaveCount(0);
  for (const page of [sameer, ila]) await page.context().close();
});

test('"New batch" pressed before the list has come: the form opens with the list, and the focus is in Name', async ({
  page,
}) => {
  await signIn(page, 'anyManager');
  await page.route('**/api/v1/batches?*', async (route) => {
    await new Promise((later) => setTimeout(later, 1500));
    await route.continue();
  });
  await page.goto('/centre/batches');
  await page.getByRole('button', { name: 'New batch' }).click();
  await expect(page.getByLabel('Name', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Name', { exact: true })).toBeFocused();
  await expect(page.getByRole('heading', { name: 'New batch' })).toBeVisible();
});

test('Gujarati is not offered until it has passed its test, but a centre that has it still sees it', async ({
  page,
}) => {
  await signIn(page, 'anyManager');
  await page.goto('/centre/settings');
  await expect(page.getByRole('checkbox', { name: 'Marathi' })).toBeChecked();
  const gujarati = page.getByRole('checkbox', { name: 'Gujarati (Beta)' });
  await expect(gujarati).toHaveCount(0);
  await page.route('**/api/v1/centre', async (route) => {
    const response = await route.fetch();
    const centre = await response.json();
    await route.fulfill({ response, json: { ...centre, languages: [...centre.languages, 'gu'] } });
  });
  await page.reload();
  await expect(gujarati).toBeChecked();
});

test('a new batch is made once, keeps a trainer, and can be archived', async ({ page }) => {
  await signIn(page, 'anyManager');
  const changes = changesOf(page);
  await page.goto('/centre/batches');
  await page.getByRole('button', { name: 'New batch' }).click();
  await expect(page.getByLabel('Name', { exact: true })).toBeFocused();
  await expect(page.getByRole('row', { selected: true })).toHaveCount(0);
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
  // It cannot be brought back, so it is asked first. Leaving the question sends nothing.
  changes.length = 0;
  const archive = page.getByRole('button', { name: 'Archive Winter class' });
  const box = page.getByRole('dialog', { name: 'Archive Winter class?' });
  for (const leave of [
    () => page.keyboard.press('Escape'),
    () => box.getByRole('button', { name: 'Keep Winter class' }).click(),
  ]) {
    await archive.click();
    await expect(box).toContainText('Its visits stay. It cannot be brought back.');
    await leave();
    await expect(box).toBeHidden();
    await expect(archive).toBeFocused();
  }
  await archive.click();
  expect(changes).toEqual([]);
  await box.getByRole('button', { name: 'Archive Winter class' }).dblclick();
  await expect(page.getByText('Winter class is archived. Its visits stay.')).toBeVisible();
  await expect(box).toBeHidden();
  await expect(page.getByRole('row', { name: /^Winter class/ })).toHaveCount(0);
  expect(critical(changes)).toHaveLength(1);
});

test('INV-10 a script does not press Archive, and Enter on the button is a press', async ({ page }) => {
  await signIn(page, 'anyManager');
  const changes = changesOf(page);
  await page.goto('/centre/batches');
  await page.getByRole('row', { name: /^Rainy class/ }).click();
  await page.getByRole('button', { name: 'Archive Rainy class' }).click();
  const box = page.getByRole('dialog', { name: 'Archive Rainy class?' });
  const archive = box.getByRole('button', { name: 'Archive Rainy class' });
  await archive.evaluate((button: HTMLButtonElement) => button.click());
  await expect(box.getByRole('alert')).toContainText('Something broke here');
  expect(changes).toEqual([]);
  // The answer stands in, so that the batch stays for the other tests.
  await page.route('**/archive', (route) => route.abort());
  await archive.press('Enter');
  await expect.poll(() => critical(changes)).toHaveLength(1);
});

for (const arrives of [false, true])
  test(`INV-10 the network is cut at the press of Archive, ${arrives ? 'after' : 'before'} it arrived: the page tells the truth, and sends nothing twice`, async ({
    page,
    context,
  }) => {
    await signIn(page, 'manager');
    const changes = changesOf(page);
    const name = arrives ? 'Dusk class' : 'Dawn class';
    const row = page.getByRole('row', { name: new RegExp(`^${name}`) });
    await page.goto('/centre/batches');
    await row.click();
    await page.getByRole('button', { name: `Archive ${name}` }).click();
    const box = page.getByRole('dialog', { name: `Archive ${name}?` });
    await page.route('**/archive', async (route) => {
      if (arrives) await route.fetch();
      await context.setOffline(true);
      await route.abort();
    });
    await box.getByRole('button', { name: `Archive ${name}` }).click();
    await expect(box.getByText('We lost the connection. We are looking whether it was done.')).toBeVisible();
    await expect(page.getByText('is archived.')).toHaveCount(0);
    await expect(page.getByText('It was not done.')).toHaveCount(0);
    await context.setOffline(false);
    if (arrives) {
      await expect(page.getByText('Dusk class is archived. Its visits stay.')).toBeVisible({ timeout: 15_000 });
      await expect(box).toBeHidden();
      await expect(row).toHaveCount(0);
    } else {
      await expect(box.getByText('It was not done. Press the button again if you still want it.')).toBeVisible({
        timeout: 15_000,
      });
      await box.getByRole('button', { name: 'Keep Dawn class' }).click();
      await expect(row).toBeVisible();
      await expect(page.getByRole('button', { name: 'Archive Dawn class' })).toBeFocused();
    }
    expect(critical(changes)).toHaveLength(1);
  });

test('a batch with open assignments says how many to close first', async ({ page }) => {
  await signIn(page, 'anyManager');
  await page.goto('/centre/batches');
  // No chapter sets visits yet, so the answer is the one that the API gives for two.
  const details = { assignments: [{ id: '1' }, { id: '2' }] };
  const json = { code: 'HAS_OPEN_WORK', message: '', retry: 'no', requestId: 'x', details };
  await page.route('**/archive', (route) => route.fulfill({ status: 409, json }));
  await page.getByRole('row', { name: /^Rainy class/ }).click();
  await page.getByRole('button', { name: 'Archive Rainy class' }).click();
  const box = page.getByRole('dialog');
  await box.getByRole('button', { name: 'Archive Rainy class' }).click();
  await expect(box.getByRole('alert')).toHaveText('Close 2 assignments first');
});

test('Activity: what the Copilot did carries its name, and a kind that is not known yet is still a line', async ({
  page,
}) => {
  await signIn(page, 'anyManager');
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
  // Neither a press beside it nor Esc loses the code.
  await page.mouse.click(5, 5);
  await page.keyboard.press('Escape');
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

/** Opens the question about one person, from the menu of their row. */
async function askAbout(page: Page, name: string, what: string) {
  await page.goto('/centre/people');
  await page.getByLabel('Search people').fill(name);
  // The head of the list, and this person.
  await expect(page.getByRole('row')).toHaveCount(2);
  await page.getByRole('button', { name: `More for ${name}` }).click();
  await page.getByRole('menuitem', { name: what }).click();
  return page.getByRole('dialog');
}
const REMOVE = 'Remove, and hand over their work';

for (const arrives of [false, true])
  test(`INV-10 the network is cut at the press of Remove, ${arrives ? 'after' : 'before'} it arrived: the page tells the truth, and sends nothing twice`, async ({
    page,
    context,
  }) => {
    await signIn(page, 'manager');
    const changes = changesOf(page);
    const [name, first] = arrives ? ['Suresh Nene', 'Suresh'] : ['Geeta Sathe', 'Geeta'];
    const box = await askAbout(page, name, 'Remove');
    await page.route('**/people/*/remove', async (route) => {
      if (arrives) await route.fetch();
      await context.setOffline(true);
      await route.abort();
    });
    await box.getByRole('button', { name: `Remove ${first}` }).click();
    await expect(box.getByText('We lost the connection. We are looking whether it was done.')).toBeVisible();
    // While nobody can know, nothing is claimed.
    await expect(page.getByText('is removed.')).toHaveCount(0);
    await expect(page.getByText('It was not done.')).toHaveCount(0);
    await context.setOffline(false);
    if (arrives) {
      await expect(page.getByText('Suresh Nene is removed.')).toBeVisible({ timeout: 15_000 });
      await expect(box).toBeHidden();
      await expect(page.getByText('Nobody found')).toBeVisible();
    } else {
      await expect(box.getByText('It was not done. Press the button again if you still want it.')).toBeVisible({
        timeout: 15_000,
      });
      await expect(box).toBeVisible();
    }
    expect(critical(changes)).toHaveLength(1);
    if (arrives) return;
    // And then it works, with a new press and a new code.
    await page.unroute('**/people/*/remove');
    await box.getByRole('button', { name: `Remove ${first}` }).click();
    await expect(page.getByText('Geeta Sathe is removed.')).toBeVisible();
    expect(critical(changes)).toHaveLength(2);
  });

test('INV-10 the network is cut at the press of "Change what Anil does", before it arrived: it is not said to be done', async ({
  page,
  context,
}) => {
  await signIn(page, 'manager');
  const changes = changesOf(page);
  const box = await askAbout(page, 'Anil Pednekar', 'Change what they do');
  await box.getByRole('checkbox', { name: 'Care supervisor' }).check();
  await page.route('**/people/*/roles', async (route) => {
    await context.setOffline(true);
    await route.abort();
  });
  await box.getByRole('button', { name: 'Change what Anil does' }).click();
  await expect(box.getByText('We lost the connection. We are looking whether it was done.')).toBeVisible();
  await context.setOffline(false);
  await expect(box.getByText('It was not done. Press the button again if you still want it.')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByText('What Anil does is changed')).toHaveCount(0);
  expect(critical(changes)).toHaveLength(1);
});

test('INV-10 a call that arrives between the two questions: the first "no" is not believed, and it ends as done', async ({
  page,
}) => {
  await signIn(page, 'manager');
  const box = await askAbout(page, 'Hari Gokhale', 'Remove');
  let late: Route | undefined;
  let questions = 0;
  await page.route('**/people/*/remove', async (route) => {
    late = route;
    await route.abort();
  });
  await page.route(/\/api\/v1\/people\/[\w-]+$/, async (route) => {
    questions += 1;
    const answer = await route.fetch();
    // The first answer is still "no". The call itself comes through before the page asks again.
    if (questions === 1) expect((await late?.fetch())?.status()).toBe(200);
    await route.fulfill({ response: answer });
  });
  await box.getByRole('button', { name: 'Remove Hari' }).click();
  await expect(page.getByText('Hari Gokhale is removed.')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('It was not done.')).toHaveCount(0);
  expect(questions).toBe(2);
});

test('INV-10 no code could be had: nothing was sent, and the page says that nothing was changed', async ({ page }) => {
  await signIn(page, 'anyManager');
  const changes = changesOf(page);
  const box = await askAbout(page, 'Tara Mane', 'Remove');
  await page.route('**/confirmations', (route) => route.abort());
  await box.getByRole('button', { name: 'Remove Tara' }).click();
  await expect(box.getByText('We can’t reach CareSim. Nothing was changed.')).toBeVisible();
  expect(changes).toEqual(['POST /confirmations']);
  await box.getByRole('button', { name: 'Keep Tara' }).click();
  await expect(page.getByRole('row', { name: /^Tara Mane/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'More for Tara Mane' })).toBeFocused();
});

test('INV-10 one press is enough, two do it once, and a script does not press', async ({ page }) => {
  await signIn(page, 'anyManager');
  const changes = changesOf(page);
  const box = await askAbout(page, 'Tara Mane', 'Change what they do');
  const change = box.getByRole('button', { name: 'Change what Tara does' });
  await box.getByRole('checkbox', { name: 'Care supervisor' }).check();
  await change.evaluate((button: HTMLButtonElement) => button.click());
  await expect(box.getByRole('alert')).toContainText('Something broke here');
  expect(changes).toEqual([]);
  await change.dblclick();
  await expect(page.getByText('What Tara does is changed: Content reviewer, Care supervisor.')).toBeVisible();
  expect(critical(changes)).toHaveLength(1);
  await expect(page.getByRole('row', { name: /^Tara Mane/ })).toContainText('Content reviewer, Care supervisor');
});

test('an invitation whose answer is lost: the page says what is true, and nobody is invited twice', async ({
  page,
  context,
}) => {
  await signIn(page, 'anyManager');
  await page.goto('/centre/people/invite');
  await page.getByLabel('Batch', { exact: true }).selectOption('Rainy class');
  await names(page).fill('Prakash Lele\nMohan Lele');
  const sent: { id: string }[][] = [];
  let arrives = false;
  await page.route('**/api/v1/people', async (route) => {
    sent.push(route.request().postDataJSON().people);
    if (arrives) await route.fetch();
    await context.setOffline(true);
    await route.abort();
  });
  const send = page.getByRole('button', { name: 'Invite 2 trainees' });
  await send.click();
  await expect(page.getByText('We lost the connection.')).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText('It was not done.')).toBeVisible({ timeout: 15_000 });
  arrives = true;
  await send.click();
  await expect(page.getByText('We lost the connection.')).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByRole('heading', { name: 'They are invited, but their codes did not arrive' })).toBeVisible({
    timeout: 15_000,
  });
  // The same people have the same IDs, so even a first call that arrives late invites nobody twice.
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
  const { items } = await (await page.request.get('/api/v1/people?q=Lele')).json();
  expect(items).toHaveLength(2);
});

test('a trainer who is alone with a batch: first somebody takes it over', async ({ page }) => {
  await signIn(page, 'anyManager');
  const box = await askAbout(page, 'Vikram Shinde', REMOVE);
  await box.getByRole('button', { name: 'Remove Vikram' }).click();
  await expect(box.locator('.wrong')).toHaveText('Choose who takes over Morning class.');
  // Somebody who has not accepted yet cannot.
  await expect(box.getByRole('option', { name: 'Rajesh Kale' })).toHaveCount(0);
  await box.getByLabel('Who takes over their batches?').selectOption('Omkar Jadhav');
  await box.getByRole('button', { name: 'Remove Vikram' }).click();
  await expect(page.getByText('Vikram Shinde is removed.')).toBeVisible();
  await page.goto('/centre/batches');
  await expect(page.getByRole('row', { name: /^Morning class/ })).toContainText('Omkar Jadhav');
});

test('the last manager stays, and somebody with an ID does not become staff', async ({ page }) => {
  await signIn(page, 'onlyManager');
  let box = await askAbout(page, 'Smita Patil', 'Remove');
  await box.getByRole('button', { name: 'Remove Smita' }).click();
  await expect(box.getByRole('alert')).toHaveText('Name another manager first');
  box = await askAbout(page, 'Smita Patil', 'Change what they do');
  await box.getByRole('checkbox', { name: 'Centre manager' }).uncheck();
  await box.getByRole('button', { name: 'Change what Smita does' }).click();
  await expect(box.getByText('Choose at least one.')).toBeVisible();
  await box.getByRole('checkbox', { name: 'Trainer' }).check();
  await box.getByRole('button', { name: 'Change what Smita does' }).click();
  await expect(box.getByText('Name another manager first')).toBeVisible();
  box = await askAbout(page, 'Rekha Shaikh', 'Change what they do');
  await box.getByRole('checkbox', { name: 'Trainer' }).check();
  await box.getByRole('button', { name: 'Change what Rekha does' }).click();
  await expect(box.getByText('Rekha has an ID, so invite them again with their email.')).toBeVisible();
});

test('two managers change what one person does: the second sees it, chooses, and presses again', async ({
  browser,
}) => {
  const { sameer, ila } = await twoManagers(browser, '/centre/people');
  const boxes = [];
  for (const page of [sameer, ila]) boxes.push(await askAbout(page, 'Anil Pednekar', 'Change what they do'));
  const [mine, hers] = boxes;
  if (!mine || !hers) throw new Error('Two boxes were opened');
  await hers.getByRole('checkbox', { name: 'Trainer' }).check();
  await hers.getByRole('button', { name: 'Change what Anil does' }).click();
  await expect(ila.getByText('What Anil does is changed: Content reviewer, Trainer.')).toBeVisible();
  await mine.getByRole('checkbox', { name: 'Assessor' }).check();
  await mine.getByRole('button', { name: 'Change what Anil does' }).click();
  await expect(mine.getByRole('heading', { name: 'Ila Rane saved this first' })).toBeVisible();
  await expect(mine.getByRole('radio', { name: 'Yours: Content reviewer, Assessor' })).toBeChecked();
  await mine.getByRole('radio', { name: 'Theirs: Content reviewer, Trainer' }).check();
  await expect(mine.getByRole('checkbox', { name: 'Trainer' })).toBeChecked();
  await expect(mine.getByRole('checkbox', { name: 'Assessor' })).not.toBeChecked();
  await mine.getByRole('radio', { name: 'Yours: Content reviewer, Assessor' }).check();
  await mine.getByRole('button', { name: 'Change what Anil does' }).click();
  await expect(sameer.getByText('What Anil does is changed: Content reviewer, Assessor.')).toBeVisible();
  for (const page of [sameer, ila]) await page.context().close();
});

test('a name is corrected: a mistake is said, the list and the search know it, and Activity shows both', async ({
  page,
}) => {
  await signIn(page, 'anyManager');
  const changes = changesOf(page);
  const box = await askAbout(page, 'Savita Kalle', 'Correct the name');
  await expect(box.getByRole('heading', { name: 'Correct Savita’s name' })).toBeVisible();
  await expect(box).toContainText('Everyone at this centre sees the new name, also on finished visits.');
  const name = box.getByLabel('Name');
  const save = box.getByRole('button', { name: 'Save' });
  for (const [typed, wrong] of [
    ['  ', 'Write a name.'],
    ['Savita 2', 'A name has no numbers in it.'],
    ['savita@example.org', 'This is an email address, not a name.'],
  ] as const) {
    await name.fill(typed);
    await save.click();
    await expect(box.locator('.wrong')).toHaveText(wrong);
  }
  await box.getByRole('button', { name: 'Leave it as it is' }).click();
  await expect(page.getByRole('button', { name: 'More for Savita Kalle' })).toBeFocused();
  // Saving the same name changes nothing, and nothing is said to be changed.
  await askAbout(page, 'Savita Kalle', 'Correct the name');
  await save.click();
  await expect(box).toBeHidden();
  await expect(page.getByText('The name is now')).toHaveCount(0);
  expect(changes).toEqual([]);

  await askAbout(page, 'Savita Kalle', 'Correct the name');
  await name.fill(' सविता  काळे ');
  await save.dblclick();
  await expect(page.getByText('The name is now सविता काळे.')).toBeVisible();
  await expect(box).toBeHidden();
  expect(changes).toHaveLength(1);
  await page.getByLabel('Search people').fill('Savita Kale');
  await expect(page.getByRole('row', { name: /^सविता काळे/ })).toContainText('Trainee, North class');
  await page.goto('/centre/activity');
  await page.getByRole('row', { name: /Corrected the name of सविता काळे/ }).click();
  await expect(page.locator('.table-below')).toHaveText('NameBefore Savita KalleAfter सविता काळे');
  await expect(page.getByRole('row', { name: /Signed in/ })).toHaveCount(0);
});

test('two managers correct one name: the second sees both, chooses, and saves again', async ({ browser }) => {
  const { sameer, ila } = await twoManagers(browser, '/centre/people');
  const mine = await askAbout(sameer, 'Mohini Gore', 'Correct the name');
  const hers = await askAbout(ila, 'Mohini Gore', 'Correct the name');
  await hers.getByLabel('Name').fill('Mohini Ghore');
  await hers.getByRole('button', { name: 'Save' }).click();
  await expect(ila.getByText('The name is now Mohini Ghore.')).toBeVisible();
  await mine.getByLabel('Name').fill('Mohini More');
  await mine.getByRole('button', { name: 'Save' }).click();
  await expect(mine.getByRole('heading', { name: 'Ila Rane saved this first' })).toBeVisible();
  await expect(mine.getByRole('radio', { name: 'Yours: Mohini More' })).toBeChecked();
  await mine.getByRole('radio', { name: 'Theirs: Mohini Ghore' }).check();
  await expect(mine.getByLabel('Name', { exact: true })).toHaveValue('Mohini Ghore');
  await mine.getByRole('radio', { name: 'Yours: Mohini More' }).check();
  await mine.getByRole('button', { name: 'Save' }).click();
  await expect(sameer.getByText('The name is now Mohini More.')).toBeVisible();
  for (const page of [sameer, ila]) await page.context().close();
});

const MOVE = 'Move to another batch';
const row = (page: Page, name: string) => page.getByRole('row', { name: new RegExp(`^${name}`) });
/** The batches that were really saved, by the last digit of their IDs. Other tests change them too, so a call may be
 * refused as too old and sent again. */
const [NORTH, SOUTH] = ['7', '8'];
function savedIn(page: Page): string[] {
  const seen: string[] = [];
  page.on('response', (response) => {
    if (response.request().method() === 'PATCH' && response.ok()) seen.push(response.url().slice(-1));
  });
  return seen;
}

test('a trainee is moved: first into the new batch, then out of the old one. Staff are not moved', async ({ page }) => {
  await signIn(page, 'anyManager');
  const changes = changesOf(page);
  const saved = savedIn(page);
  const box = await askAbout(page, 'Nitin Salvi', MOVE);
  await expect(box.getByRole('heading', { name: 'Move Nitin to another batch' })).toBeVisible();
  await expect(box).toContainText('Now in North class.');
  await expect(box).toContainText('Their finished visits stay with them.');
  await expect(box.getByRole('option', { name: 'North class' })).toHaveCount(0);
  await box.getByRole('button', { name: 'Move Nitin' }).click();
  await expect(box.locator('.wrong')).toHaveText('Choose a batch first.');
  expect(changes).toEqual([]);
  await box.getByLabel('Batch').selectOption('South class');
  await box.getByRole('button', { name: 'Move Nitin' }).dblclick();
  await expect(page.getByText('Nitin is now in South class.')).toBeVisible();
  await expect(row(page, 'Nitin Salvi')).toContainText('Trainee, South class');
  await expect(page.getByRole('button', { name: 'More for Nitin Salvi' })).toBeFocused();
  expect(saved).toEqual([SOUTH, NORTH]);

  await page.getByLabel('Search people').fill('Tara Mane');
  await page.getByRole('button', { name: 'More for Tara Mane' }).click();
  await expect(page.getByRole('menuitem', { name: 'Correct the name' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: MOVE })).toHaveCount(0);
});

test('the network is cut between the two calls of a move: in both batches, and one press takes them out of the old one', async ({
  page,
  context,
}) => {
  await signIn(page, 'manager');
  const saved = savedIn(page);
  const box = await askAbout(page, 'Vinod Tupe', MOVE);
  await page.route('**/api/v1/batches/*', async (route) => {
    if (route.request().method() === 'GET') return route.continue();
    const response = await route.fetch();
    if (response.ok()) await context.setOffline(true);
    await route.fulfill({ response });
  });
  await box.getByLabel('Batch').selectOption('South class');
  await box.getByRole('button', { name: 'Move Vinod' }).click();
  await expect(box.getByRole('alert')).toHaveText('Vinod is now in both batches.');
  await expect(box).toContainText('Now in North class, South class.');
  await expect(box.getByRole('button', { name: 'Move Vinod' })).toHaveCount(0);
  expect(saved).toEqual([SOUTH]);
  // Still without a connection: nothing else is claimed.
  const out = box.getByRole('button', { name: 'Take them out of North class' });
  await out.click();
  await expect(box.getByRole('alert')).toContainText('Vinod is now in both batches.');
  await expect(box.getByRole('alert')).toContainText('We can’t reach CareSim.');
  await context.setOffline(false);
  await page.unroute('**/api/v1/batches/*');
  // This time the call itself gets lost. The page looks, and says that it was not done.
  await page.route('**/api/v1/batches/*', (route) =>
    route.request().method() === 'GET' ? route.continue() : route.abort(),
  );
  await out.click();
  await expect(box.getByRole('alert')).toHaveText(
    'Vinod is now in both batches.It was not done. Press the button again if you still want it.',
  );
  await page.unroute('**/api/v1/batches/*');
  await out.click();
  await expect(page.getByText('Vinod is now in South class.')).toBeVisible();
  await expect(row(page, 'Vinod Tupe')).toContainText('Trainee, South class');
  await expect(row(page, 'Vinod Tupe')).not.toContainText('North class');
  expect(saved).toEqual([SOUTH, NORTH]);
});

test('the answer of the second call is lost: the page looks what happened, and says that', async ({
  page,
  context,
}) => {
  await signIn(page, 'manager');
  const saved = savedIn(page);
  const box = await askAbout(page, 'Kiran Lad', MOVE);
  await page.route('**/api/v1/batches/*', async (route) => {
    const { method, url } = { method: route.request().method(), url: route.request().url() };
    if (method === 'GET' || !url.endsWith(NORTH)) return route.continue();
    const response = await route.fetch();
    if (!response.ok()) return route.fulfill({ response });
    await context.setOffline(true);
    await route.abort();
  });
  await box.getByLabel('Batch').selectOption('South class');
  await box.getByRole('button', { name: 'Move Kiran' }).click();
  await expect(box.getByText('We lost the connection. We are looking whether it was done.')).toBeVisible();
  await expect(page.getByText('is now in')).toHaveCount(0);
  await context.setOffline(false);
  await expect(page.getByText('Kiran is now in South class.')).toBeVisible({ timeout: 15_000 });
  await expect(row(page, 'Kiran Lad')).toContainText('Trainee, South class');
  await expect(row(page, 'Kiran Lad')).not.toContainText('North class');
  // The other one was lost on its way back, and not sent again.
  expect(saved).toEqual([SOUTH]);
});

test('while a move is on its way its fields stay, and a box that is opened meanwhile is left alone', async ({
  page,
}) => {
  await signIn(page, 'anyManager');
  const box = await askAbout(page, 'Usha Rege', MOVE);
  // Nothing is changed: both answers are made up here, and the first one waits.
  let answer = () => {};
  const waits = new Promise<void>((go) => {
    answer = go;
  });
  await page.route('**/api/v1/batches/*', async (route) => {
    if (route.request().method() === 'GET') return route.continue();
    await waits;
    await route.fulfill({ json: {} });
  });
  const [leaves, to] = [box.getByLabel('Which batch do they leave?'), box.getByLabel('Which batch do they join?')];
  await leaves.selectOption('North class');
  await to.selectOption('South class');
  await box.getByRole('button', { name: 'Move Usha' }).click();
  await expect(box.getByText('This is on its way.')).toBeVisible();
  await leaves.selectOption('East class');
  await to.selectOption('Rainy class');
  await expect(leaves.locator('option:checked')).toHaveText('North class');
  await expect(to.locator('option:checked')).toHaveText('South class');
  await page.keyboard.press('Escape');
  await expect(box).toBeHidden();
  await page.getByRole('button', { name: 'More for Usha Rege' }).click();
  await page.getByRole('menuitem', { name: 'Correct the name' }).click();
  await box.getByLabel('Name').fill('Usha R');
  answer();
  await expect(page.getByText('Usha is now in South class.')).toBeAttached();
  await expect(box.getByLabel('Name')).toHaveValue('Usha R');
});

test('somebody in two batches: which one they leave is asked. Somebody in none comes into one', async ({ page }) => {
  await signIn(page, 'manager');
  let box = await askAbout(page, 'Jyoti Bane', MOVE);
  await expect(box).toContainText('Now in East class, North class.');
  await box.getByLabel('Which batch do they join?').selectOption('North class');
  await box.getByRole('button', { name: 'Move Jyoti' }).click();
  await expect(box.locator('.wrong')).toHaveText('Choose a batch first.');
  // They are in North already, so they only leave East.
  await box.getByLabel('Which batch do they leave?').selectOption('East class');
  await box.getByRole('button', { name: 'Move Jyoti' }).click();
  await expect(page.getByText('Jyoti is now in North class.')).toBeVisible();
  await expect(row(page, 'Jyoti Bane')).toContainText('Trainee, North class');
  await expect(row(page, 'Jyoti Bane')).not.toContainText('East class');
  box = await askAbout(page, 'Datta Wagh', MOVE);
  await expect(box).toContainText('Now in no batch.');
  // Only one field, so it needs no question.
  await box.getByLabel('Batch', { exact: true }).selectOption('East class');
  await box.getByRole('button', { name: 'Move Datta' }).click();
  await expect(row(page, 'Datta Wagh')).toContainText('Trainee, East class');
});

test('a manager who removes themselves is told that it is them, and is out of these pages at once', async ({
  page,
}) => {
  await signIn(page, 'leavingManager');
  const box = await askAbout(page, 'Gauri Dixit', 'Remove');
  await expect(box).toContainText('This is you. You leave this centre at once');
  await box.getByRole('button', { name: 'Remove Gauri' }).click();
  await expect(page.getByText('This page belongs to centre managers')).toBeVisible();
  await expect(page.getByRole('link', { name: 'People' })).toHaveCount(0);
});

test('on a phone, long names and emails break, and the button of each row stays in reach', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await signIn(page, 'anyManager');
  await page.route('**/api/v1/people?*', async (route) => {
    const answer = await (await route.fetch()).json();
    Object.assign(answer.items[0], {
      name: 'Savitribai Chandrashekhar Deshpande-Kulkarni',
      email: 'savitribai.deshpande.kulkarni@shaktitraining.example.org',
    });
    await route.fulfill({ json: answer });
  });
  await page.goto('/centre/people');
  await page.getByText('savitribai.deshpande').waitFor();
  const scroll = await page.locator('.scroll').evaluate((box) => box.scrollWidth - box.clientWidth);
  expect(scroll).toBe(0);
  for (const more of (await page.getByRole('button', { name: /^More for/ }).all()).slice(0, 3)) {
    const at = await more.boundingBox();
    expect((at?.x ?? 999) + (at?.width ?? 0)).toBeLessThanOrEqual(360);
  }
});

test('the link in a row can be read under the pointer too, in the evening', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await signIn(page, 'anyManager');
  await page.goto('/centre/batches');
  const open = page.getByRole('link', { name: 'Open Batch 2' });
  await open.hover();
  const [link, text] = await open.evaluate((one) => [one, document.body].map((e) => getComputedStyle(e).color));
  expect(link).toBe(text);
});
