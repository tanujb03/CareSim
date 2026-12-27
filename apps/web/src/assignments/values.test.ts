import { loadMessages } from '@caresim/lang';
import { createTranslator } from 'use-intl';
import { expect, test } from 'vitest';
import { fitting, keeping, lineOf, type Values } from './values.ts';

const guided: Values = {
  ...{ batchId: 'b', recipientIds: null, mode: 'guided', languages: ['en'], inputs: 'both', due: '2026-12-31' },
  ...{ limit: 5, camera: 'presence', supervised: true },
};

test('a guided visit is sent without what only an independent one has, and the form keeps it', () => {
  const sent = fitting(guided);
  expect(sent).toMatchObject({ limit: null, camera: 'off', supervised: false });
  expect(keeping(sent, guided)).toEqual(guided);
});

test('of an independent visit the form shows what was saved', () => {
  const saved: Values = { ...guided, mode: 'independent', limit: 2, camera: 'off', supervised: false };
  expect(fitting(saved)).toBe(saved);
  expect(keeping(saved, guided)).toBe(saved);
});

test('the line under the title says whether a visit is open, and its last day, ahead or over', async () => {
  const messages = await loadMessages('en');
  const t = createTranslator({ locale: 'en', messages, namespace: 'assignments' });
  const says = (status: 'open' | 'closed', hasPassed: boolean) =>
    t(lineOf(status, hasPassed), { day: '3 January 2027' });
  expect(says('open', false)).toBe('Open until 3 January 2027');
  expect(says('open', true)).toBe('Open. It was due 3 January 2027');
  expect(says('closed', false)).toBe('Closed. Its last day is 3 January 2027');
  expect(says('closed', true)).toBe('Closed. Its last day was 3 January 2027');
});
