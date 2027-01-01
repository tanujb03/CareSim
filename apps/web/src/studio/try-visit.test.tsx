// @vitest-environment happy-dom
import { loadMessages } from '@caresim/lang';
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CallFailed } from '../api/call.ts';
import { createData, ME } from '../api/data.ts';
import { Words } from '../language/words.tsx';
import { deviceKeys } from '../visit/device-keys.ts';
import TryVisit from './try-visit.tsx';

const { call, send, push } = vi.hoisted(() => ({ call: vi.fn(), send: vi.fn(), push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('../api/call.ts', async (original) => ({ ...(await original<object>()), call }));
vi.mock('../api/data.ts', async (original) => ({ ...(await original<object>()), useSend: () => send }));
vi.mock('./findings.ts', () => ({
  missingIn: (content: { missing: string[] }, one: string) => content.missing.filter((it) => it === one),
}));

const version = (n: number, status: string) => ({ n, status, updated: '2026-12-31T10:00:00.000Z', mine: true });
const SCENARIOS = [
  { id: 's1', title: { en: 'A bath' }, versions: [version(2, 'published'), version(3, 'draft')] },
  { id: 's2', title: { en: 'Old' }, versions: [version(1, 'retired')] },
];
beforeEach(async () => {
  vi.resetAllMocks();
  sessionStorage.clear();
  call.mockImplementation(async (route: string, { params }: { params?: { n: number } } = {}) =>
    route === 'versions.get'
      ? { id: `v${params?.n}`, content: { text: { en: {}, hi: {}, mr: {} }, missing: ['mr'] } }
      : { items: SCENARIOS },
  );
  const data = createData();
  data.setQueryData(ME.queryKey, {
    id: 'u',
    settings: { language: 'hi' },
    active: { id: 'm', roles: ['trainer'] },
  } as never);
  data.setQueryDefaults(ME.queryKey, { staleTime: Number.POSITIVE_INFINITY });
  render(
    <QueryClientProvider client={data}>
      <Words language="en" messages={await loadMessages('en')}>
        <TryVisit />
      </Words>
    </QueryClientProvider>,
  );
});
afterEach(cleanup);
const goIn = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));

test('what trainees have and what comes next can both be tried, and what is retired cannot', async () => {
  await screen.findByRole('button', { name: 'Go in: A bath, version 2' });
  expect(screen.getAllByRole('button').map((one) => one.getAttribute('aria-label') ?? one.textContent)).toHaveLength(2);
  expect(screen.getByText('3, draft')).toBeTruthy();
  expect(screen.getByText(/^Whenever a draft is saved/)).toBeTruthy();
});

test('going in starts a visit with exactly this version, and leads back here', async () => {
  send.mockResolvedValue({ id: 'visit', key: 'k', deviceNo: 1 });
  await goIn('Go in: A bath, version 3');
  await waitFor(() => expect(push).toHaveBeenCalledWith('/visit/visit'));
  expect(send).toHaveBeenCalledWith('attempts.start', {
    body: { id: expect.any(String), kind: 'preview', versionId: 'v3', language: 'hi' },
  });
  expect(deviceKeys.wayBackOf('visit')).toBe('/try');
});

test('a language that is not ready and a draft that is not complete are said in words, and nothing starts', async () => {
  fireEvent.change(await screen.findByLabelText('Language of the visit'), { target: { value: 'mr' } });
  await goIn('Go in: A bath, version 3');
  expect(await screen.findByText('“A bath” is not ready in Marathi. It is ready in English and Hindi.')).toBeTruthy();
  expect(send).not.toHaveBeenCalled();

  fireEvent.change(screen.getByLabelText('Language of the visit'), { target: { value: 'en' } });
  const fields = [{ field: 'versionId', problem: 'not_complete' }];
  send.mockRejectedValue(new CallFailed('VALIDATION_FAILED', 'r', { fields }));
  await goIn('Go in: A bath, version 3');
  expect(await screen.findByText(/^“A bath” is not complete yet/)).toBeTruthy();
  expect(push).not.toHaveBeenCalled();
});
