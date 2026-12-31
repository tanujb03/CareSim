import { expect, type Page } from '@playwright/test';

/** The landing page for somebody who was never here. `isAlone`: nothing of the API reaches them. */
export async function openLanding(page: Page, { isAlone = false, at = '/' } = {}) {
  if (isAlone) await page.route('**/api/v1/**', (route) => route.abort());
  await page.goto(at);
  await page.getByRole('heading', { name: 'Mr. Joshi doesn’t want a bath. What do you say?' }).waitFor();
}
/** One of the suggested replies. It waits until he has answered. */
export async function suggest(page: Page, label: string, line?: string) {
  await page.getByLabel('What do you say to him?').focus();
  await page.getByRole('button', { name: label }).click();
  if (line) await expect(page.getByText(line, { exact: true })).toBeVisible({ timeout: 15_000 });
}
/** The way that wins him over, without the server and without an AI. */
export async function winHim(page: Page) {
  await suggest(page, 'Ask how he is feeling', 'No, no. I don’t want a bath.');
  await suggest(page, 'Say what you see in him', 'I’ve had my bath. This morning.');
  await suggest(page, 'Ask what worries him', 'I fell. Right there.');
  await suggest(page, 'Answer what he feels', 'All right. Go slowly, child.');
  await suggest(page, 'Offer to do it together');
  await page.getByRole('heading', { name: 'He told you why' }).waitFor({ timeout: 15_000 });
}
/** Looks around as one of the four, from the page that offers them. */
export async function goInAs(page: Page, who: string) {
  await page.goto('/look-around');
  await page.getByRole('button', { name: `Go in: ${who}` }).click();
  await page.getByRole('complementary', { name: 'You are looking around' }).waitFor();
}
