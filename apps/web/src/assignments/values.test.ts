import { expect, test } from 'vitest';
import { fitting, keeping, type Values } from './values.ts';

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
