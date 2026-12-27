import { expect, test } from '@playwright/test';
import { setVisit } from './pages.ts';
import { signIn } from './people.ts';

test('a visit is set by keyboard in under a minute, and the sentence says what will happen', async ({ page }) => {
  await signIn(page, 'trainer');
  await page.goto('/assignments');
  const start = Date.now();
  const press = async (key: string, times = 1) => {
    for (let i = 0; i < times; i++) await page.keyboard.press(key);
  };
  /** Tab until this is reached, as a person does who does not touch the mouse. */
  const reach = async (name: string | RegExp, role: 'link' | 'button' | 'combobox' | 'radio' | 'checkbox') => {
    const wanted = page.getByRole(role, { name });
    for (let i = 0; i < 40; i++) {
      if (await wanted.evaluate((one) => one === document.activeElement).catch(() => false)) return;
      await press('Tab');
    }
    throw new Error(`The Tab key does not reach ${name}`);
  };
  await reach('Set a visit', 'link');
  await press('Enter');
  await page.getByRole('checkbox', { name: 'Hindi', checked: true }).waitFor();
  await reach('Which visit', 'combobox');
  await page.keyboard.type('Found on');
  await reach('For', 'combobox');
  await page.keyboard.type('Everyone in Batch 3');
  await reach(/^Due/, 'button');
  await press('Enter');
  await press('ArrowRight', 2);
  await press('Enter');
  await reach(/^Guided/, 'radio');
  await press('ArrowDown');
  // This scenario is not approved in Marathi: it is listed, with the reason, and cannot be ticked.
  const marathi = page.getByRole('checkbox', { name: /^Marathi/ });
  await expect(marathi).toBeDisabled();
  await expect(marathi).not.toBeChecked();
  await expect(page.locator('label').filter({ hasText: 'Marathi' })).toContainText('This language is not ready yet.');
  await expect(page.getByText(/^Everyone in Batch 3 can do “.*” until .*, in English and Hindi\.$/)).toBeVisible();
  await expect(page.getByText(/^When you paste text or leave the page/)).toBeVisible();
  await reach('Open to Batch 3', 'button');
  await press('Enter');
  await page.waitForURL(/\/assignments\/[0-9a-f-]{36}$/);
  expect(Date.now() - start).toBeLessThan(60_000);
  await expect(page.getByText('not started', { exact: true })).toBeVisible();
});

test('on a phone of 360 px: a draft for two people, found again, and opened', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await signIn(page, 'trainer');
  await page.goto('/assignments/new');
  await page.getByLabel('Which visit').selectOption('Found on the floor (version 1)');
  await page.getByLabel('For', { exact: true }).selectOption('Some people in Batch 3');
  // Nobody yet: it cannot be opened, and says why. Red only for somebody who goes on without a choice.
  const alarm = page.getByRole('alert').getByText('Choose at least one person.');
  await expect(page.getByRole('button', { name: 'Open', exact: true })).toBeDisabled();
  await expect(page.getByRole('status').getByText('Choose at least one person.')).toBeVisible();
  await expect(alarm).toBeHidden();
  await page.getByLabel('Search people').focus();
  await page.getByRole('radio', { name: /^Guided/ }).focus();
  await expect(alarm).toBeVisible();
  await page.getByLabel('Search people').fill('nasreen');
  await page.getByRole('checkbox', { name: 'Nasreen Gaikwad' }).check();
  await page.getByLabel('Search people').fill('');
  await page.getByRole('checkbox').first().check();
  await expect(page.getByText(/^2 people in Batch 3 can do/)).toBeVisible();
  await expect(page.getByText('2 chosen')).toBeVisible();
  await expect(alarm).toBeHidden();
  // The wrong kind for a moment: what was set for it is still there, also after saving.
  await page.getByRole('radio', { name: /^Independent/ }).check();
  await page.getByLabel('Tries', { exact: true }).selectOption('5');
  await page.getByRole('radio', { name: /^Guided/ }).check();
  await page.getByRole('button', { name: 'Save as draft' }).click();
  await expect(page.getByText('Saved as a draft.')).toBeVisible();
  await page.getByRole('radio', { name: /^Independent/ }).check();
  await expect(page.getByLabel('Tries', { exact: true })).toHaveValue('5');
  await page.getByRole('radio', { name: /^Guided/ }).check();
  // The same draft after loading the page again, with everything that was chosen.
  await page.reload();
  await expect(page.getByRole('checkbox', { name: 'Nasreen Gaikwad' })).toBeChecked();
  // It still says which language is not ready for this scenario.
  await expect(page.getByRole('checkbox', { name: /^Marathi/ })).toBeDisabled();
  await expect(page.getByRole('checkbox', { name: 'Hindi' })).toBeEnabled();
  await page.getByLabel('They answer by').selectOption('Typing only');
  await page.getByRole('button', { name: 'Open to 2 people' }).click();
  await page.waitForURL(/\/assignments\/[0-9a-f-]{36}$/);
  await expect(page.locator('.stat').filter({ hasText: 'not started' })).toContainText('2');
});

test('one person gets more time, and it is taken back only after a question', async ({ page }) => {
  await signIn(page, 'trainer');
  await setVisit(page);
  const row = page.getByRole('row', { name: /Nasreen Gaikwad/ });
  const name = row.getByRole('rowheader');
  await row.getByRole('button').click();
  const box = page.getByRole('dialog');
  await box.getByRole('button', { name: /^Last day/ }).click();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await box.getByRole('button', { name: 'Save' }).click();
  await expect(row).toContainText('Has until');
  // On a phone the longer words leave the name whole.
  await page.setViewportSize({ width: 360, height: 740 });
  expect((await name.boundingBox())?.height).toBeLessThan(50);
  await page.setViewportSize({ width: 1280, height: 720 });
  await row.getByRole('button').click();
  await box.getByRole('button', { name: 'Take back what Nasreen Gaikwad has more' }).click();
  await expect(box.getByText(/then has as much as everybody else/)).toBeVisible();
  await box.getByRole('button', { name: 'Keep it as it is' }).click();
  await expect(row).toContainText('Has until');
  await row.getByRole('button').click();
  await box.getByRole('button', { name: 'Take back what Nasreen Gaikwad has more' }).click();
  await box.getByRole('button', { name: 'Take it back' }).click();
  await expect(row).not.toContainText('Has until');
});

test('in a low window the calendar is not cut off, and its months can be turned', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 400 });
  await signIn(page, 'trainer');
  await setVisit(page);
  await page.getByRole('button', { name: 'More time', exact: true }).click();
  await page.getByRole('button', { name: /^Last day/ }).click();
  const later = page.locator('[data-control="assignment.lastDay.calendar.later"]');
  await later.click();
  const box = await later.boundingBox();
  expect(box?.y).toBeGreaterThanOrEqual(0);
});

test('closed, it can be opened again until a new day', async ({ page }) => {
  await signIn(page, 'trainer');
  await setVisit(page);
  await page.getByRole('button', { name: 'Close it' }).click();
  await expect(page.getByRole('button', { name: 'Open again' })).toBeFocused();
  await expect(page.getByText(/^Closed\. Its last day is/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open again' })).toBeVisible();
  await expect(page.getByRole('button', { name: /more time/i })).toHaveCount(0);
  await page.getByRole('button', { name: 'Open again' }).click();
  await expect(page.getByRole('dialog').getByText(/^Its last day is/)).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Open again' }).click();
  await expect(page.getByRole('button', { name: 'Close it' })).toBeFocused();
  await expect(page.getByText(/^Open until/)).toBeVisible();
});
