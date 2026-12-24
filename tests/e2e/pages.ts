import type { Page } from '@playwright/test';

/**
 * How to open every built page, in each of its states that shows other controls. A test fails when a built page is not
 * here, so a new screen cannot be forgotten.
 */
export const PAGES: Record<string, Record<string, (page: Page) => Promise<void>>> = {
  '/': {
    'as it opens': async (page) => {
      await page.goto('/');
      await page.locator('main').waitFor();
    },
  },
};
