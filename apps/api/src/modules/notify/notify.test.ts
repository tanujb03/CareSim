import type { Notification } from '@caresim/contracts';
import { afterAll, expect, test, vi } from 'vitest';
import { createMessages } from '../../data/messages.ts';
import { migrate } from '../../data/migrations.ts';
import { newId } from '../../ids.ts';
import { centreTools, result } from '../../test/centre.ts';
import { signInServer } from '../../test/people.ts';
import { testDatabase } from '../../test/server.ts';

// Which languages are ready changes nothing here, so these tests may choose all of them.
vi.mock(import('@caresim/lang'), async (original) => {
  const lang = await original();
  return { ...lang, READY_LANGUAGES: lang.LANGUAGES };
});

const database = await testDatabase();
const { db } = database;
await migrate(db);
const { server, person } = await signInServer(database);
const { staff, saved } = centreTools({ db, server, person });
const { send } = createMessages(db);
afterAll(async () => {
  await server.close();
  await database.close();
});

const nobody = {};
const reviewed = (trainer = 'Kavita') =>
  ({ kind: 'visit_reviewed', values: { trainer }, link: `/visit/${newId()}/after` }) as const;
const ready = { kind: 'visit_ready', values: {}, link: '/visits' } as const;

test('messages come newest first, in pages, and only one’s own', async () => {
  const [me, other] = [await staff(['trainee']), await staff(['trainee'])];
  await send(nobody, [me.userId, other.userId, me.userId], reviewed());
  await send(nobody, [me.userId], ready);
  await send(nobody, [], ready);
  const { items, next } = (await me.phone.get('/notifications?limit=1')).answer;
  expect(items).toEqual([
    {
      ...{ id: expect.any(String), kind: 'visit_ready', text: 'A new visit is ready', link: '/visits' },
      at: expect.any(String),
      read: false,
    },
  ]);
  const rest = (await me.phone.get(`/notifications?limit=1&cursor=${next}`)).answer;
  expect(rest.items.map(({ text }: Notification) => text)).toEqual(['Kavita reviewed your visit']);
  expect(rest).not.toHaveProperty('next');
  expect((await other.phone.get('/notifications')).answer.items).toHaveLength(1);
  expect((await me.phone.get('/me')).answer.unread).toBe(2);
});

test('some are marked as read, or all, and the number left comes back', async () => {
  const [me, other] = [await staff(['trainer']), await staff(['trainer'])];
  for (const name of ['A', 'B', 'C']) await send(nobody, [me.userId, other.userId], reviewed(name));
  const list = async (query = '') => (await me.phone.get(`/notifications${query}`)).answer.items as Notification[];
  const [newest, second] = await list();
  if (!newest || !second) throw new Error('three messages');
  const read = async (body: object) => await me.phone.post('/notifications/read', body);
  expect((await read({ ids: [newest.id, newest.id] })).answer).toEqual({ unread: 2 });
  expect((await read({ ids: [newest.id] })).answer).toEqual({ unread: 2 });
  expect((await list('?unread=true')).map(({ text }) => text)).toEqual([
    'B reviewed your visit',
    'A reviewed your visit',
  ]);
  expect((await list('?unread=false')).map(({ id }) => id)).toEqual([newest.id]);

  // Someone else's does not exist, and then none of the named ones is marked.
  const [theirs] = (await other.phone.get('/notifications')).answer.items as Notification[];
  expect(result(await read({ ids: [second.id, theirs?.id] }))).toEqual([404, 'NOT_FOUND']);
  expect(await saved('notifications', second.id)).toMatchObject({ read: false });
  expect((await read({ all: true })).answer).toEqual({ unread: 0 });
  expect((await other.phone.get('/me')).answer.unread).toBe(3);
  for (const wrong of [{}, { ids: [] }, { all: false }, { all: true, ids: [second.id] }])
    expect(result(await read(wrong))).toEqual([400, 'VALIDATION_FAILED']);
});

test('the words are made when it is read, and a name is never read as words', async () => {
  const { phone, userId } = await staff(['trainee']);
  await send(nobody, [userId], reviewed('{trainer} $& <b>'));
  await phone.call('PATCH', '/me', { language: 'hi' });
  const [message] = (await phone.get('/notifications')).answer.items as Notification[];
  // No Hindi words yet, so the gap can be seen.
  expect(message?.text).toBe('[EN] {trainer} $& <b> reviewed your visit');
});

test('what it is about comes in the reader’s language, or else in English', async () => {
  const { phone, userId } = await staff(['trainee']);
  await send(nobody, [userId], { ...reviewed(), about: { en: 'Mr. Joshi', mr: 'जोशी आजोबा' } });
  const about = async () => (await phone.get('/notifications')).answer.items[0].about;
  expect(await about()).toBe('Mr. Joshi');
  await phone.call('PATCH', '/me', { language: 'mr' });
  expect(await about()).toBe('जोशी आजोबा');
  await phone.call('PATCH', '/me', { language: 'hi' });
  expect(await about()).toBe('Mr. Joshi');
});

test('what a guest’s visit brings about, only that visit sees (INV-22)', async () => {
  const { phone, userId } = await staff(['trainee']);
  await send({ guestVisit: newId() }, [userId], ready);
  expect((await phone.get('/notifications')).answer.items).toEqual([]);
});
