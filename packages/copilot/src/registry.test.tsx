// @vitest-environment happy-dom
import { CopilotScreen, LIMITS } from '@caresim/contracts';
import { Button, ControlListProvider, TextField, WordsProvider } from '@caresim/ui';
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, test } from 'vitest';
import { control } from './list.ts';
import { createRegistry } from './registry.ts';
import { useControl } from './use-control.ts';

afterEach(cleanup);

function show(children: ReactNode) {
  const list = createRegistry();
  const all = (inside: ReactNode) => (
    <WordsProvider say={(word) => word}>
      <ControlListProvider list={list}>{inside}</ControlListProvider>
    </WordsProvider>
  );
  const { rerender } = render(all(children));
  return { list, change: (next: ReactNode) => rerender(all(next)) };
}

test('what is on the page is in the list, with its present state, and goes when it goes', () => {
  const button = (why?: string) => <Button control={control('visits.practise')} label="Practise" disabledWhy={why} />;
  const { list, change } = show(button());
  const shown = {
    ...{ id: 'visits.practise', label: 'Practise', kind: 'button', risk: 'safe', state: { disabled: false } },
    describe: 'Opens free practice.',
  };
  expect(list.shown()).toEqual([shown]);
  change(button('Closed until your visit is done'));
  expect(list.shown()).toEqual([{ ...shown, state: { disabled: true, why: 'Closed until your visit is done' } }]);
  expect(list.find('visits.practise')?.disabledWhy).toBe('Closed until your visit is done');
  change(null);
  expect([list.shown(), list.find('visits.practise')]).toEqual([[], undefined]);
});

test('an element of our own registers with the same hook, and carries its marks', () => {
  function Row() {
    return <a href="/visits" {...useControl('messages.open', { label: 'Reviewed', kind: 'list item' }, '7')} />;
  }
  const { list } = show(<Row />);
  expect(list.shown()).toMatchObject([{ id: 'messages.open.7', kind: 'list_item', label: 'Reviewed' }]);
  expect(screen.getByRole('link').dataset).toMatchObject({ control: 'messages.open.7', risk: 'safe' });
});

test('the Copilot is not shown what is closed to it, nor a name that is not in the list', () => {
  const { list } = show(
    <>
      <TextField control={control('signIn.id')} label="Your ID" value="SHAKTI-0417" onChange={() => {}} />
      <Button control={{ id: 'made.up', risk: 'safe', describe: 'Unknown' }} label="Unknown" />
    </>,
  );
  expect(list.find('signIn.id')?.label).toBe('Your ID');
  expect(list.find('signIn.id')?.value).toBeUndefined();
  expect(list.shown()).toEqual([]);
});

test('long words are cut to what the API takes, by letters as a person sees them', () => {
  const list = createRegistry();
  const [long, joined] = ['क्षि'.repeat(LIMITS.controlLabel + 50), `e${'\u0301'.repeat(5000)}`];
  list.register({ ...control('me.language'), label: long, kind: 'choice', value: joined, disabledWhy: long });
  const [shown] = list.shown();
  expect(Array.from(new Intl.Segmenter().segment(shown?.label ?? ''))).toHaveLength(LIMITS.controlLabel);
  const page = { page: '/me', text: '', language: 'en', controls: list.shown() };
  expect(CopilotScreen.safeParse(page).error).toBeUndefined();
});

test('a control that came back under its name is not taken away with the old one', () => {
  const list = createRegistry();
  const entry = { ...control('me.sound'), label: 'Sounds', kind: 'switch' as const };
  const takeAway = list.register(entry);
  list.register({ ...entry, value: 'on' });
  takeAway();
  expect(list.find('me.sound')?.value).toBe('on');
});
