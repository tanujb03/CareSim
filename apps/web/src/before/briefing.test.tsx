// @vitest-environment happy-dom
import { loadMessages } from '@caresim/lang';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { CallFailed } from '../api/call.ts';
import { Words } from '../language/words.tsx';
import { deviceKeys } from '../visit/device-keys.ts';
import { Briefing } from './briefing.tsx';

const { push, send } = vi.hoisted(() => ({ push: vi.fn(), send: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('../api/data.ts', async (original) => ({ ...(await original<object>()), useSend: () => send }));
beforeEach(() => void vi.resetAllMocks());
afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

async function show(more: Partial<ComponentProps<typeof Briefing>> = {}) {
  render(
    <Words language="en" messages={await loadMessages('en')}>
      <Briefing
        back="/visits"
        people={[{ name: 'Mr. Joshi', age: 78 }]}
        briefing="He lives in Pune."
        contentNote={undefined}
        practise={[]}
        languages={['en', 'hi']}
        own="mr"
        hints="Hints"
        readers="Kavita can read this visit"
        recorded={['What you write', 'When you go on']}
        what={{ kind: 'assigned', assignmentId: 'set' }}
        {...more}
      />
    </Words>,
  );
}
const goIn = () => fireEvent.click(screen.getByRole('button', { name: 'Knock and go in' }));
const bodies = () => send.mock.calls.map(([, { body }]) => body);

test('INV-20 it always says that nobody has reviewed the content, and what is recorded, before anything starts', async () => {
  await show();
  expect(screen.getByText('Demonstration content, not clinically reviewed')).toBeTruthy();
  expect(screen.getByText('What you write')).toBeTruthy();
  expect(screen.getByText('When you go on')).toBeTruthy();
  expect(send).not.toHaveBeenCalled();
});

test('goes in with the language that was chosen, and keeps the key of this device', async () => {
  send.mockResolvedValue({ id: 'visit', deviceKey: 'abc', deviceNo: 1 });
  await show();
  expect(screen.getByText('Mr. Joshi speaks English')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Change' }));
  fireEvent.click(screen.getByRole('radio', { name: 'Hindi' }));
  expect(screen.getByText('Mr. Joshi speaks Hindi')).toBeTruthy();
  goIn();
  await waitFor(() => expect(push).toHaveBeenCalledExactlyOnceWith('/visit/visit'));
  expect(bodies()).toEqual([{ id: expect.any(String), kind: 'assigned', assignmentId: 'set', language: 'hi' }]);
  expect(deviceKeys.of('visit')).toEqual({ key: 'abc', no: 1 });
});

test('a start whose answer was lost is asked for again as the same one, and another choice is another one', async () => {
  send.mockRejectedValue(new CallFailed('UNREACHABLE', ''));
  await show();
  goIn();
  await screen.findByRole('alert');
  await waitFor(() => expect(screen.getByRole('alert').textContent).not.toBe(''));
  goIn();
  await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
  fireEvent.click(screen.getByRole('button', { name: 'Change' }));
  fireEvent.click(screen.getByRole('radio', { name: 'Hindi' }));
  await waitFor(() => expect(screen.getByRole('alert').textContent).not.toBe(''));
  goIn();
  await waitFor(() => expect(send).toHaveBeenCalledTimes(3));
  const [first, second, third] = bodies();
  expect(second).toEqual(first);
  expect(third.id).not.toBe(first.id);
});

test('one that is open already leads there', async () => {
  send.mockRejectedValue(new CallFailed('ATTEMPT_OPEN', '', { attemptId: 'other' }));
  await show();
  goIn();
  await waitFor(() => expect(push).toHaveBeenCalledExactlyOnceWith('/visit/other'));
});

test('the class code: six digits, also when it is pasted as it is shown', async () => {
  send.mockResolvedValue({ id: 'visit', deviceKey: 'abc', deviceNo: 1 });
  await show({ needsCode: true });
  const field = screen.getByLabelText<HTMLInputElement>('Class code');
  expect(field.inputMode).toBe('numeric');
  fireEvent.change(field, { target: { value: '482 9157' } });
  expect(field.value).toBe('482915');
  goIn();
  await waitFor(() => expect(bodies()[0]?.classCode).toBe('482915'));
});

test('closed while the page was open: it says what to do', async () => {
  send.mockRejectedValue(new CallFailed('ASSIGNMENT_CLOSED', ''));
  await show();
  goIn();
  const words = 'Your trainer has closed this. Ask them if you need it open again.';
  await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(words));
});

test('a closed one says so, and nobody can go in or choose a language', async () => {
  await show({ closed: 'Your trainer has closed this.' });
  expect(screen.queryByRole('button', { name: 'Change' })).toBeNull();
  expect(screen.getByRole('alert').textContent).toBe('Your trainer has closed this.');
  expect(screen.queryByRole('button', { name: 'Knock and go in' })).toBeNull();
});
