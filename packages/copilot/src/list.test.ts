import { ROUTES } from '@caresim/contracts';
import { expect, test } from 'vitest';
import { CONTROLS as COMMON, control, type NamedControl, namedControl } from './list.ts';
import { REVIEW } from './review.ts';
import { STUDIO } from './studio.ts';

const CONTROLS = { ...COMMON, ...STUDIO, ...REVIEW };
const all = Object.entries(CONTROLS) as [keyof typeof CONTROLS, NamedControl][];

test('INV-10 a control is critical exactly when its route is, and closed where the Copilot may not use the route', () => {
  for (const [name, { route, path, risk, closed }] of all) {
    expect(risk === 'critical', name).toBe(route !== undefined && ROUTES[route].critical);
    expect(path, name).toBe(risk === 'critical' && route ? ROUTES[route].path : undefined);
    if (route && ROUTES[route].copilot === 'never') expect(closed, name).toBe(true);
  }
});

test('INV-10 a risk that is not the one of the route does not compile', () => {
  const path = '/api/v1/people';
  const right: NamedControl = { route: 'people.invite', path, risk: 'critical' };
  // @ts-expect-error a critical control says the address of its route, or its item could not be compared
  const noAddress: NamedControl = { route: 'people.invite', risk: 'critical' };
  // @ts-expect-error and not the address of another one
  const otherAddress: NamedControl = { route: 'people.remove', path, risk: 'critical' };
  // @ts-expect-error a critical route needs a critical control
  const tooLow: NamedControl = { route: 'people.invite', path, risk: 'change' };
  // @ts-expect-error a route that is not critical cannot have one
  const tooHigh: NamedControl = { route: 'me.update', risk: 'critical' };
  // @ts-expect-error without a route there is nothing to confirm
  const without: NamedControl = { risk: 'critical' };
  // @ts-expect-error the Copilot may never use this route, so the control must be closed to it
  const open: NamedControl = { route: 'auth.signIn', risk: 'safe' };
  expect([right, noAddress, otherAddress, tooLow, tooHigh, without, open]).toHaveLength(7);
});

test('nothing on the pages for signing in, and nothing beside a sign-in code, is open to the Copilot', () => {
  const pages = all.filter(([name]) => /^(signIn|activate|security|newCode|cards)\./.test(name));
  expect(pages.length).toBeGreaterThan(5);
  for (const [name, { closed }] of pages) expect(closed, name).toBe(true);
});

test('an item of a list has the entry of its list, and nothing else is found', () => {
  expect(control('messages.open', '0193f2a0-1111')).toEqual({
    id: 'messages.open.0193f2a0-1111',
    risk: 'safe',
  });
  expect(namedControl('messages.open.0193f2a0-1111')).toBe(CONTROLS['messages.open']);
  for (const id of ['', 'messages', 'messages.other', 'toString', 'constructor.x'])
    expect(namedControl(id), id).toBeUndefined();
});

test('no two lists have a control of the same name', () => {
  const lists = [COMMON, STUDIO, REVIEW].map((list) => Object.keys(list).length);
  expect(Object.keys(CONTROLS)).toHaveLength(lists.reduce((sum, n) => sum + n));
  expect(namedControl('studio.fact.tell.fact_1')).toBe(STUDIO['studio.fact.tell']);
});
