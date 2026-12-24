import type { Page } from '@playwright/test';

/** The people of content/demo, with the secrets of tests/start-api.mjs. */
export const PEOPLE = {
  trainee: { login: 'SHAKTI-0417', secret: '482915' },
  trainer: { login: 'kavita@example.org', secret: 'only-on-this-computer' },
  manager: { login: 'sameer@example.org', secret: 'only-on-this-computer' },
};

/** Signs in without the page, for tests about something else. */
export async function signIn(page: Page, who: keyof typeof PEOPLE, sharedPhone = false): Promise<void> {
  const origin = 'http://localhost:3100';
  const data = { ...PEOPLE[who], sharedPhone };
  const res = await page.request.post(`${origin}/api/v1/auth/sign-in`, { data, headers: { origin } });
  if (!res.ok()) throw new Error(`Not signed in: ${res.status()} ${await res.text()}`);
}
