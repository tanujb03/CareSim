// @vitest-environment happy-dom
import { createRegistry } from '@caresim/copilot';
import { loadMessages } from '@caresim/lang';
import { ControlListProvider } from '@caresim/ui';
import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createData, ME } from '../api/data.ts';
import { Words } from '../language/words.tsx';
import BatchPage from './batch-page.tsx';

const { call } = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../api/call.ts', async (original) => ({ ...(await original<object>()), call }));

const AT = '2026-12-31T10:00:00.000Z';
const [ASHA, KIRAN] = [
  { id: 't1', name: 'Asha Pawar' },
  { id: 't2', name: 'Kiran Jadhav' },
];
const visits = [
  { attemptId: 'v1', trainee: ASHA, reviewed: true },
  { attemptId: 'v2', trainee: KIRAN, reviewed: false },
];
const line = (attemptId: string, trainee: object) => ({
  ...{ attemptId, trainee, scenario: 'A bath', flags: [], scoresFirst: false, waitingSince: AT },
});
const NUMBERS = {
  ...{ batch: { id: 'b', name: 'Batch 3' }, people: 25, visits: { waiting: 1, reviewed: 1 } },
  completion: { notStarted: 0, open: 0, done: 0, late: 0, reviewed: 0 },
  trainees: [
    { trainee: ASHA, finished: 1, lastFinished: '2026-12-01' },
    { trainee: KIRAN, finished: 1 },
  ],
  missed: [{ criterionId: 'g', text: 'Asks before acting', reviewed: 1, aiOnly: 1, visits }],
};
let numbers: object;
beforeEach(() => {
  numbers = NUMBERS;
  call.mockReset();
  call.mockImplementation(async (route: string, { query }: { query?: { show?: string } } = {}) => {
    if (route === 'insight.batch') return numbers;
    if (route === 'batches.get') return { id: 'b', name: 'Batch 3', trainers: [{ id: 'kavita', name: 'Kavita' }] };
    if (route === 'people.list') return { items: [ASHA, KIRAN].map((one) => ({ ...one, roles: ['trainee'] })) };
    if (route === 'review.queue') return { items: [query?.show === 'reviewed' ? line('v1', ASHA) : line('v2', KIRAN)] };
    return { items: [] };
  });
});
afterEach(cleanup);

async function show(role: 'trainer' | 'manager', id = 'kavita') {
  const data = createData();
  data.setQueryData(ME.queryKey, { id: 'u', allowed: [], active: { id, roles: [role] } } as never);
  data.setQueryDefaults(ME.queryKey, { staleTime: Number.POSITIVE_INFINITY });
  render(
    <QueryClientProvider client={data}>
      <Words language="en" messages={await loadMessages('en')}>
        <ControlListProvider list={createRegistry()}>
          <BatchPage id="b" />
        </ControlListProvider>
      </Words>
    </QueryClientProvider>,
  );
  await screen.findByRole('row', { name: /Asha Pawar/ });
  await screen.findByRole('heading', { name: 'Goals often missed' });
}

test('INV-12 what a trainer reviewed and what only an AI has read are two numbers, and two lists', async () => {
  await show('trainer');
  expect(screen.getByText('1 reviewed, 1 by AI only, of 25 people')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Whose visits: Asks before acting' }));
  const [reviewed, ai] = [/reviewed by a trainer$/, /by AI only$/].map((title) =>
    within(screen.getByRole('heading', { name: title }).parentElement as HTMLElement),
  );
  expect(reviewed?.getByRole('link').getAttribute('href')).toBe('/review/v1');
  expect(ai?.getByRole('link').getAttribute('href')).toBe('/review/v2');
});

test('the numbers of visits lead to the lists that they count, and a person to their own visits', async () => {
  await show('trainer');
  const linkOf = (name: string) => screen.getByRole('link', { name }).getAttribute('href');
  expect(linkOf('1 visit reviewed')).toBe('/review?show=reviewed&batch=b');
  expect(linkOf('1 waiting for you')).toBe('/review?batch=b');
  fireEvent.click(screen.getByRole('row', { name: /Kiran Jadhav/ }));
  expect((await screen.findByRole('link', { name: 'A bath' })).getAttribute('href')).toBe('/review/v2');
  expect(document.activeElement?.textContent).toBe('Kiran Jadhav');
  expect(screen.getAllByRole('link', { name: 'A bath' })).toHaveLength(1);
});

test('a manager sees the numbers, asks for no visit and is led to none', async () => {
  numbers = { ...NUMBERS, missed: NUMBERS.missed.map(({ visits: _, ...goal }) => goal) };
  await show('manager', 'sameer');
  fireEvent.click(screen.getByRole('button', { name: 'Whose visits: Asks before acting' }));
  expect(screen.getByText('Only the trainers of this batch can open the visits.')).toBeTruthy();
  fireEvent.click(screen.getByRole('row', { name: /Kiran Jadhav/ }));
  expect(screen.getByText('1 finished visit')).toBeTruthy();
  expect(call.mock.calls.filter(([route]) => route === 'review.queue')).toEqual([]);
  expect(screen.queryAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/centre/batches?batch=b']);
});

test('fewer than five people: only counts, no bar and no "of"', async () => {
  numbers = { ...NUMBERS, people: 4 };
  await show('trainer');
  expect(screen.getByText('1 reviewed, 1 by AI only')).toBeTruthy();
  expect(document.querySelector('.track')).toBeNull();
  expect(screen.queryByText(/of 4 people/)).toBeNull();
});
