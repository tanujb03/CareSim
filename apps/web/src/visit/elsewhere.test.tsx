// @vitest-environment happy-dom
import type { Me } from '@caresim/contracts';
import { loadMessages } from '@caresim/lang';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { CallFailed } from '../api/call.ts';
import { ME } from '../api/data.ts';
import { Words } from '../language/words.tsx';
import { Elsewhere } from './elsewhere.tsx';
import type { Standing, Visit } from './visit.ts';

afterEach(cleanup);

const PIN = '482915';
const AWAY = { at: 'elsewhere', startedAt: '2026-12-27T10:40:00.000Z' } as const;

async function show(standing: Extract<Standing, { at: 'elsewhere' }>, who: Partial<Me> = {}) {
  const move = vi.fn(async (_: { secret: string; reason: string }) => {});
  const data = new QueryClient();
  const active = { id: 'a', centre: 'Shakti', roles: ['trainee'] };
  data.setQueryData(ME.queryKey, { id: 'me', active, secret: 'pin', sharedPhone: false, ...who } as Me);
  data.setQueryDefaults(ME.queryKey, { staleTime: Number.POSITIVE_INFINITY });
  render(
    <QueryClientProvider client={data}>
      <Words language="en" messages={await loadMessages('en')}>
        <Elsewhere standing={standing} visit={{ move } as unknown as Visit} isNews={false} />
      </Words>
    </QueryClientProvider>,
  );
  return move;
}
const reason = () => screen.getByLabelText<HTMLSelectElement>('Why are you moving it?');
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

test('no reason is chosen for anybody: without one nothing is sent, and the field is marked and has the focus', async () => {
  const move = await show(AWAY);
  expect(reason().selectedOptions[0]?.textContent).toBe('Choose a reason');
  fireEvent.change(screen.getByLabelText(/^Your PIN/), { target: { value: PIN } });
  press('Bring it here');
  expect(move).not.toHaveBeenCalled();
  expect(reason().getAttribute('aria-invalid')).toBe('true');
  expect(document.activeElement).toBe(reason());
  // The PIN that was typed stays.
  fireEvent.change(reason(), { target: { value: 'network' } });
  expect(reason().getAttribute('aria-invalid')).toBeNull();
  press('Bring it here');
  await waitFor(() => expect(move).toHaveBeenCalledExactlyOnceWith({ secret: PIN, reason: 'network' }));
});

test('without a PIN nothing is sent, and the PIN has the focus', async () => {
  const move = await show(AWAY);
  fireEvent.change(reason(), { target: { value: 'battery' } });
  press('Bring it here');
  expect(move).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(screen.getByLabelText(/^Your PIN/));
});

test('a wrong PIN says so, empties the field and keeps the reason', async () => {
  const move = await show(AWAY);
  move.mockRejectedValueOnce(new CallFailed('BAD_CREDENTIALS', 'x', { triesLeft: 4 }));
  fireEvent.change(reason(), { target: { value: 'battery' } });
  fireEvent.change(screen.getByLabelText(/^Your PIN/), { target: { value: '111222' } });
  press('Bring it here');
  await screen.findByText('This is not your PIN. Check it and try again.');
  expect(screen.getByLabelText<HTMLInputElement>(/^Your PIN/).value).toBe('');
  expect(reason().value).toBe('battery');
});

test('no connection: it says so, and the same press again is enough', async () => {
  const move = await show(AWAY);
  move.mockRejectedValueOnce(new CallFailed('UNREACHABLE', 'x'));
  fireEvent.change(reason(), { target: { value: 'battery' } });
  fireEvent.change(screen.getByLabelText(/^Your PIN/), { target: { value: PIN } });
  press('Bring it here');
  await screen.findByText(/^We can’t reach CareSim/);
  press('Bring it here');
  await waitFor(() => expect(move).toHaveBeenCalledTimes(2));
  expect(move).toHaveBeenLastCalledWith({ secret: PIN, reason: 'battery' });
});

test('half a PIN: the field is marked, and has the focus', async () => {
  const move = await show(AWAY);
  const fields = [{ field: 'secret', problem: 'invalid_format' }];
  move.mockRejectedValueOnce(new CallFailed('VALIDATION_FAILED', 'x', { fields }));
  fireEvent.change(reason(), { target: { value: 'battery' } });
  fireEvent.change(screen.getByLabelText(/^Your PIN/), { target: { value: '482' } });
  press('Bring it here');
  const box = screen.getByLabelText<HTMLInputElement>(/^Your PIN/);
  await waitFor(() => expect(box.getAttribute('aria-invalid')).toBe('true'));
  expect([document.activeElement, box.value]).toEqual([box, '482']);
});

test('the same browser: no question about the reason, and it says that a tab was closed', async () => {
  const move = await show({ ...AWAY, sameBrowser: true });
  expect(screen.queryByLabelText('Why are you moving it?')).toBeNull();
  expect(screen.queryByText(/your trainer/i)).toBeNull();
  fireEvent.change(screen.getByLabelText(/^Your PIN/), { target: { value: PIN } });
  press('Carry on');
  await waitFor(() => expect(move).toHaveBeenCalledExactlyOnceWith({ secret: PIN, reason: 'closed_tab' }));
});

test('somebody with an email is asked for the password', async () => {
  await show(AWAY, { secret: 'password' });
  expect(screen.getByLabelText('Your password').getAttribute('type')).toBe('password');
});

test('a trainee who is a trainer as well may move it', async () => {
  await show(AWAY, { active: { id: 'a', centre: 'Shakti', roles: ['trainee', 'trainer'] } });
  expect(screen.getByRole('button', { name: 'Bring it here' })).toBeDefined();
});

test('whoever is no trainee cannot move it, and finds a way out', async () => {
  await show(AWAY, { active: { id: 'a', centre: 'Shakti', roles: ['trainer'] } });
  expect(screen.getByRole('heading').textContent).toBe('This visit is open somewhere else');
  expect(screen.queryByRole('button')).toBeNull();
  expect(screen.getByRole('link').getAttribute('href')).toBe('/');
});
