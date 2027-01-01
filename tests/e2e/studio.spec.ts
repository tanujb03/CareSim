import { expect, test } from '@playwright/test';
import { copyScenario, untickAll } from './pages.ts';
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

test('a link out of the studio waits for the last words, and does not leave a clash behind', async ({
  page,
  browser,
}) => {
  await copyScenario(page, 'Left too early');
  const draft = page.url();
  const ageNow = async () => {
    const { content } = await (
      await page.request.get(`/api/v1${new URL(draft).pathname.replace(/\/people$/, '')}`)
    ).json();
    return content.characters[0].age;
  };
  await page.getByLabel('Age').fill('80');
  await page.getByRole('link', { name: 'Messages' }).click();
  await page.waitForURL(/\/messages$/);
  expect(await ageNow()).toBe(80);

  await page.goto(draft);
  await expect(page.getByLabel('Age')).toHaveValue('80');
  const other = await (await browser.newContext()).newPage();
  await signIn(other, 'both');
  await other.goto(draft);
  await other.getByLabel('Age').fill('70');
  await expect(other.getByText('Saved just now')).toBeVisible();
  await other.close();
  await page.getByLabel('Age').fill('81');
  await page.getByRole('link', { name: 'Messages' }).click();
  await expect(page.getByRole('heading', { name: /saved this first$/ })).toBeVisible();
  await expect(page).toHaveURL(draft);
  // What is written after that is what "Yours" means.
  await page.getByLabel('Age').fill('82');
  await page.getByLabel('Yours: 82').click();
  await page.getByRole('link', { name: 'Messages' }).click();
  await page.waitForURL(/\/messages$/);
  expect(await ageNow()).toBe(82);
});

test('words written just before another part is opened stay, also when that part has to load the whole page', async ({
  page,
}) => {
  await copyScenario(page, 'Opened anew');
  // Next.js then opens the address as a new page: when a server is restarted, or a connection breaks.
  await page.route('**/check?_rsc=*', (route) => route.abort());
  await page.route('**/api/v1/scenarios/*/versions/1', async (route) => {
    // A slow save, which a new page would cut off.
    if (route.request().method() === 'PUT') await new Promise((done) => setTimeout(done, 400));
    await route.continue().catch(() => {});
  });
  await page.getByLabel('Words that give it away, English').fill('');
  await page.getByRole('link', { name: 'Check', exact: true }).click();
  await expect(page.getByText('A secret has no words that give it away').first()).toBeVisible();
});

test('the browser’s "Back" leaves at once, and unsaved words stand there again on return', async ({ page }) => {
  await copyScenario(page, 'Gone back');
  const draft = page.url();
  await page.route('**/api/v1/scenarios/*/versions/1', (route) =>
    route.request().method() === 'PUT' ? route.abort() : route.continue(),
  );
  await page.getByLabel('Age').fill('83');
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Scenarios', level: 1 })).toBeVisible();
  await page.goForward();
  await expect(page).toHaveURL(draft);
  await expect(page.getByLabel('Age')).toHaveValue('83');
  await expect(page.getByRole('alert').getByText('Not saved yet. Keep this page open.')).toBeVisible();
  // It was read that nothing can be saved, so a second press of a link goes.
  await page.getByRole('link', { name: 'Messages' }).click();
  await page.waitForURL(/\/messages$/);
});

test('whoever makes version 2 of a colleague’s scenario can send it or throw it away', async ({ page, browser }) => {
  await signIn(page, 'writer');
  await page.goto('/scenarios');
  await page.getByRole('link', { name: 'Open The extra tablet' }).click();
  await page.getByRole('button', { name: 'Make version 2' }).click();
  await page.waitForURL(/\/versions\/2\/people$/);
  await expect(page.getByRole('button', { name: 'Send for review' })).toBeVisible();

  // Whoever began the scenario did not write this one.
  const colleague = await (await browser.newContext()).newPage();
  await signIn(colleague, 'trainer');
  await colleague.goto(page.url());
  await expect(colleague.getByRole('heading', { name: 'The extra tablet', level: 1 })).toBeVisible();
  await expect(colleague.getByRole('button', { name: 'Send for review' })).toHaveCount(0);
  await colleague.close();

  await page.goto('/scenarios');
  await page.getByRole('button', { name: 'More for The extra tablet' }).click();
  await page.getByRole('menuitem', { name: 'Throw away the draft' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Throw it away' }).click();
  await expect(page.getByRole('row', { name: /The extra tablet/ })).not.toContainText('Draft');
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
  // The same when a secret is opened by mistake.
  await page.getByRole('radio', { name: 'Open' }).check();
  await expect(page.getByLabel('Opens when they')).toHaveCount(0);
  await page.getByRole('radio', { name: 'Secret' }).check();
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
  await row.getByRole('button').click();
  await page.getByRole('button', { name: 'Remove this goal' }).click();
  await expect(page.getByText('The goal is removed.')).toBeVisible();
  await expect(row).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).press('Enter');
  await expect(row).toContainText('2 things can show it');
});

test('five planted mistakes: each is found while somebody writes, and its link leads to the field that mends it', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await copyScenario(page, 'With five mistakes');
  const tab = (name: string) => page.getByRole('link', { name, exact: true }).click();
  const finding = (title: string | RegExp) => page.locator('.finding').filter({ hasText: title });
  await tab('Check');
  await expect(page.getByRole('heading', { name: /^Nothing is broken\. [\d,]+ situations walked$/ })).toBeVisible();

  // 1 and 2: a secret without words that give it away, and one that nothing opens.
  await tab('People and secrets');
  const gives = page.getByLabel('Words that give it away, English');
  const terms = await gives.inputValue();
  await gives.fill('');
  await gives.blur();
  const drop = page.getByRole('button', { name: 'Remove this way' });
  while ((await drop.count()) > 0) await drop.first().click();
  // 3: the secret stands in what the trainee reads before the door. 4: Marathi has no line for one moment.
  await tab('Words');
  await page.getByRole('button', { name: /^Willing, Marathi:/ }).click();
  // The focus goes to the heading first. A test types faster than that, and nobody else.
  await expect(page.locator('h2:focus')).toBeVisible();
  await page.getByRole('textbox', { name: 'Prepared line' }).fill('');
  // 5: nothing shows a goal.
  await tab('Goals');
  const shows = page.getByRole('group', { name: 'A trainee shows this when they…' });
  await expect(shows.getByRole('checkbox').first()).toBeChecked();
  await untickAll(page);

  await tab('Check');
  await expect(page.getByRole('heading', { name: /^\d things stop this from being published$/ })).toBeVisible();
  // The copy has a name of its own in English only, so Hindi is missing a line too.
  await expect(finding('Hindi is missing a line')).toBeVisible();

  await finding('Nothing can show the goal “').getByRole('link', { name: 'Open goals' }).click();
  await expect(page.locator('h2:focus')).toBeVisible();
  await shows.getByRole('checkbox').first().check();
  await tab('Check');
  await expect(finding('Nothing can show the goal “')).toHaveCount(0);

  await expect(finding('Marathi is missing 2 lines')).toBeVisible();
  for (const [field, words] of [
    ['Prepared line', 'ठीक आहे… सावकाश.'],
    ['Name of the visit', 'आंघोळ नको'],
  ] as const) {
    await finding('Marathi is missing').getByRole('link', { name: 'Open words' }).click();
    await expect(page.getByRole('textbox', { name: field })).toBeFocused();
    await page.keyboard.type(words);
    await tab('Check');
  }
  await expect(finding('Marathi is missing')).toHaveCount(0);

  await finding('A secret has no words that give it away').getByRole('link', { name: 'Fix it' }).click();
  await expect(gives).toBeFocused();
  await page.keyboard.type(terms);
  await tab('Check');
  await expect(finding('A secret has no words')).toHaveCount(0);

  await finding('A secret can never come out').getByRole('link', { name: 'Fix it' }).click();
  await expect(page.locator('select:focus')).toBeVisible();
  await page.locator('select:focus').selectOption({ label: 'acknowledge the feeling' });
  await tab('Check');
  await expect(finding('A secret can never come out')).toHaveCount(0);

  await tab('Words');
  await page.getByLabel('Which words').selectOption('About the visit');
  await page.getByRole('button', { name: /^What the trainee reads before the door, English:/ }).click();
  const briefing = page.getByRole('textbox', { name: 'What the trainee reads before the door' });
  const before = await briefing.inputValue();
  await briefing.fill(`${before} ${terms.split(',')[0]}`);
  await tab('Check');
  const early = finding('These words give a secret away too early').filter({ hasText: 'reads before the door' });
  await early.getByRole('link', { name: 'Open words' }).click();
  await expect(briefing).toBeFocused();
  await briefing.fill(before);
  await tab('Check');
  await expect(page.getByText(/^Walked all [\d,]+ situations/)).toBeVisible();
  await expect(early).toHaveCount(0);

  // The other way to that secret now makes trust grow too fast, and the steps show it.
  const again = finding('A trainee can win by saying the same thing again and again');
  await again.getByRole('button', { name: 'Watch it happen' }).click();
  await expect(page.getByRole('heading', { name: 'Watch it happen' })).toBeFocused();
  await page.getByRole('button', { name: 'Play the 3 steps' }).click();
  await expect(page.getByText('It begins in “')).toBeVisible();
  await expect(page.getByText('Step 1 of 3: acknowledge the feeling')).toBeVisible();
  await expect(page.getByText('Step 3 of 3: acknowledge the feeling. Trust 9 of 10.')).toBeVisible();
});

test('a scenario with a fault is not sent, and one without is', async ({ page }) => {
  await copyScenario(page, 'Sent for review');
  await page.getByRole('link', { name: 'Goals', exact: true }).click();
  const shows = page.getByRole('group', { name: 'A trainee shows this when they…' });
  const ticked = shows.getByRole('checkbox', { checked: true });
  await expect(ticked).toHaveCount(2);
  const names = await ticked.evaluateAll((all) => all.map((one) => one.closest('label')?.textContent ?? ''));
  await untickAll(page);
  await page.getByRole('button', { name: 'Send for review' }).click();
  await page.getByRole('button', { name: 'Send it' }).click();
  await expect(page.getByText('The scenario still has problems. Fix the marked ones first.')).toBeVisible();
  await expect(page).toHaveURL(/\/check$/);
  await page.getByRole('link', { name: 'Open goals' }).click();
  for (const name of names) await shows.getByLabel(name).check();
  await page.getByRole('button', { name: 'Send for review' }).click();
  await page.getByLabel('What should the reviewer look at?').fill('Please check the ending.');
  await page.getByRole('button', { name: 'Send it' }).click();
  await expect(page.getByText('Sent. A content reviewer looks at it now.')).toBeVisible();
  await expect(page.getByText('Version 1, in review.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send for review' })).toHaveCount(0);
});

test('the words that count as guessing a secret stand beside those that give it away, and are saved', async ({
  page,
}) => {
  await copyScenario(page, 'With words for a guess');
  const gives = page.getByLabel('Words that give it away, English');
  const guesses = page.getByLabel('Words that count as guessing it, English');
  await expect(guesses).not.toHaveValue('');
  const [broad, narrow] = [await gives.inputValue(), await guesses.inputValue()];
  expect(narrow).not.toBe(broad);
  await gives.fill(`${broad}, stumble`);
  await expect(page.getByText('Saved just now')).toBeVisible();
  await page.reload();
  await expect(gives).toHaveValue(`${broad}, stumble`);
  await expect(guesses).toHaveValue(narrow);
  await guesses.fill('');
  await expect(page.getByText('Leave this empty to use the words above').first()).toBeVisible();
  await expect(page.getByText('Saved just now')).toBeVisible();
  await page.reload();
  await expect(guesses).toHaveValue('');
  await expect(gives).toHaveValue(`${broad}, stumble`);
});
