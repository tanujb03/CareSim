import type { Page } from '@playwright/test';
import { signIn, someTrainee } from './people.ts';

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
  '/sign-in': {
    'as it opens': async (page) => {
      await page.goto('/sign-in');
      await page.getByRole('heading', { name: 'Come in' }).waitFor();
    },
    'for staff': async (page) => {
      await page.goto('/sign-in');
      await page.getByLabel('Your ID').fill('kavita@example.org');
      await page.getByLabel('Password').waitFor();
    },
    'after a wrong PIN': async (page) => {
      await page.goto('/sign-in');
      await page.getByLabel('Your ID').fill(someTrainee());
      await page.getByLabel('PIN, 6 digits').fill('111222');
      await page.getByRole('button', { name: 'Open the door' }).click();
      await page.getByText('That ID and PIN don’t match').waitFor();
    },
  },
  '/activate': {
    'as it opens': async (page) => {
      await page.goto('/activate');
      await page.getByRole('heading', { name: 'Welcome. Choose a PIN' }).waitFor();
    },
    'after a wrong code': async (page) => {
      await page.goto('/activate');
      await page.getByLabel('Your ID').fill(someTrainee());
      await page.getByLabel('Code from your trainer').fill('AAA222');
      await page.getByLabel('New PIN, 6 digits').fill('730164');
      await page.getByLabel('I am 18 or older').check();
      await page.getByRole('button', { name: 'Save my PIN' }).click();
      await page.getByText('That code no longer works').waitFor();
    },
  },
  '/welcome': {
    'as it opens': async (page) => {
      await signIn(page, 'trainee');
      await page.goto('/welcome');
      await page.getByRole('radio', { name: 'English' }).first().waitFor();
    },
  },
  '/welcome/privacy': {
    'as it opens': async (page) => {
      await signIn(page, 'trainee');
      await page.goto('/welcome/privacy');
      await page.getByRole('heading', { name: 'Who helps' }).waitFor();
    },
  },
  '/me': {
    'as a trainee, with every choice open': async (page) => {
      await signIn(page, 'trainee');
      await page.goto('/me');
      for (const name of ['Language', 'Day or evening', 'Room quality'])
        await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
      await page.getByText('Still pictures').waitFor();
    },
    'as somebody in two centres': async (page) => {
      await signIn(page, 'both');
      await page.goto('/me');
      await page.getByRole('radio').first().waitFor();
    },
  },
  '/me/security': {
    'as a trainee': async (page) => {
      await signIn(page, 'trainee');
      await page.goto('/me/security');
      await page.getByText('This laptop').waitFor();
    },
    'as a trainer': async (page) => {
      await signIn(page, 'trainer');
      await page.goto('/me/security');
      await page.getByText('This laptop').waitFor();
    },
  },
  '/messages': {
    'with nothing in it': async (page) => {
      await signIn(page, 'trainee');
      await page.goto('/messages');
      await page.getByText('Nothing new').waitFor();
    },
    'with two': async (page) => {
      await signIn(page, 'trainee');
      const at = new Date(Date.now() - 7_200_000).toISOString();
      const one = { kind: 'visit_ready', text: 'A new visit is ready', link: '/visits', at, read: false };
      const items = [
        { ...one, id: '1', about: 'The extra tablet' },
        { ...one, id: '2', read: true },
      ];
      await page.route('**/api/v1/notifications?*', (route) => route.fulfill({ json: { items } }));
      await page.goto('/messages');
      await page.getByText('The extra tablet, 2 hours ago').waitFor();
    },
  },
};
