import { type Browser, expect, type Page, test } from '@playwright/test';
import { copyScenario, openApproved, readyToApprove, sendForReview, setFor, tickLooks } from './pages.ts';
import { type Staff, signIn } from './people.ts';

// From the author to the reviewer, and to the trainees. The rules themselves are tested in apps/api.

const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const studioOf = (review: string) => review.replace(/^\/reviews\/(.+)\/(\d+)$/, '/scenarios/$1/versions/$2');
async function asOther(browser: Browser, who: Staff): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await signIn(page, who);
  return page;
}

test('a reviewer finds what waits, sends it back with a reason, and the author reads why', async ({
  page,
  browser,
}) => {
  const name = `Sent back ${Date.now()}`;
  await copyScenario(page, name);
  const address = await sendForReview(page, 'Please check the ending.');

  const reviewer = await asOther(browser, 'anyReviewer');
  await reviewer.goto('/');
  await reviewer.waitForURL('**/reviews');
  const place = reviewer.getByRole('link', { name: /^Waiting for you/ });
  const rows = reviewer.getByRole('link', { name: /^Decide on/ });
  await expect(reviewer.getByRole('navigation').getByRole('link', { name: 'Coverage' })).toBeVisible();
  await expect(rows.first()).toBeVisible();
  // Other tests send some too, so the page and the number beside its name are read in the same moment.
  await expect(async () => expect(await place.textContent()).toBe(`Waiting for you${await rows.count()}`)).toPass();
  await reviewer.getByRole('link', { name: `Decide on ${name}` }).click();
  await reviewer.waitForURL(`**${address}`);
  await expect(reviewer.getByText(/^By Writer \d\. “Please check the ending\.”$/)).toBeVisible();
  await expect(reviewer.getByText('This is the first version. Read all of it.')).toBeVisible();
  await expect(reviewer.getByText('Demonstration content, not clinically reviewed')).toBeVisible();
  await reviewer.getByRole('radio', { name: /^Send back to Writer/ }).check();
  await expect(reviewer.getByRole('group', { name: 'Before you approve' })).toHaveCount(0);
  await press(reviewer, 'Send version 1 back');
  await expect(reviewer.getByText('Say why in a few words.')).toBeVisible();
  await reviewer.getByLabel('Why', { exact: true }).fill('He gives in too soon.');
  await press(reviewer, 'Send version 1 back');
  await expect(reviewer.getByText(/^Version 1 is a draft again\./)).toBeFocused();

  await page.reload();
  await expect(page.getByText(/^Reviewer \d sent this back: “He gives in too soon\.”$/)).toBeVisible();
  await expect(page.getByLabel('Age')).toBeEnabled();
  await sendForReview(page);
  await reviewer.goto(address);
  await expect(reviewer.getByText(/^Reviewer \d sent it back: “He gives in too soon\.”$/)).toBeVisible();
});

test('a reviewer tries exactly this version, and comes back to a page where nothing is ticked', async ({ page }) => {
  await copyScenario(page, 'Tried by a reviewer');
  await page.getByLabel('Name', { exact: true }).fill('Mr. Bhosale');
  await expect(page.getByText('Saved just now')).toBeVisible();
  const address = await sendForReview(page);
  await signIn(page, 'anyReviewer');
  await readyToApprove(page, address);
  // Only its name is missing in the two other languages, so nobody can have read those, and no visit offers them.
  await expect(page.getByRole('checkbox', { name: /^Hindi/ })).toBeDisabled();
  const begun = page.waitForResponse((one) => one.url().endsWith('/api/v1/attempts') && one.ok());
  await press(page, 'Try it');
  const { kind } = (await begun).request().postDataJSON();
  expect(kind).toBe('preview');
  await page.waitForURL(/\/visit\/[\w-]+$/);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Bhosale');
  await press(page, 'Leave the visit');
  await press(page, 'Leave');
  await page.waitForURL(`**${address}`);
  await expect(page.getByLabel('Why', { exact: true })).toHaveValue('');
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(0);
  await press(page, 'Approve version 1');
  await expect(page.getByText('Tick each language that you have read.')).toBeVisible();
  await expect(page.getByText('Tick all four, or send it back and say why.')).toBeVisible();
});

test('INV-04 whoever wrote a part of it is told that somebody else must decide, and has no button for it', async ({
  page,
}) => {
  await copyScenario(page, 'Written and judged', 'writesAndReviews');
  const address = await sendForReview(page);
  await page.goto(address);
  await expect(page.getByText('You wrote this, so someone else must decide.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Approve|^Send version/ })).toHaveCount(0);
  // Somebody else's, they decide on.
  await copyScenario(page, 'Written by a colleague');
  const other = await sendForReview(page);
  await signIn(page, 'writesAndReviews');
  await page.goto(other);
  await expect(page.getByRole('button', { name: 'Approve version 1' })).toBeVisible();
});

test('INV-04 what was changed after a reviewer opened it is not approved, and has to be read again', async ({
  page,
  browser,
}) => {
  await copyScenario(page, 'Changed meanwhile');
  const address = await sendForReview(page);
  const reviewer = await asOther(browser, 'anyReviewer');
  await readyToApprove(reviewer, address);

  // In another tab it goes back, is changed, and is sent again.
  const second = await reviewer.context().newPage();
  await second.goto(address);
  await second.getByRole('radio', { name: /^Send back/ }).check();
  await second.getByLabel('Why', { exact: true }).fill('Make him older.');
  await press(second, 'Send version 1 back');
  await expect(second.getByText(/^Version 1 is a draft again\./)).toBeVisible();
  await second.close();
  await page.reload();
  await page.getByLabel('Age').fill('88');
  await expect(page.getByText('Saved just now')).toBeVisible();
  await sendForReview(page);

  await press(reviewer, 'Approve version 1');
  // The button that was pressed has gone. The sentence takes its place, and is on the screen.
  await expect(reviewer.getByText('Version 1 has changed since you opened it. Read it again.')).toBeFocused();
  await expect(reviewer.getByRole('checkbox', { checked: true })).toHaveCount(0);
  const { status } = await (await page.request.get(`/api/v1${studioOf(address)}`)).json();
  expect(status).toBe('in_review');
});

test('INV-04 a trainer publishes what was approved, and nothing on any page changes it afterwards', async ({
  page,
}) => {
  const name = `Published ${Date.now()}`;
  await openApproved(page, name);
  await expect(page.getByText(/^Approved by Reviewer \d today\. The checker found nothing wrong\.$/)).toBeVisible();
  await expect(page.getByText(/^Once it is published, this version can never be changed\./)).toBeVisible();
  await press(page, 'Publish version 1');
  await expect(page.getByText('Version 1 is published. You can set it now.')).toBeFocused();
  await expect(page.getByRole('button', { name: /^Publish/ })).toHaveCount(0);

  const address = new URL(page.url()).pathname;
  for (const part of ['people', 'words', 'goals', 'check']) {
    await page.goto(`${address}/${part}`);
    await expect(page.getByText('Version 1 is live and cannot be changed.')).toBeVisible();
    // What can be pressed only shows something, or makes another version.
    const field = 'main :is(input, textarea, select):enabled:not([data-control="studio.words.which"])';
    await expect(page.locator(field)).toHaveCount(0);
    const changing = page.locator('main [data-risk=change]:enabled:not([data-control="studio.newVersion"])');
    await expect(changing).toHaveCount(0);
    await expect(page.locator('main [data-risk=critical]')).toHaveCount(0);
  }
  await page.goto('/scenarios');
  await expect(page.getByRole('row', { name: new RegExp(name) })).toContainText('1');
  await page.getByRole('button', { name: `More for ${name}` }).click();
  await expect(page.getByRole('menuitem')).toHaveText(['New version', 'Pause', 'Retire']);
});

test('the second version says what changed since the first', async ({ page }) => {
  await openApproved(page, 'With a second version');
  await press(page, 'Publish version 1');
  await expect(page.getByText('Version 1 is published.')).toBeVisible();
  await page.getByRole('link', { name: 'Read all of it' }).click();
  await press(page, 'Make version 2');
  await page.waitForURL(/\/versions\/2\/people$/);
  await page.getByLabel('Age').fill('91');
  await expect(page.getByText('Saved just now')).toBeVisible();
  const address = await sendForReview(page);
  await signIn(page, 'anyReviewer');
  await page.goto(address);
  const changed = page.locator('section').filter({ hasText: 'What changed since version 1' });
  await expect(changed.getByRole('listitem')).toHaveCount(1);
  // INV-01: such a sentence can name a secret, so the Copilot reads none of them.
  await expect(changed).toHaveAttribute('data-private');
  await expect(changed.getByRole('listitem')).toContainText('91');
  await tickLooks(page);
});

test('a paused scenario: its author reads why, and its visit cannot be started', async ({ page, browser }) => {
  const name = `Paused ${Date.now()}`;
  await openApproved(page, name);
  await press(page, 'Publish version 1');
  await expect(page.getByText('Version 1 is published.')).toBeVisible();
  await page.goto('/scenarios');
  await press(page, `More for ${name}`);
  await page.getByRole('menuitem', { name: 'Pause' }).click();
  await expect(page.getByText('People who are inside can finish.')).toBeVisible();
  await page.getByLabel('Why').fill('Line 2 is wrong');
  await press(page, 'Pause it');
  await expect(page.getByText(`“${name}” is paused.`)).toBeVisible();
  await page.getByRole('link', { name: `Open ${name}` }).click();
  await expect(page.getByText('Paused: “Line 2 is wrong”')).toBeVisible();

  // What a trainee has then, by the answers that apps/api gives.
  const trainee = await (await browser.newContext()).newPage();
  await signIn(trainee, 'trainee');
  const shut = setFor(1, { paused: true });
  const begun = setFor(2, { paused: true, title: 'The extra tablet', openAttemptId: shut.id, myStatus: 'open' });
  await trainee.route('**/api/v1/assignments?**', (route) => route.fulfill({ json: { items: [shut, begun] } }));
  await trainee.route(`**/api/v1/assignments/${shut.id}`, (route) =>
    route.fulfill({ json: { ...shut, briefing: 'He lives in Pune.' } }),
  );
  await trainee.goto('/visits');
  await expect(trainee.getByText('This scenario is paused. No new visits for now.')).toBeVisible();
  await expect(trainee.getByRole('link', { name: 'Go in' })).toHaveCount(0);
  await expect(trainee.getByRole('link', { name: 'Continue' })).toHaveCount(1);
  await trainee.goto(`/visits/${shut.id}`);
  await expect(trainee.getByText('This scenario is paused. No new visits for now.')).toBeVisible();
  await expect(trainee.getByRole('button', { name: 'Knock and go in' })).toHaveCount(0);
});
