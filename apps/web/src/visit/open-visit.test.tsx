// @vitest-environment happy-dom
import { loadMessages } from '@caresim/lang';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { Words } from '../language/words.tsx';
import OpenVisit from './open-visit.tsx';

const ADDRESS = '/visit/a';
const page = vi.hoisted(() => ({ path: '', status: 'active', help: () => {} }));
const visit = vi.hoisted(() => ({ stopForHelp: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: () => page.path }));
vi.mock('./use-visit.ts', () => ({
  useVisit: () => ({
    standing: { at: 'here', attempt: { id: 'a', status: page.status, turns: [] } },
    visit,
  }),
}));
vi.mock('./visit-frame.tsx', () => ({
  VisitFrame: ({ standing, children }: { standing: unknown; children: (now: unknown) => unknown }) =>
    children(standing),
}));
vi.mock('./after.tsx', () => ({ After: () => 'how it went' }));
vi.mock('./practice.tsx', () => ({
  Practice: ({ onHelp }: { onHelp: () => void }) => {
    page.help = onHelp;
    return 'the room';
  },
}));

async function open(path: string, status: string) {
  Object.assign(page, { path, status });
  for (const how of ['pushState', 'replaceState'] as const)
    vi.spyOn(window.history, how).mockImplementation((_, __, to) => {
      page.path = String(to);
    });
  const messages = await loadMessages('en');
  const data = new QueryClient();
  // A new piece each time, as the page is drawn again when its address changes.
  const all = () => (
    <QueryClientProvider client={data}>
      <Words language="en" messages={messages}>
        <OpenVisit id="a" />
      </Words>
    </QueryClientProvider>
  );
  const { rerender } = render(all());
  return async (to: { status?: string } = {}) => {
    Object.assign(page, to);
    await act(async () => rerender(all()));
  };
}
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const number = () => screen.queryByRole('link', { name: 'Call 112' })?.getAttribute('href');

test('the number to call stays, also when the visit ended in the moment they asked for help', async () => {
  const draw = await open(ADDRESS, 'active');
  expect(number()).toBeUndefined();
  await act(async () => page.help());
  await draw();
  expect([number(), page.path]).toEqual(['tel:112', `${ADDRESS}/stop`]);
  expect(visit.stopForHelp).toHaveBeenCalledOnce();
  for (const status of ['completed', 'stopped']) {
    await draw({ status });
    expect([number(), page.path]).toEqual(['tel:112', `${ADDRESS}/stop`]);
  }
});

test('each address shows what is true of the visit', async () => {
  for (const [path, status, now, shows] of [
    [`${ADDRESS}/stop`, 'completed', `${ADDRESS}/after`, 'how it went'],
    [`${ADDRESS}/after`, 'active', ADDRESS, 'the room'],
    [ADDRESS, 'stopped', `${ADDRESS}/stop`, 'Your visit has stopped. It does not use up a try.'],
  ] as const) {
    await open(path, status);
    expect(page.path).toBe(now);
    expect(screen.getByText(shows)).toBeTruthy();
    cleanup();
  }
});
