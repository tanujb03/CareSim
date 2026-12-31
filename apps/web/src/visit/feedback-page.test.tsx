// @vitest-environment happy-dom
import type { Debrief } from '@caresim/contracts';
import { loadMessages } from '@caresim/lang';
import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CallFailed } from '../api/call.ts';
import { createData, ME } from '../api/data.ts';
import { Words } from '../language/words.tsx';
import Feedback from './feedback-page.tsx';
import type { PathMoment } from './other-path.tsx';
import type { Attempt } from './visit.ts';

const { path, send, call } = vi.hoisted(() => ({ path: vi.fn(), send: vi.fn(), call: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: path }));
vi.mock('../api/call.ts', async (original) => ({ ...(await original<object>()), call }));
vi.mock('../api/data.ts', async (original) => ({ ...(await original<object>()), useSend: () => send }));
beforeEach(() => {
  vi.resetAllMocks();
  path.mockReturnValue('/visit/a/after');
});
afterEach(cleanup);

const turn = (n: number, more: Partial<Attempt['turns'][number]> = {}): Attempt['turns'][number] => ({
  ...{ turnId: `t${n}`, n, at: '2026-12-24T10:40:00.000Z', cue: 'wary', text: `Line ${n}` },
  ...{
    reply: { text: `Answer ${n}`, language: 'hi' as const },
    events: [{ event: 'greeted', certainty: 'clear' as const }],
  },
  ...more,
});
const ATTEMPT: Attempt = {
  ...{ id: 'a', kind: 'assigned', mode: 'guided', status: 'debriefed', n: 5, language: 'hi', mood: 2, cue: 'wary' },
  ...{ description: 'He looks away.', spokenTurns: 4, briefing: 'A bath.', ending: 'आज नहीं।', trainers: ['Kavita'] },
  turns: [
    turn(1),
    turn(2, { events: [] }),
    turn(3),
    turn(4, { text: undefined, body: [{ event: 'came_to_level', source: 'button' }] }),
    turn(5),
  ],
  garland: ['half', 'bloom', 'knot', 'bloom', 'droop'],
  opening: { text: 'No bath.', cue: 'wary' },
  scene: { room: 'joshi_room', figures: ['joshi'], people: [{ id: 'joshi', name: 'Mr. Joshi' }] },
};
const MOMENT: PathMoment = {
  ...{ turn: 5, didText: 'You gave an order', betterText: 'If you had asked permission' },
  ...{ trustBefore: 4, trustAfter: 2, trustCould: 5, stepsAfter: 5, stepsCould: 4 },
};
const ORDER = { id: 'p1', turn: 5, title: 'You gave an order', quote: 'Get up.', why: 'An order leaves little room.' };
const FEEDBACK: Debrief = {
  ...{ status: 'ready', version: 1, missedSomething: false },
  wentWell: [{ turn: 2, text: 'You asked an open question.', quote: 'What is it?' }],
  points: [
    { ...ORDER, instead: 'ask before acting', better: 'Shall we go later?' },
    {
      id: 'p2',
      turn: 1,
      title: 'Here you could offer a choice',
      quote: 'Now.',
      why: 'It was sudden.',
      instead: 'offer a choice',
    },
  ],
  safety: [{ turn: 3, quote: 'I hold him.', text: 'Nobody may be held.' }],
  ...{ criteria: [], tips: [], disagreements: [], trainerNotes: [] },
  pathNotTaken: { moments: [MOMENT] },
};

async function show(more: Partial<Debrief> = {}, attempt: Partial<Attempt> = {}) {
  const data = createData();
  data.setQueryData(ME.queryKey, { id: 'asha', active: { id: 'm' } } as never);
  data.setQueryDefaults(ME.queryKey, { staleTime: Number.POSITIVE_INFINITY });
  const start = { ...FEEDBACK, ...more };
  // As on the page: what is saved into the store is shown.
  const Page = () => {
    const { data: now = start } = useQuery<Debrief>({ queryKey: ['feedback', 'asha', 'm', 'a'], enabled: false });
    return <Feedback attempt={{ ...ATTEMPT, ...attempt }} feedback={now} />;
  };
  const { container } = render(
    <QueryClientProvider client={data}>
      <Words language="en" messages={await loadMessages('en')}>
        <Page />
      </Words>
    </QueryClientProvider>,
  );
  return container;
}
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const text = () => document.body.textContent ?? '';

test('the order of design 11.3: what went well, what was not safe, what to work on, the path not taken', async () => {
  await show();
  const parts = ['What went well', 'This was not safe', 'Work on this next', 'The path not taken'];
  const places = parts.map((part) => text().indexOf(part));
  expect(places).not.toContain(-1);
  expect(places).toEqual(places.toSorted((a, b) => a - b));
  expect(screen.getAllByText('AI feedback, not yet reviewed by Kavita')).toHaveLength(2);
  expect(screen.getByRole('heading', { level: 1 }).lang).toBe('hi');
  expect(screen.getByText('Mr. Joshi, 5 turns')).toBeTruthy();
});

test('a flower opens its moment and what there is to say about it, and closes it again', async () => {
  await show();
  expect(screen.queryByText('Line 1')).toBeNull();
  press('Turn 1. No change.');
  expect(screen.getByText('Line 1').lang).toBe('hi');
  expect(screen.getByText('Answer 1')).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Here you could offer a choice' })).toBeTruthy();
  // The heading has said it already.
  expect(screen.queryByText('offer a choice')).toBeNull();
  press('Turn 4. Trust rose.');
  expect(screen.getByText('You came down to eye level.')).toBeTruthy();
  press('Turn 4. Trust rose.');
  expect(screen.queryByText('You came down to eye level.')).toBeNull();
});

test('INV-01 a turn with nothing in it says that something was missed, and never what; any other says nothing', async () => {
  const held = /did not find out, so we can’t tell you everything about this turn/;
  await show();
  press('Turn 2. Trust rose.');
  expect(screen.getByText(held)).toBeTruthy();
  press('Turn 3. Safety concern.');
  expect(screen.queryByText(held)).toBeNull();
  cleanup();
  await show({}, { turns: [turn(1, { events: undefined })], garland: ['half'] });
  press('Turn 1. No change.');
  expect(screen.queryByText(held)).toBeNull();
});

test('one point at a time; a line that is proven stands before what to do', async () => {
  await show();
  expect(screen.getByText('Shall we go later?').closest('dd')?.className).toBe('quote');
  expect(screen.queryByText('ask before acting')).toBeNull();
  expect(screen.getByText('1 of 2 points')).toBeTruthy();
  press('Next point');
  expect(screen.getByText('2 of 2 points')).toBeTruthy();
  press('Next point');
  expect(screen.getByRole('heading', { name: 'You gave an order' })).toBeTruthy();
  cleanup();
  await show({ points: [{ ...ORDER, instead: 'ask before acting' }] });
  // Letters of something said are only for a line to say.
  expect(screen.getByText('ask before acting').closest('dd')?.className).toBe('todo');
  expect(screen.queryByRole('button', { name: 'Next point' })).toBeNull();
});

test('what is not there is not spoken of; what is paused, missed or still to come is', async () => {
  await show({ points: [], wentWell: [], safety: [], pathNotTaken: undefined });
  for (const none of ['What went well', 'This was not safe', 'Work on this next', 'The path not taken'])
    expect(text()).not.toContain(none);
  expect(text()).not.toMatch(/paused|did not find out|still being read/);
  cleanup();
  await show({ status: 'partial', contentSuspended: true, missedSomething: true });
  expect(screen.getByText('This scenario is paused now. Your feedback stays.')).toBeTruthy();
  expect(screen.getByText('There was something on this visit that you did not find out.')).toBeTruthy();
  expect(screen.getByText(/The rest is still being read, and may come later/)).toBeTruthy();
});

test('INV-12 who has reviewed it: nobody yet, one of two, or a trainer with a note', async () => {
  await show({}, { trainers: ['Kavita', 'Meena'] });
  expect(screen.getAllByText('AI feedback, not yet reviewed by Kavita or Meena')).toHaveLength(2);
  cleanup();
  await show({}, { kind: 'free', trainers: undefined });
  expect(screen.getAllByText('AI feedback. No person has reviewed it')).toHaveLength(2);
  cleanup();
  await show({
    reviewed: { by: { id: 'k', name: 'Kavita' }, at: '2026-12-25T10:40:00.000Z' },
    trainerNotes: [{ id: 'n', text: 'You waited well.' }],
  });
  expect(screen.getAllByText('Reviewed by Kavita')).toHaveLength(2);
  expect(screen.getByText('You waited well.')).toBeTruthy();
  // Whoever disagrees now does not wait for an answer any more.
  press('I disagree');
  expect(screen.getByText('Kavita can read this')).toBeTruthy();
});

test('INV-12 a result that the trainer changed stands there with its reason and the first result, and no other goal does', async () => {
  type Goal = Debrief['criteria'][number];
  const goal: Omit<Goal, 'text' | 'source'> = {
    ...{ criterionId: 'c1', result: 'shown', evidence: [{ turn: 1 }], certainty: 'clear', official: false },
  };
  await show({
    criteria: [
      { ...goal, text: 'Asks before acting', source: 'trainer', aiResult: 'partly_shown', reason: 'You asked twice.' },
      { ...goal, criterionId: 'c2', text: 'Gives him time', source: 'trainer', reason: 'You waited.' },
      { ...goal, criterionId: 'c3', text: 'Uses clear steps', source: 'ai' },
    ],
  });
  const rows = within(screen.getByRole('heading', { name: 'What your trainer changed' }).parentElement as HTMLElement);
  expect(rows.getAllByRole('listitem').map(({ textContent }) => textContent)).toEqual([
    'Asks before actingNow: Shown.“You asked twice.”The AI said: Partly shown.',
    'Gives him timeNow: Shown.“You waited.”The AI gave no result.',
  ]);
  expect(screen.queryByText('Uses clear steps')).toBeNull();
  cleanup();
  await show();
  expect(screen.queryByText('What your trainer changed')).toBeNull();
});

test('INV-12 disagreeing: one sentence, sent once, and the point stays with a note', async () => {
  await show();
  press('I disagree');
  const sheet = within(screen.getByRole('dialog', { name: 'You see it differently' }));
  expect(sheet.getByText('You gave an order').tagName).toBe('B');
  expect(sheet.getByText('Kavita reads this first in the review')).toBeTruthy();
  fireEvent.click(sheet.getByRole('button', { name: 'Send to Kavita' }));
  expect(send).not.toHaveBeenCalled();
  const field = sheet.getByRole('textbox');
  // No AI service reads along. The sheet lies outside the page that says so.
  expect(field.closest('[data-private]')).not.toBeNull();
  fireEvent.change(field, { target: { value: ' I had asked twice. ' } });

  // The answer is lost. The same words again are the same disagreement, and other words are another one.
  send.mockRejectedValue(new CallFailed('UNREACHABLE', 'r'));
  fireEvent.click(sheet.getByRole('button', { name: 'Send to Kavita' }));
  await sheet.findByRole('alert');
  fireEvent.click(sheet.getByRole('button', { name: 'Send to Kavita' }));
  await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
  await sheet.findByRole('alert');
  fireEvent.change(field, { target: { value: ' I had asked twice! ' } });
  fireEvent.click(sheet.getByRole('button', { name: 'Send to Kavita' }));
  await waitFor(() => expect(send).toHaveBeenCalledTimes(3));
  await sheet.findByRole('alert');
  const [first, same, other] = send.mock.calls.map(([, { body }]) => body.id);
  expect([same === first, other === first]).toEqual([true, false]);
  fireEvent.change(field, { target: { value: ' I had asked twice. ' } });
  fireEvent.click(sheet.getByRole('button', { name: 'Never mind' }));
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'I disagree' })));
  press('I disagree');
  expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe(' I had asked twice. ');

  const note = 'I had asked twice.';
  const saved = { ...FEEDBACK, disagreements: [{ id: 'd', about: { pointId: 'p1' }, note }] };
  send.mockResolvedValue(saved);
  press('Send to Kavita');
  await screen.findByText('You disagreed. Kavita will answer');
  expect(send).toHaveBeenLastCalledWith('debrief.disagree', {
    params: { id: 'a' },
    body: { id: expect.any(String), about: { pointId: 'p1' }, note },
  });
  expect(screen.queryByRole('dialog')).toBeNull();
  await waitFor(() => expect(document.activeElement?.textContent).toBe('Work on this next'));
  expect(screen.getByRole('heading', { name: 'You gave an order' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'I disagree' })).toBeNull();
  press('Next point');
  expect(screen.getByRole('button', { name: 'I disagree' })).toBeTruthy();
});

test('on free practice it promises no reader, and whoever tries a version out has nobody to disagree with', async () => {
  await show({}, { kind: 'free', trainers: undefined });
  press('I disagree');
  expect(screen.getByText('A trainer reads this only if you share the visit')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Send' })).toBeTruthy();
  cleanup();
  await show({}, { kind: 'preview', trainers: undefined });
  expect(screen.queryByRole('button', { name: 'I disagree' })).toBeNull();
});

test('the path not taken: from the page there, with the numbers of the rules', async () => {
  const pushed = vi.spyOn(window.history, 'pushState');
  await show();
  expect(text()).toContain('Turn 5. Trust fell from 4 to 2. It would have risen to 5.');
  press('Compare the two paths');
  expect(pushed).toHaveBeenCalledWith({ fromFeedback: true }, '', '/visit/a/after/path');
  cleanup();
  path.mockReturnValue('/visit/a/after/path');
  await show();
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('If you had asked permission');
  expect(text()).toContain('You gave an order. Trust fell from 4 to 2.');
  expect(text()).toContain('Trust would have risen to 5. Good care was then 4 good steps away, not 5.');
  expect(text()).toContain('Calculated from the scenario’s own rules. Not a guess, and not AI.');
  const better = within(screen.getByRole('list', { name: 'What could have' }));
  expect(better.getAllByRole('img').map((one) => one.getAttribute('aria-label'))).toEqual([
    ...['Turn 1. No change.', 'Turn 2. Trust rose.', 'Turn 3. Safety concern.', 'Turn 4. Trust rose.'],
    'Turn 5. Trust rose.',
  ]);
});

test.each<[string, Partial<PathMoment>, string]>([
  ['the same number of steps', { stepsCould: 5 }, 'Trust would have risen to 5.'],
  ['more steps', { stepsCould: 6 }, 'Trust would have risen to 5.'],
  ['no number for either', { stepsAfter: undefined, stepsCould: undefined }, 'Trust would have risen to 5.'],
  ['none for the other path', { stepsCould: undefined }, 'Trust would have risen to 5.'],
  [
    'only the other way led there',
    { stepsAfter: undefined, stepsCould: 1 },
    'Trust would have risen to 5. Good care would then have been 1 good step away. After what happened, it could no longer be reached on this visit.',
  ],
  ['trust would have stayed', { trustCould: 4, stepsCould: 5 }, 'Trust would have stayed at 4.'],
  ['trust would have fallen less', { trustCould: 3, stepsCould: 5 }, 'Trust would have fallen only to 3.'],
])('the sentence of the better path: %s', async (_, more, words) => {
  path.mockReturnValue('/visit/a/after/path');
  await show({ pathNotTaken: { moments: [{ ...MOMENT, ...more }] } });
  const all = [...document.querySelectorAll('.path-not-taken .body')].map((one) => one.textContent?.trim());
  expect(all[1]).toBe(words);
});

test('trust that stayed or rose is never said to have fallen, and a moment without a name has a heading', async () => {
  path.mockReturnValue('/visit/a/after/path');
  const same = { ...MOMENT, trustAfter: 4, betterText: undefined };
  await show({ pathNotTaken: { moments: [same, { ...same, turn: 4, trustAfter: 5 }] } });
  expect(text()).toContain('Trust stayed at 4.');
  expect(text()).toContain('Trust rose from 4 to 5.');
  expect(screen.getAllByRole('heading').map((one) => one.textContent)).toEqual([
    'The path not taken',
    'The path not taken',
  ]);
});

test('there was no better path, on both pages; and without a path that address leads back', async () => {
  await show({ pathNotTaken: { nothingBetter: true } });
  expect(screen.getByText('We looked at every turn. There was no better path.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Compare the two paths' })).toBeNull();
  cleanup();
  path.mockReturnValue('/visit/a/after/path');
  await show({ pathNotTaken: { nothingBetter: true } });
  expect(screen.getByText('We looked at every turn. There was no better path.')).toBeTruthy();
  cleanup();
  const replaced = vi.spyOn(window.history, 'replaceState');
  await show({ pathNotTaken: undefined });
  await waitFor(() => expect(replaced).toHaveBeenCalledWith(null, '', '/visit/a/after'));
  expect(screen.getByText('What went well')).toBeTruthy();
});

test('no sentence of these pages says or suggests that somebody should have been convinced', async () => {
  const { feedback, disagree, path: other } = await loadMessages('en');
  const all = JSON.stringify([feedback, disagree, other]);
  expect(all).not.toMatch(/convinc|persuad|should have|should’ve|had to|failed|bath|he agree|she agree|they agree/i);
});
