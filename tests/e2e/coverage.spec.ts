import { expect, test } from '@playwright/test';
import { signIn } from './people.ts';

test('every criterion stands there in its official words, with the numbers of the API', async ({ page }) => {
  await signIn(page, 'writer');
  await page.goto('/centre/coverage');
  const rows = page.getByRole('table', { name: 'What the course asks' }).locator('tbody tr');
  await expect(rows.first()).toBeVisible();

  const ask = async (path: string) => (await page.request.get(`/api/v1${path}`)).json();
  const { items: courses } = await ask('/frameworks');
  const { items } = await ask(`/coverage?frameworkId=${courses[0].id}`);
  expect(items).toHaveLength(130);
  const said = await rows.evaluateAll((all) =>
    all.map((row) => ({
      text: row.querySelector('th')?.firstChild?.textContent,
      visits: [...row.querySelectorAll('td p')].map((one) => one.textContent),
      count: row.querySelector('.tag')?.textContent,
    })),
  );
  expect(said).toEqual(
    items.map(({ text, scenarios }: { text: string; scenarios: { name: string }[] }) => ({
      ...{ text, visits: scenarios.map(({ name }) => name) },
      count: scenarios.length > 0 ? `${scenarios.length}` : 'None yet',
    })),
  );
  expect(said.filter(({ count }) => count !== 'None yet').length).toBeGreaterThan(0);
  await expect(page.getByRole('link', { name: 'Source' })).toHaveAttribute('href', courses[0].sourceUrl);
});

test('a goal is added and changed, and two people who change it at once choose', async ({ page, browser }) => {
  await signIn(page, 'writer');
  await page.goto('/centre/coverage');
  const name = `Knocks before going in ${Date.now()}`;
  await page.getByRole('button', { name: 'Add a goal' }).click();
  const box = page.getByRole('dialog');
  await box.getByRole('button', { name: 'Add it' }).click();
  await expect(box.getByText('Write the goal.')).toBeVisible();
  await box.getByLabel('The goal, in a few words').fill(name);
  await box.getByRole('button', { name: 'Add it' }).click();
  await expect(page.getByText(`“${name}” is added.`)).toBeVisible();

  const other = await (await browser.newContext()).newPage();
  await signIn(other, 'anyManager');
  await other.goto('/centre/coverage');
  const change = (who: typeof page) => who.getByRole('button', { name: `Change “${name}”` }).click();
  await change(other);
  await change(page);
  await other.getByLabel('The goal, in a few words').fill(`${name}, twice`);
  await other.getByRole('button', { name: 'Save' }).click();
  await expect(other.getByText(`The goal now says “${name}, twice”.`)).toBeVisible();
  // They also wrote it in Hindi, which this page does not show.
  const { items } = await (await other.request.get('/api/v1/goals')).json();
  const theirs = items.find(({ text }: { text: { en?: string } }) => text.en === `${name}, twice`);
  const hindi = { rev: theirs.rev, text: { ...theirs.text, hi: 'दार वाजवून आत जाते' } };
  const { antiForgery } = await (await other.request.get('/api/v1/me')).json();
  const origin = new URL(page.url()).origin;
  const path = `/api/v1/goals/${theirs.id}`;
  const put = await other.request.patch(path, { data: hindi, headers: { origin, 'x-anti-forgery': antiForgery } });
  expect(await put.text()).toContain(hindi.text.hi);
  await other.close();

  await box.getByLabel('The goal, in a few words').fill(`${name}, and waits`);
  await box.getByRole('button', { name: 'Save' }).click();
  await box.getByRole('radio', { name: 'and waits' }).check();
  await box.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText(`The goal now says “${name}, and waits”.`)).toBeVisible();
  const after = await (await page.request.get('/api/v1/goals')).json();
  expect(after.items.find(({ id }: { id: string }) => id === theirs.id).text).toEqual({
    ...{ en: `${name}, and waits`, hi: hindi.text.hi },
  });
});

test('a reviewer reads the goals and changes none, and a trainee does not come in', async ({ page, browser }) => {
  await signIn(page, 'reviewer');
  await page.goto('/centre/coverage');
  await expect(page.getByRole('heading', { name: 'Goals added by this centre' })).toBeVisible();
  await expect(page.getByText('Asks before acting')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add a goal' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Change/ })).toHaveCount(0);

  const trainee = await (await browser.newContext()).newPage();
  await signIn(trainee, 'trainee');
  await trainee.goto('/centre/coverage');
  await expect(trainee.getByRole('alert').getByRole('heading')).toBeVisible();
  await expect(trainee.getByRole('table')).toHaveCount(0);
  await trainee.close();
});
