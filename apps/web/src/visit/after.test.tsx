// @vitest-environment happy-dom
import { loadMessages } from '@caresim/lang';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CallFailed } from '../api/call.ts';
import { createData, ME } from '../api/data.ts';
import { Words } from '../language/words.tsx';
import { After } from './after.tsx';
import type { Attempt } from './visit.ts';

const { call, send } = vi.hoisted(() => ({ call: vi.fn(), send: vi.fn() }));
vi.mock('@caresim/scene', () => ({ Room: () => null, warmthOf: (mood: number) => mood }));
vi.mock('next/navigation', () => ({ usePathname: () => '/visit/a/after' }));
vi.mock('../api/call.ts', async (original) => ({ ...(await original<object>()), call }));
vi.mock('../api/data.ts', async (original) => ({ ...(await original<object>()), useSend: () => send }));
beforeEach(() => {
  vi.resetAllMocks();
  call.mockResolvedValue({ selfRatingNeeded: true });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const LINE = 'आज नहीं। पर आप फिर आइए।';
const ATTEMPT: Attempt = {
  ...{ id: 'a', kind: 'free', mode: 'guided', status: 'completed', n: 4, language: 'hi', mood: 2, cue: 'wary' },
  ...{ description: 'He looks away.', spokenTurns: 4, briefing: 'A bath.', turns: [] },
  opening: { text: 'No bath.', cue: 'wary' },
  scene: { room: 'joshi_room', figures: ['joshi'], people: [{ id: 'joshi', name: 'Mr. Joshi' }] },
};

async function show(more: Partial<Attempt> = {}) {
  const data = createData();
  data.setQueryData(ME.queryKey, { id: 'asha', active: { id: 'm' } } as never);
  data.setQueryDefaults(ME.queryKey, { staleTime: Number.POSITIVE_INFINITY });
  render(
    <QueryClientProvider client={data}>
      <Words language="en" messages={await loadMessages('en')}>
        <After attempt={{ ...ATTEMPT, ...more }} />
      </Words>
    </QueryClientProvider>,
  );
}
const READY = {
  ...{ status: 'partial', version: 1, selfRating: { answer: 4 }, missedSomething: false },
  ...{ points: [], wentWell: [], safety: [], criteria: [], tips: [], disagreements: [], trainerNotes: [] },
};
const RULES = /what the scenario’s own rules found/;
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const reads = () => screen.queryByRole('button', { name: 'Read the conversation' });
const MISSING = 'Something is missing or not filled in right. Look at the marked places.';
const refused = (code: string) => new CallFailed(code as CallFailed['code'], 'r');

test.each<[string, Partial<Attempt>, string, string | null]>([
  ['the sentence of the ending itself, in the language of the visit', { ending: LINE }, LINE, 'hi'],
  ['also when they finished it, or used every turn', { ending: LINE, spokenTurns: 30 }, LINE, 'hi'],
  ['the scenario ended it, and its sentence has not come yet', { endedAs: 'poor' }, 'The visit ends here.', null],
  ['they finished it', {}, 'You ended the visit here.', null],
  ['every turn was used', { spokenTurns: 30 }, 'The visit ends here.', null],
  ['given up, or ended by itself', { status: 'abandoned' }, 'The visit ends here.', null],
])('how it ended: %s', async (_, more, words, language) => {
  await show(more);
  const heading = screen.getByRole('heading', { level: 1 });
  expect([heading.textContent, heading.getAttribute('lang')]).toEqual([words, language]);
});

test('it asks first how it went, with no answer given for them', async () => {
  await show();
  const answers = await screen.findAllByRole('radio');
  expect(answers.map((one) => (one as HTMLInputElement).checked)).toEqual([false, false, false, false, false]);
  expect(reads()).toBeNull();
  press('Show me');
  expect(send).not.toHaveBeenCalled();
  expect(screen.getByText(MISSING)).toBeTruthy();
  expect(document.activeElement).toBe(answers[0]);

  send.mockResolvedValue(READY);
  fireEvent.click(screen.getByRole('radio', { name: 'Well' }));
  expect(screen.queryByText(MISSING)).toBeNull();
  fireEvent.change(screen.getByRole('textbox'), { target: { value: '  I waited. ' } });
  press('Show me');
  await screen.findByText(RULES);
  expect(send).toHaveBeenCalledWith('debrief.selfRate', {
    params: { id: 'a' },
    body: { answer: 4, note: 'I waited.' },
  });
  expect(screen.queryByRole('radio')).toBeNull();
  expect(reads()).toBeTruthy();
  expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
});

test('an answer that did not arrive stays on the page, and one that was given before counts', async () => {
  await show();
  fireEvent.click(await screen.findByRole('radio', { name: 'Badly' }));
  send.mockRejectedValueOnce(refused('DB_UNAVAILABLE'));
  press('Show me');
  await screen.findByText("We can't save right now. Try again in a moment.");
  expect((screen.getByRole('radio', { name: 'Badly' }) as HTMLInputElement).checked).toBe(true);
  expect(send).toHaveBeenLastCalledWith('debrief.selfRate', { params: { id: 'a' }, body: { answer: 1 } });

  send.mockRejectedValueOnce(refused('INVALID_STATE'));
  call.mockResolvedValue(READY);
  press('Show me');
  await screen.findByText(RULES);
  expect(screen.queryByRole('radio')).toBeNull();
});

test('while the feedback is prepared a lamp says so, and it asks every 2 seconds, later every 10', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  call.mockResolvedValue({ ...READY, status: 'preparing' });
  await show();
  await act(() => vi.advanceTimersByTimeAsync(2000));
  expect(screen.getByText('Reading your visit.')).toBeTruthy();
  expect(reads()).toBeTruthy();
  expect(screen.queryByText(RULES)).toBeNull();
  await act(() => vi.advanceTimersByTimeAsync(28_000));
  await screen.findByText('Reading your visit. About 20 seconds.');
  const soon = call.mock.calls.length;
  expect(soon).toBeGreaterThanOrEqual(14);
  await act(() => vi.advanceTimersByTimeAsync(30_000));
  expect(call.mock.calls.length - soon).toBeLessThanOrEqual(5);
  call.mockResolvedValue(READY);
  await act(() => vi.advanceTimersByTimeAsync(10_000));
  await waitFor(() => expect(screen.queryByText(RULES)).toBeTruthy());
  expect(screen.queryByText(/Reading your visit/)).toBeNull();
  // An AI may add to it, so it goes on looking.
  const partial = call.mock.calls.length;
  await act(() => vi.advanceTimersByTimeAsync(10_000));
  expect(call.mock.calls.length).toBeGreaterThan(partial);
  call.mockResolvedValue({ ...READY, status: 'ready' });
  await act(() => vi.advanceTimersByTimeAsync(10_000));
  await waitFor(() => expect(screen.queryByText(RULES)).toBeNull());
  const asked = () => call.mock.calls.filter(([route]) => route === 'debrief.get').length;
  const ready = asked();
  await act(() => vi.advanceTimersByTimeAsync(60_000));
  expect(asked()).toBe(ready);
});

test('with the rules alone it looks for more by itself, but not for ever: on a day without AI calls nothing comes', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  call.mockResolvedValue(READY);
  await show();
  await act(() => vi.advanceTimersByTimeAsync(15 * 60_000));
  const asked = () => call.mock.calls.filter(([route]) => route === 'debrief.get').length;
  const before = asked();
  expect(before).toBeGreaterThan(30);
  await act(() => vi.advanceTimersByTimeAsync(5 * 60_000));
  expect(asked()).toBe(before);
});

test('nobody said a word: nothing is asked, and only where tries count does it say that none was used', async () => {
  call.mockResolvedValue({ ...READY, status: 'ready', selfRating: undefined, nothingSaid: true });
  await show({ spokenTurns: 0 });
  await screen.findByText('Nothing was said on this visit, so there is nothing to look at yet.');
  expect(screen.queryByRole('radio')).toBeNull();
  expect(screen.queryByText('It did not use up a try.')).toBeNull();
  cleanup();
  await show({ spokenTurns: 0, kind: 'assigned', mode: 'independent' });
  await screen.findByText('It did not use up a try.');
  cleanup();
  await show({ kind: 'assigned', mode: 'independent' });
  expect(screen.queryByText('It did not use up a try.')).toBeNull();
});

test('a visit that was given up asks for no feedback, and one that ended badly says that it was enough', async () => {
  await show({ status: 'abandoned' });
  expect(reads()).toBeTruthy();
  expect(call).not.toHaveBeenCalled();
  cleanup();
  await show({ endedAs: 'poor' });
  expect(screen.getByText('He has had enough for today.')).toBeTruthy();
  cleanup();
  await show({ endedAs: 'good' });
  expect(screen.queryByText('He has had enough for today.')).toBeNull();
});

test('without a connection it says so, and the conversation can be read', async () => {
  call.mockRejectedValue(refused('UNREACHABLE'));
  await show();
  await waitFor(() => expect(screen.getAllByRole('status').some((one) => one.textContent !== '')).toBe(true));
  expect(reads()).toBeTruthy();
});

test('whoever is reading the conversation is told that the feedback is there, and is not interrupted', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  call.mockResolvedValue({ ...READY, status: 'preparing' });
  await show();
  await act(() => vi.advanceTimersByTimeAsync(100));
  press('Read the conversation');
  call.mockResolvedValue(READY);
  await act(() => vi.advanceTimersByTimeAsync(2000));
  await screen.findByText('Your feedback is ready.');
  expect(screen.getByText('No bath.')).toBeTruthy();
  press('Show me');
  await screen.findByText(RULES);
});
