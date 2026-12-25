import { afterAll, afterEach, describe, expect, test } from 'vitest';
import { setNow } from '../../clock.ts';
import { migrate } from '../../data/migrations.ts';
import { system } from '../../data/repository.ts';
import { newId } from '../../ids.ts';
import { newPhone, PASSWORD, signInServer } from '../../test/people.ts';
import { testDatabase } from '../../test/server.ts';
import { createRecovery } from './recovery.ts';
import { identityRepo } from './repo.ts';

const database = await testDatabase();
const { db } = database;
await migrate(db);
const { server, person, joins, giveCode } = await signInServer(database);
const recovery = createRecovery(database);
const phone = () => newPhone(server);
const NEXT = 'another long password';

afterEach(() => setNow());
afterAll(async () => {
  await server.close();
  await database.close();
});

const email = () => `${newId()}@example.org`;
const staff = (more = {}) => person({ login: email(), secret: PASSWORD, roles: ['trainer'], ...more });
/** In no centre any more. */
async function left() {
  const who = await staff();
  await db.collection('memberships').updateOne({ userId: who.userId }, { $set: { status: 'removed' } });
  return who;
}
const statusOf = async (answer: Promise<{ status: number; answer: { code?: string } | undefined }>) => {
  const { status, answer: said } = await answer;
  return said?.code ?? status;
};

describe('pnpm operator', () => {
  test('makes the operator of the platform: the code works once, on the page for a first sign-in', async () => {
    const login = email();
    const { code, until } = await recovery.operator(` ${login.toUpperCase()} `, 'Tanuj Bhide');
    expect(until.getTime() - Date.now()).toBeLessThanOrEqual(24 * 3_600_000);
    const saved = await system(db, 'users').findOne({ login });
    expect(JSON.stringify(saved)).not.toContain(code);
    const mine = phone();
    const { status, answer } = await mine.activate(login, code, NEXT);
    expect(status).toBe(200);
    expect(answer.allowed).toContain('centres.create');
    expect(answer.memberships).toEqual([]);
    expect(await statusOf(phone().activate(login, code, PASSWORD))).toBe('CODE_INVALID');
    expect(await statusOf(phone().signIn(login, NEXT))).toBe(200);
  });

  test('gives the operator a new code: the old password and every sign-in end at once', async () => {
    const { login } = await person({ login: email(), secret: PASSWORD, operator: true });
    const old = phone();
    await old.signIn(login, PASSWORD);
    const { code } = await recovery.operator(login, '');
    expect(await statusOf(old.get('/me'))).toBe('UNAUTHENTICATED');
    expect(await statusOf(phone().signIn(login, PASSWORD))).toBe('BAD_CREDENTIALS');
    expect(await statusOf(phone().activate(login, code, NEXT))).toBe(200);
  });

  test('a second code ends the first one, and each lasts a day', async () => {
    const { login } = await left();
    const first = await recovery.forgotten(login);
    const second = await recovery.forgotten(login);
    expect(await statusOf(phone().activate(login, first.code, NEXT))).toBe('CODE_INVALID');
    setNow(new Date(Date.now() + 25 * 3_600_000));
    expect(await statusOf(phone().activate(login, second.code, NEXT))).toBe('CODE_INVALID');
    setNow();
    expect(await statusOf(phone().activate(login, second.code, NEXT))).toBe(200);
  });

  test('after twenty wrong tries the right code is worth nothing', async () => {
    const { login } = await left();
    const { code } = await recovery.forgotten(login);
    const wrong = code === 'AAAAAA' ? 'BBBBBB' : 'AAAAAA';
    expect(await statusOf(phone().activate(login, wrong, NEXT))).toBe('CODE_INVALID');
    // The others straight at the database: the limits for one address and one login would stop them earlier.
    const more = await Promise.all(Array.from({ length: 25 }, () => identityRepo(db).tryRecovery(login)));
    expect(more.filter(Boolean)).toHaveLength(19);
    expect(await statusOf(phone().activate(login, code, NEXT))).toBe('CODE_INVALID');
  });

  test('of two people with the same code at once, one gets in', async () => {
    const { login } = await left();
    const { code } = await recovery.forgotten(login);
    const both = [NEXT, PASSWORD].map((secret) => statusOf(phone().activate(login, code, secret)));
    expect((await Promise.all(both)).sort()).toEqual([200, 'CODE_INVALID']);
  });

  test('helps who works in no centre or in two, and sends everybody else to their centre', async () => {
    const inOne = await staff();
    await expect(recovery.forgotten(inOne.login)).rejects.toThrow('A manager there gives them a new sign-in code');
    await joins({ userId: inOne.userId, centreId: newId(), membershipId: newId(), roles: ['trainer'] });
    expect((await recovery.look(inOne.login))?.centres).toHaveLength(2);
    const { code } = await recovery.forgotten(inOne.login);
    expect(await statusOf(phone().activate(inOne.login, code, NEXT))).toBe(200);

    await expect(recovery.forgotten('SHAKTI-0417')).rejects.toThrow('not an email address');
    await expect(recovery.forgotten(email())).rejects.toThrow('Nobody has this email address');
    const { login } = await person({ login: email(), code: 'ABC234', roles: ['trainer'] });
    await expect(recovery.forgotten(login)).rejects.toThrow('never had a password');
    await expect(recovery.operator(email(), ' ')).rejects.toThrow('needs a name');
  });

  test('INV-09 while the code waits, no code of a centre sets a new password', async () => {
    const { login, userId } = await left();
    const { code } = await recovery.forgotten(login);
    const attacker = { userId, centreId: newId(), membershipId: newId() };
    await joins({ ...attacker, roles: ['trainer'], status: 'invited' });
    await giveCode({ ...attacker, login }, 'ABC234');
    expect(await statusOf(phone().activate(login, 'ABC234', NEXT))).toBe('CODE_INVALID');
    expect(await statusOf(phone().activate(login, code, NEXT))).toBe(200);
    // The invitation is still there, for whoever knows the new password.
    expect(await statusOf(phone().activate(login, 'ABC234', NEXT))).toBe(200);
  });

  test('an email that a wrong invitation took goes to its owner, without anything of the other person', async () => {
    const wrong = await left();
    const users = system(db, 'users');
    await users.updateOne({ _id: wrong.userId }, { $set: { settings: { theme: 'evening' } } });
    const invitation = { userId: wrong.userId, centreId: newId(), membershipId: newId() };
    await joins({ ...invitation, roles: ['trainer'], status: 'invited' });
    await giveCode({ ...invitation, login: wrong.login }, 'ABC234');

    const { code } = await recovery.emailTaken(wrong.login, 'मीरा कुलकर्णी');
    expect(await statusOf(phone().signIn(wrong.login, PASSWORD))).toBe('BAD_CREDENTIALS');
    const owner = phone();
    const { status, answer } = await owner.activate(wrong.login, code, NEXT);
    expect(status).toBe(200);
    expect(answer).toMatchObject({ name: 'मीरा कुलकर्णी', memberships: [], settings: { theme: 'auto' } });
    expect(answer.id).not.toBe(wrong.userId);
    // What the centre meant for this email is the owner's now.
    expect((await phone().activate(wrong.login, 'ABC234', NEXT)).answer.active.id).toBe(invitation.membershipId);
    expect((await users.findOne({ _id: wrong.userId }))?.login).toBe(`gone:${wrong.userId}`);
  });

  test('an email that somebody uses at work, or that is the operator’s, is not taken from them', async () => {
    const { login } = await staff();
    await expect(recovery.emailTaken(login, 'Meera')).rejects.toThrow('First that centre removes them');
    const operator = await person({ login: email(), secret: PASSWORD, operator: true });
    await expect(recovery.emailTaken(operator.login, 'Meera')).rejects.toThrow('operator of the platform');
    expect(await statusOf(phone().signIn(login, PASSWORD))).toBe(200);
  });

  test('a first secret from a centre’s code ends a code that still waits', async () => {
    const wrong = await left();
    const invitation = { userId: wrong.userId, centreId: newId(), membershipId: newId() };
    await joins({ ...invitation, roles: ['trainer'], status: 'invited' });
    await giveCode({ ...invitation, login: wrong.login }, 'ABC234');
    const { code } = await recovery.emailTaken(wrong.login, 'Meera');
    expect(await statusOf(phone().activate(wrong.login, 'ABC234', NEXT))).toBe(200);
    expect(await statusOf(phone().activate(wrong.login, code, PASSWORD))).toBe('CODE_INVALID');
  });
});
