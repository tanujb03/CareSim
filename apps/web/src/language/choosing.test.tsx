// @vitest-environment happy-dom
import type { Me } from '@caresim/contracts';
import { type Language, loadMessages, NOT_TRANSLATED } from '@caresim/lang';
import { cleanup, configure, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import MePage from '../app/(home)/me/page.tsx';
import Welcome from '../app/welcome/page.tsx';
import { type Look, readLook } from '../look.ts';
import { Providers } from '../providers.tsx';
import { firstOf } from '../shell/roles.ts';
import { SignedIn } from '../shell/signed-in.tsx';

// A part of Me is loaded when it is first shown, and on a busy laptop that took longer than the usual second. This test
// measures no speed.
configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 20_000 });

// Only English is ready until S5-03, so choosing is tested here, with a list of its own.
const given = vi.hoisted(() => ({ ready: [] as string[] }));
vi.mock(import('@caresim/lang'), async (original) => {
  const lang = await original();
  return Object.defineProperty({ ...lang }, 'READY_LANGUAGES', { get: () => given.ready, enumerable: true });
});
const router = vi.hoisted(() => ({ replace: vi.fn(), prefetch: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

const ALL: Language[] = ['en', 'hi', 'hi-Latn', 'mr'];
const asha: Me = {
  ...{ id: 'a', name: 'Asha', kind: 'person', allowed: [], needsConsent: [], antiForgery: 'x', unread: 0 },
  memberships: [{ id: 'm', centre: 'Shakti', roles: ['trainee'] }],
  active: { id: 'm', centre: 'Shakti', roles: ['trainee'] },
  settings: {
    ...{ language: 'en', sceneLevel: 'auto', theme: 'day', motion: 'full', sound: true, autoSend: true },
    ...{ voiceTips: true, copilotSpeed: 'show_me' },
  },
  sharedPhone: false,
};
/** What the API has saved, and what the page has put into the cookie. */
let saved: Me;
let signedIn: boolean;
/** How long an answer takes. */
let wait: number;
let cookies: string[];

beforeEach(() => {
  given.ready = ALL;
  saved = asha;
  signedIn = true;
  wait = 20;
  cookies = [];
  vi.stubGlobal('fetch', async (_: string, { method, body }: { method: string; body?: string }) => {
    // As over a network: an answer never comes in the same moment as the question.
    if (wait > 0) await new Promise((done) => setTimeout(done, wait));
    if (!signedIn) return Response.json({ code: 'UNAUTHENTICATED' }, { status: 401 });
    if (method === 'PATCH') saved = { ...saved, settings: { ...saved.settings, ...JSON.parse(body ?? '{}') } };
    return Response.json(saved);
  });
  vi.spyOn(document, 'cookie', 'set').mockImplementation((text) => void cookies.push(text));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function show(page: ReactNode, look: Look = { language: 'en', theme: 'day' }) {
  document.documentElement.lang = look.language;
  render(
    <Providers look={look} messages={await loadMessages(look.language)}>
      <SignedIn>{() => page}</SignedIn>
    </Providers>,
  );
  return await screen.findByRole('heading', { level: 1 });
}
const lang = () => document.documentElement.lang;

test('choosing a language changes the page at once, and it is there the next time', async () => {
  const title = await show(<Welcome />);
  expect(screen.getAllByRole('radio').map((radio) => radio.nextElementSibling?.textContent)).toEqual([
    ...['English', 'हिन्दी', 'मराठी', 'Hinglish'],
  ]);
  fireEvent.click(screen.getByText('मराठी'));
  await waitFor(() => expect(lang()).toBe('mr'));
  // Its words come in S5-03. Until then the English ones carry a mark.
  expect(title.textContent).toBe(`${NOT_TRANSLATED}Which language should CareSim use?`);
  await waitFor(() => expect(saved.settings.language).toBe('mr'));
  const kept = cookies.at(-1)?.match(/^cs_look=([^;]*);/)?.[1];
  expect(readLook(kept)).toEqual({ language: 'mr', theme: 'day' });
  cleanup();
  await show(<Welcome />, readLook(kept));
  expect(lang()).toBe('mr');
  fireEvent.click(screen.getByText('English'));
  await waitFor(() => expect(lang()).toBe('en'));
});

test('Me has a row for the language, and a shared phone forgets it when that sign-in is over', async () => {
  saved = { ...asha, sharedPhone: true };
  await show(<MePage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Language: English' }));
  fireEvent.click(screen.getByText('मराठी'));
  await waitFor(() => expect(lang()).toBe('mr'));
  expect(cookies.every((text) => text.startsWith('cs_look=;'))).toBe(true);
  signedIn = false;
  fireEvent.click(await screen.findByRole('switch', { name: /Less movement/ }));
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/sign-in'));
  await waitFor(() => expect(lang()).toBe('en'));
});

test('a shared phone forgets the light too, when the refusals come in the very same moment', async () => {
  saved = { ...asha, sharedPhone: true, settings: { ...asha.settings, theme: 'evening' } };
  await show(<MePage />);
  await waitFor(() => expect(document.documentElement.dataset.theme).toBe('evening'));
  signedIn = false;
  wait = 0;
  fireEvent.click(await screen.findByRole('switch', { name: /Less movement/ }));
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/sign-in'));
  await waitFor(() => expect(document.documentElement.dataset.theme).toBe('day'));
});

test('while only one is ready: no row in Me, no page on the way in, and an older choice reads English', async () => {
  expect(firstOf(asha)).toBe('/welcome');
  given.ready = ['en'];
  expect(firstOf(asha)).toBe('/welcome/privacy');
  saved = { ...asha, settings: { ...asha.settings, language: 'mr' } };
  await show(<MePage />, readLook('mr.day'));
  await screen.findByRole('switch', { name: /Less movement/ });
  expect(screen.queryByRole('button', { name: /Language/ })).toBeNull();
  expect(lang()).toBe('en');
  expect(document.body.textContent).not.toContain(NOT_TRANSLATED.trim());
  cleanup();
  await show(<Welcome />);
  expect(screen.getAllByRole('radio').map((radio) => (radio as HTMLInputElement).checked)).toEqual([true]);
});
