// @vitest-environment happy-dom
import type { Evidence, QueueItem } from '@caresim/contracts';
import { createRegistry } from '@caresim/copilot';
import { loadMessages } from '@caresim/lang';
import { ControlListProvider } from '@caresim/ui';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CallFailed } from '../api/call.ts';
import { createData, ME } from '../api/data.ts';
import { Words } from '../language/words.tsx';
import type { Line } from './data.ts';
import Group, { whyAlone } from './group.tsx';
import OneReview from './one-review.tsx';
import { turnsIn } from './override-dialog.tsx';
import Queue from './queue.tsx';

const { send, call, push } = vi.hoisted(() => ({ send: vi.fn(), call: vi.fn(), push: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  usePathname: () => '/review',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('../api/call.ts', async (original) => ({ ...(await original<object>()), call }));
vi.mock('../api/data.ts', async (original) => ({ ...(await original<object>()), useSend: () => send }));

const AT = '2026-12-31T10:00:00.000Z';
const item = (attemptId: string, name: string, more: Partial<QueueItem> = {}): QueueItem => ({
  ...{ attemptId, trainee: { id: `t-${attemptId}`, name }, scenario: 'A bath', flags: [], scoresFirst: false },
  ...{ waitingSince: AT, ...more },
});
const UNSAFE = item('a', 'Asha Pawar', { flags: ['safety'], opened: AT });
const READY = item('b', 'Kiran Jadhav', { opened: AT });
const EVIDENCE = {
  ...{ status: 'ready', version: 1, rev: 1, signalCount: 0, missedSomething: false, comments: [], overrides: [] },
  visit: {
    ...{ trainee: { id: 't-a', name: 'Asha Pawar' }, title: 'A bath', kind: 'assigned', mode: 'independent' },
    ...{ language: 'en', status: 'debriefed', started: AT, nth: 1 },
  },
  goals: [{ criterionId: 'g1', text: 'Asks before acting', official: false }],
  criteria: [...[{ criterionId: 'g1', text: 'Asks before acting', official: false, result: 'partly_shown' }]].map(
    (one) => ({ ...one, source: 'ai', certainty: 'clear', evidence: [{ turn: 1 }] }),
  ),
  ...{ safety: [], perhapsUnsafe: [], wentWell: [], points: [], tips: [], disagreements: [], trainerNotes: [] },
  garland: ['bloom'],
  turns: [
    {
      ...{ turnId: 'u1', n: 1, at: AT, text: 'Namaste.', cue: 'wary', reply: { text: 'No.', language: 'en' } },
      events: [{ event: 'greeted', quote: 'Namaste.', certainty: 'clear' }],
    },
  ],
  versions: { scenario: 1, engine: '1', prompts: {}, models: {} },
} as unknown as Evidence;

let now: Evidence;
let waiting: QueueItem[];
beforeEach(() => {
  vi.resetAllMocks();
  [now, waiting] = [EVIDENCE, [UNSAFE, READY]];
  call.mockImplementation(async (route: string) => (route === 'review.get' ? now : { items: waiting }));
});
afterEach(cleanup);

async function show(page: ReactNode) {
  const data = createData();
  data.setQueryData(ME.queryKey, { id: 'kavita', active: { id: 'm', roles: ['trainer'] } } as never);
  data.setQueryDefaults(ME.queryKey, { staleTime: Number.POSITIVE_INFINITY });
  render(
    <QueryClientProvider client={data}>
      <Words language="en" messages={await loadMessages('en')}>
        <ControlListProvider list={createRegistry()}>{page}</ControlListProvider>
      </Words>
    </QueryClientProvider>,
  );
}
const button = (name: string) => screen.findByRole('button', { name });
const press = async (name: string) => fireEvent.click(await button(name));
/** As the browser marks it when a person presses. */
async function pressForReal(name: string, box: HTMLElement = document.body) {
  const click = new MouseEvent('click', { bubbles: true });
  Object.defineProperty(click, 'isTrusted', { value: true });
  const it = await within(box).findByRole('button', { name });
  await act(async () => void fireEvent(it, click));
}
const sentTo = (route: string) => send.mock.calls.filter(([to]) => to === route);

test('INV-13 whatever needs a look of its own never stands among those that are marked together', async () => {
  const alone = (more: Partial<Line>) => whyAlone({ ...READY, isReviewed: false, ...more });
  expect(alone({})).toBeUndefined();
  expect(alone({ flags: ['safety'] })).toBe('safety');
  expect(alone({ flags: ['uncertain', 'safety'] })).toBe('safety');
  expect(alone({ flags: ['disagreement'] })).toBe('disagreement');
  expect(alone({ flags: ['uncertain'] })).toBe('uncertain');
  expect(alone({ scoresFirst: true })).toBe('scoresFirst');
  expect(alone({ scoresDiffer: true })).toBe('scoresDiffer');
  expect(alone({ opened: undefined })).toBe('notOpened');

  send.mockImplementation(async (route: string) =>
    route === 'me.confirm' ? { code: 'c' } : { marked: ['b'], skipped: [] },
  );
  await show(<Group />);
  expect(within(await screen.findByRole('grid', { name: 'Ready to mark' })).queryByText('Asha Pawar')).toBeNull();
  await pressForReal('Mark 1 as reviewed');
  expect(await screen.findByText('1 visit is marked as reviewed.')).toBeTruthy();
  expect(sentTo('review.completeGroup')[0]?.[1].body).toEqual({ attemptIds: ['b'] });
});

test('INV-13 a visit that somebody opened a moment ago is not marked, and the page says why', async () => {
  send.mockImplementation(async (route: string) =>
    route === 'me.confirm' ? { code: 'c' } : { marked: [], skipped: [{ attemptId: 'b', why: 'Safety concern' }] },
  );
  await show(<Group />);
  await pressForReal('Mark 1 as reviewed');
  expect(await screen.findByText('Nothing was marked.')).toBeTruthy();
  expect(screen.getByText('Not marked: Kiran Jadhav, A bath. Safety concern.')).toBeTruthy();
});

test('INV-13 when the answer is lost, only what does not wait any more counts as marked, and nothing is opened', async () => {
  waiting = [READY, item('c', 'Meera Rao', { opened: AT })];
  send.mockImplementation(async (route: string) => {
    if (route === 'me.confirm') return { code: 'c' };
    waiting = [item('c', 'Meera Rao', { opened: AT, flags: ['safety'] })];
    throw new CallFailed('INTERNAL', 'r');
  });
  await show(<Group />);
  await pressForReal('Mark 2 as reviewed');
  expect(await screen.findByText('1 visit is marked as reviewed.')).toBeTruthy();
  // To read a visit counts as opening it.
  expect(call.mock.calls.filter(([route]) => route !== 'review.queue')).toEqual([]);
});

test('a note that was sent stays one note when the end is refused and the box is opened again', async () => {
  send.mockImplementation(async (route: string) => {
    if (route === 'me.confirm') return { code: 'c' };
    if (route === 'review.comment') return now;
    throw new CallFailed('EDIT_CONFLICT', 'r');
  });
  await show(<OneReview id="a" />);
  for (const time of [1, 2]) {
    await press('Mark as reviewed');
    const box = await screen.findByRole('dialog');
    if (time === 1) fireEvent.change(within(box).getByRole('textbox'), { target: { value: 'Well done.' } });
    await pressForReal('Mark as reviewed', box);
    await waitFor(() => expect(sentTo('review.complete')).toHaveLength(time));
    fireEvent.click(await within(box).findByRole('button', { name: 'Not yet' }));
  }
  const [first, second] = sentTo('review.comment').map(([, { body }]) => body);
  expect(first).toMatchObject({ text: 'Well done.' });
  expect(second).toEqual(first);
});

test('INV-10 ending a review and changing a result need a press of a real person', async () => {
  await show(<OneReview id="a" />);
  await press('Mark as reviewed');
  const box = await screen.findByRole('dialog', { name: 'What does Asha do well?' });
  await act(async () => void fireEvent.click(within(box).getByRole('button', { name: 'Mark as reviewed' })));
  expect(send).not.toHaveBeenCalled();

  send.mockImplementation(async (route: string) => (route === 'me.confirm' ? { code: 'c' } : now));
  await pressForReal('Mark as reviewed', box);
  await waitFor(() => expect(push).toHaveBeenCalledWith('/review/b'));
  const about = { params: { id: 'a' }, body: { rev: 1, strengths: [] } };
  expect(sentTo('review.complete')).toEqual([['review.complete', about, { confirm: 'c' }]]);
});

test('a change by somebody else comes to the page, and what the trainer has typed stays', async () => {
  send.mockImplementation(async (route: string) => {
    if (route === 'me.confirm') return { code: 'c' };
    now = { ...EVIDENCE, rev: 2 };
    throw new CallFailed('EDIT_CONFLICT', 'r');
  });
  await show(<OneReview id="a" />);
  await press('Change the result of “Asks before acting”');
  const box = within(await screen.findByRole('dialog', { name: 'Asks before acting' }));
  fireEvent.click(box.getByRole('radio', { name: 'Shown' }));
  // Without a reason nothing leaves.
  await pressForReal('Change to Shown');
  expect(send).not.toHaveBeenCalled();
  const [why, turns] = box.getAllByRole('textbox') as HTMLTextAreaElement[];
  fireEvent.change(why as HTMLElement, { target: { value: 'She asked twice.' } });
  fireEvent.change(turns as HTMLElement, { target: { value: '1, 7' } });
  await pressForReal('Change to Shown');
  expect(box.getByText(/^This visit has no such turn/)).toBeTruthy();
  expect(send).not.toHaveBeenCalled();
  fireEvent.change(turns as HTMLElement, { target: { value: '1' } });
  await pressForReal('Change to Shown');
  expect(await box.findByText(/^Something was added to this visit/)).toBeTruthy();
  expect([why?.value, turns?.value]).toEqual(['She asked twice.', '1']);

  // The next press is about what is on the page now, and it is the one that the trainer wrote.
  await waitFor(() => expect(call.mock.calls.filter(([route]) => route === 'review.get')).toHaveLength(2));
  await pressForReal('Change to Shown');
  const [first, second] = sentTo('review.override').map(([, { body }]) => body);
  expect(first).toMatchObject({ rev: 1, result: 'shown', reason: 'She asked twice.', evidence: [1] });
  expect(second).toMatchObject({ rev: 2, result: 'shown', reason: 'She asked twice.', evidence: [1] });
});

test('INV-12 a changed result stands beside what the AI said, with the reason', async () => {
  const [first] = EVIDENCE.criteria ?? [];
  const by = { id: 'k', name: 'Kavita Deshmukh' };
  now = {
    ...EVIDENCE,
    criteria: [{ ...first, result: 'shown', source: 'trainer', aiResult: 'partly_shown', reason: 'Twice.' }],
    overrides: [
      { id: 'o', criterionId: 'g1', ai: 'partly_shown', trainer: 'shown', reason: 'Twice.', evidence: [], by, at: AT },
    ],
  } as Evidence;
  await show(<OneReview id="a" />);
  expect(await screen.findByText('AI: Partly. Kavita Deshmukh: “Twice.”')).toBeTruthy();
});

test('before the scores are in, the page asks for them and offers no other end', async () => {
  const { criteria: _, points: __, trust: ___, ...rest } = EVIDENCE;
  now = { ...rest, status: 'partial', scoresNeeded: true } as Evidence;
  send.mockImplementation(async () => (now = { ...EVIDENCE, rev: 2 }));
  await show(<OneReview id="a" />);
  expect(await screen.findByRole('heading', { name: 'Asha Pawar: your scores first' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Mark as reviewed' })).toBeNull();
  expect(screen.queryByRole('button', { name: /^Change/ })).toBeNull();
  // The answer says that it is only partly there. Why is not guessed at: it could say something about the AI.
  expect(screen.queryByRole('status', { name: /still/ })).toBeNull();
  await press('Save and show the AI’s view');
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('radio', { name: 'Can’t tell' }));
  await press('Save and show the AI’s view');
  await button('Mark as reviewed');
  // The form that had the focus is gone.
  expect(document.activeElement?.textContent).toBe('Goals');
  const results = [{ criterionId: 'g1', result: 'not_enough_evidence' }];
  expect(send).toHaveBeenCalledWith('review.scores', { params: { id: 'a' }, body: { results } });
});

test('J and K move the line, and Enter opens it', async () => {
  await show(<Queue />);
  const lines = await screen.findAllByRole('row', { name: /Asha|Kiran/ });
  const chosen = () => lines.map((line) => line.getAttribute('aria-selected'));
  expect(chosen()).toEqual(['true', 'false']);
  fireEvent.keyDown(document.body, { key: 'j' });
  await waitFor(() => expect(chosen()).toEqual(['false', 'true']));
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'k' });
  await waitFor(() => expect(chosen()).toEqual(['true', 'false']));
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Enter' });
  expect(push).toHaveBeenCalledWith('/review/a');
});

test('the turns somebody writes: numbers with anything between them, each once, and nothing else', () => {
  expect(turnsIn('2, 4')).toEqual([2, 4]);
  expect(turnsIn(' 2 4;2. ')).toEqual([2, 4]);
  expect(turnsIn('')).toEqual([]);
  expect(turnsIn('two')).toBeUndefined();
  expect(turnsIn('-1')).toBeUndefined();
});
