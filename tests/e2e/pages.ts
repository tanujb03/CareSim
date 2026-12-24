import type { Page } from '@playwright/test';
import { signIn } from './people.ts';

/**
 * How to open every built page, in each of its states that shows other controls. A test fails when a built page is not
 * here, so a new screen cannot be forgotten.
 */
export const PAGES: Record<string, Record<string, (page: Page) => Promise<void>>> = {
  // Leads on to the visits until S3-11 builds the landing page.
  '/': {
    'as a trainee': async (page) => {
      await signIn(page, 'trainee');
      await page.goto('/');
      await page.waitForURL('**/visits');
      await page.getByRole('navigation').waitFor();
    },
  },
  '/visits': {
    'as a trainee': async (page) => {
      await signIn(page, 'trainee');
      await page.goto('/visits');
      await page.getByRole('heading', { name: 'Nobody is expecting you today' }).waitFor();
    },
    'as a trainer, who may not': async (page) => {
      await signIn(page, 'trainer');
      await page.goto('/visits');
      await page.getByText('This page belongs to trainees').waitFor();
    },
    'when nobody answers': async (page) => {
      await page.route('**/api/v1/**', (route) => route.abort());
      await page.goto('/visits');
      await page.getByText('The house has gone quiet').waitFor();
    },
  },
};
