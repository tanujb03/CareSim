import type { Cookie, Page } from '@playwright/test';

/** The secrets of tests/start-api.mjs. The people are those of content/demo. */
export const PIN = '482915';
export const PASSWORD = 'only-on-this-computer';
const STAFF = {
  /** A trainee in no batch, so nobody sets them a visit and no message comes. */
  nobodysTrainee: 'SHAKTI-9151',
  trainer: 'kavita@example.org',
  manager: 'sameer@example.org',
  secondManager: 'ila@example.org',
  leavingManager: 'gauri@example.org',
  // For the tests that end this manager's sign-in. The others are used again and again.
  signedOutManager: 'manager15@example.org',
  onlyManager: 'smita@example.org',
  reviewer: 'neha@example.org',
  both: 'both@example.org',
  writesAndReviews: 'ravina@example.org',
  // Another one for each worker: one person may sign in ten times and read 300 times a minute.
  anyManager: `manager${Number(process.env.TEST_PARALLEL_INDEX ?? 0) % 15}@example.org`,
  /** Whoever decides on versions: the checker runs only ten times a minute for one person. */
  anyReviewer: `reviewer${Number(process.env.TEST_PARALLEL_INDEX ?? 0) % 8}@example.org`,
  writer: `writer${Number(process.env.TEST_PARALLEL_INDEX ?? 0) % 8}@example.org`,
};

/** One ID may be tried ten times a minute, so each test takes another trainee: SHAKTI-0359 to SHAKTI-0408.
 * The numbers after that are for tests that need a person of their own. */
let next = Math.floor(Math.random() * 50);
export const someTrainee = (): string => `SHAKTI-0${359 + (next++ % 50)}`;

const kept = new Map<string, Cookie[]>();

export type Staff = keyof typeof STAFF;
/** Signs in without the page, for tests about something else. */
export async function signIn(page: Page, who: 'trainee' | Staff, sharedPhone = false): Promise<void> {
  // Signing in again would end the sign-in of whoever was here before, and other tests use it.
  await page.context().clearCookies();
  const known = kept.get(who);
  if (known) return page.context().addCookies(known);
  const origin = `http://localhost:${process.env.TEST_PORT ?? 3100}`;
  const trainee = who === 'trainee';
  const secret = trainee || who === 'nobodysTrainee' ? PIN : PASSWORD;
  const data = { login: trainee ? someTrainee() : STAFF[who], secret, sharedPhone };
  const res = await page.request.post(`${origin}/api/v1/auth/sign-in`, { data, headers: { origin } });
  if (!res.ok()) throw new Error(`Not signed in: ${res.status()} ${await res.text()}`);
  // There are only a few staff, so their sign-in is used again, unless the tests with it end it.
  if (!trainee && who !== 'signedOutManager') kept.set(who, await page.context().cookies());
}
