import { expect, test } from '@playwright/test';

test('the page calls the API and shows that it answers', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('The API is answering.')).toBeVisible();
});
