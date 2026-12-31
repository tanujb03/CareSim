// @vitest-environment happy-dom
import { CopilotScreen, LIMITS } from '@caresim/contracts';
import { Button, ControlListProvider, TextField, WordsProvider } from '@caresim/ui';
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, expect, test } from 'vitest';
import { DESCRIBE, shownControls } from './describe.ts';
import { CONTROLS as COMMON, control, type NamedControl } from './list.ts';
import { createRegistry } from './registry.ts';
import { REVIEW } from './review.ts';
import { STUDIO } from './studio.ts';
import { useControl } from './use-control.ts';

const CONTROLS = { ...COMMON, ...STUDIO, ...REVIEW };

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
  expect(shownControls(list.entries())).toEqual([shown]);
  change(button('Closed until your visit is done'));
  expect(shownControls(list.entries())).toEqual([
    { ...shown, state: { disabled: true, why: 'Closed until your visit is done' } },
  ]);
  expect(list.find('visits.practise')?.disabledWhy).toBe('Closed until your visit is done');
  change(null);
  expect([shownControls(list.entries()), list.find('visits.practise')]).toEqual([[], undefined]);
});

test('an element of our own registers with the same hook, and carries its marks', () => {
  function Row() {
    return <a href="/visits" {...useControl('messages.open', { label: 'Reviewed', kind: 'list item' }, '7')} />;
  }
  const { list } = show(<Row />);
  expect(shownControls(list.entries())).toMatchObject([
    { id: 'messages.open.7', kind: 'list_item', label: 'Reviewed' },
  ]);
  expect(screen.getByRole('link').dataset).toMatchObject({ control: 'messages.open.7', risk: 'safe' });
});

test('the Copilot is not shown what is closed to it, nor a name that is not in the list', () => {
  const { list } = show(
    <>
      <TextField control={control('signIn.id')} label="Your ID" value="SHAKTI-0417" onChange={() => {}} />
      <Button control={{ id: 'made.up', risk: 'safe' }} label="Unknown" />
    </>,
  );
  expect(list.find('signIn.id')?.label).toBe('Your ID');
  expect(list.find('signIn.id')?.value).toBeUndefined();
  expect(shownControls(list.entries())).toEqual([]);
});

test('long words are cut to what the API takes, by letters as a person sees them', () => {
  const list = createRegistry();
  const [long, joined] = ['क्षि'.repeat(LIMITS.controlLabel + 50), `e${'\u0301'.repeat(5000)}`];
  list.register({ ...control('me.language'), label: long, kind: 'choice', value: joined, disabledWhy: long });
  const [shown] = shownControls(list.entries());
  expect(Array.from(new Intl.Segmenter().segment(shown?.label ?? ''))).toHaveLength(LIMITS.controlLabel);
  const page = { page: '/me', text: '', language: 'en', controls: shownControls(list.entries()) };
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

test('the Copilot gets a sentence for every control that is open to it, and none for the others', () => {
  const list = createRegistry();
  const open = Object.entries<NamedControl>(CONTROLS).flatMap(([name, { closed }]) => (closed ? [] : [name]));
  for (const [name, { risk }] of Object.entries(CONTROLS))
    list.register({ id: name, risk, label: name, kind: 'button' });
  const shown = shownControls(list.entries());
  expect(shown.map(({ id }) => id)).toEqual(open);
  expect(Object.keys(DESCRIBE).sort()).toEqual(open.sort());
  for (const { id, describe } of shown) expect(describe, id).toMatch(/^[A-Z].{8,}\.$/);
});
