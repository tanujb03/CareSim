import { nameKey } from '@caresim/contracts';
import { afterAll, expect, test } from 'vitest';
import { migrate } from '../../data/migrations.ts';
import type { Session } from '../../http/session.ts';
import { newId } from '../../ids.ts';
import { testDatabase } from '../../test/server.ts';
import { createNames, open } from './names.ts';

const { db, close } = await testDatabase();
await migrate(db);
afterAll(() => close());
const { hide } = createNames(db);

async function centreWith(names: readonly string[]): Promise<Session> {
  const centreId = newId();
  for (const name of names)
    await db.collection<{ _id: string }>('memberships').insertOne({
      ...{ _id: newId(), centreId, userId: newId(), login: newId(), name, nameKey: nameKey(name) },
      ...{ roles: ['trainee'], status: 'active', rev: 0 },
    } as { _id: string });
  return { userId: newId(), centreId, roles: ['manager'] };
}

test('a name of the centre that is on no page is hidden, and comes back as the person typed it', async () => {
  const caller = await centreWith(['Rohit More', 'Asha Pawar', 'सीता राणे']);
  const { text, hidden } = await hide(caller, 'Move rohit More to [group 1], then find Aasha');
  expect(text).toBe('Move [person 1] [person 2] to [group 1], then find [person 3]');
  expect(open('Which [person 1]? [person 9]', hidden)).toBe('Which rohit? [person 9]');
  expect(open('[person 3]', hidden)).toBe('Aasha');
});

test('in the other script, with an ending, and again in a later answer with the same mark', async () => {
  const caller = await centreWith(['Asha Pawar', 'Kala Rane']);
  const first = await hide(caller, 'आशाला उद्या हलवा, कल तक');
  expect(first.text).toBe('[person 1]ला उद्या हलवा, कल तक');
  const second = await hide(caller, 'I mean Asha, not Pawar', first.hidden);
  expect(second.text).toBe('I mean [person 1], not [person 2]');
});

test('words of the app stay words, though somebody may be called like that', async () => {
  const caller = await centreWith(['Rohit More', 'Anil Save']);
  expect((await hide(caller, 'show me more and save it')).text).toBe('show me more and save it');
  expect((await hide(caller, 'show me More')).text).toBe('show me [person 1]');
});

test('INV-09 names of another centre are not known here, so nobody learns that they exist', async () => {
  await centreWith(['Mandakini Zope']);
  const caller = await centreWith(['Asha Pawar']);
  const asked = 'Find Mandakini Zope';
  expect(await hide(caller, asked)).toEqual({ text: asked, hidden: {} });
  const { centreId: _, ...nowhere } = caller;
  expect((await hide(nowhere, 'Find Asha')).text).toBe('Find Asha');
});

test('nothing that somebody types can break the search or call up another person', async () => {
  const caller = await centreWith(['Asha Pawar']);
  for (const odd of ['.*', '(((', '[person 1]', '$where', '\\', '|', ''])
    expect((await hide(caller, odd)).text, odd).toBe(odd);
  // A mark that was typed stands for nothing.
  expect(open('[person 1]', (await hide(caller, '[person 1]')).hidden)).toBe('[person 1]');
});
