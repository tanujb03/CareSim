import type { ClientSession } from 'mongodb';
import { afterAll, afterEach, describe, expect, test } from 'vitest';
import { setNow } from '../../clock.ts';
import { migrate } from '../../data/migrations.ts';
import { system } from '../../data/repository.ts';
import { newId } from '../../ids.ts';
import { newPhone, PASSWORD, signInServer } from '../../test/people.ts';
import { testDatabase } from '../../test/server.ts';
import { createRecovery } from './recovery.ts';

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
/** Something happens after the first question, and just before anything is written. */
const justBefore = (change: () => Promise<void>): typeof database.client =>
  Object.create(database.client, {
    withSession: {
      value: async (work: (session: ClientSession) => Promise<unknown>) => {
        await change();
        return database.client.withSession(work);
      },
    },
  });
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

  test('strangers closed the operator’s login to new devices: the code opens it again', async () => {
    const { login } = await person({ login: email(), secret: PASSWORD, operator: true });
    // Ten in a minute is the most for one login, and twenty close it.
    for (const minutes of [0, 2, 4]) {
      setNow(new Date(Date.now() + minutes * 60_000));
      await Promise.all(Array.from({ length: 9 }, () => phone().signIn(login, 'a wrong password')));
    }
    setNow(new Date(Date.now() + 6 * 60_000));
    expect(await statusOf(phone().signIn(login, PASSWORD))).toBe('SIGN_IN_LOCKED');
    const { code } = await recovery.operator(login, '');
    expect(await statusOf(phone().activate(login, code, NEXT))).toBe(200);
    expect(await statusOf(phone().signIn(login, NEXT))).toBe(200);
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

  test('wrong tries of a stranger do not use the code up', async () => {
    const { login } = await left();
    const { code } = await recovery.forgotten(login);
    const wrong = code === 'AAAAAA' ? 'BBBBBB' : 'AAAAAA';
    for (const minutes of [0, 2, 4]) {
      setNow(new Date(Date.now() + minutes * 60_000));
      const tries = Array.from({ length: 9 }, () => statusOf(phone().activate(login, wrong, NEXT)));
      expect(new Set(await Promise.all(tries))).toEqual(new Set(['CODE_INVALID']));
    }
    setNow(new Date(Date.now() + 6 * 60_000));
    expect(await statusOf(phone().activate(login, code, NEXT))).toBe(200);
  });

  test('a wrong code asks the database as much for a login that does not exist', async () => {
    const { login } = await left();
    const waiting = await left();
    await recovery.forgotten(waiting.login);
    const asked = [];
    for (const one of [email(), login, waiting.login]) {
      let count = 0;
      const heard = ({ commandName }: { commandName: string }) => {
        if (['find', 'findAndModify', 'update', 'insert', 'aggregate'].includes(commandName)) count += 1;
      };
      database.client.on('commandStarted', heard);
      expect(await statusOf(phone().activate(one, 'AAAAAA', NEXT))).toBe('CODE_INVALID');
      database.client.off('commandStarted', heard);
      asked.push(count);
    }
    expect(asked[0]).toBeGreaterThan(0);
    expect(new Set(asked).size).toBe(1);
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

  describe('somebody who works in one centre', () => {
    const manager = (centreId?: string, more = {}) =>
      staff({ roles: ['manager'], ...(centreId === undefined ? {} : { centreId }), ...more });
    const SENT_AWAY = 'A manager there gives them a new sign-in code';

    test('is helped if they are its only active manager: signed out everywhere, and the code sets a new password', async () => {
      const { login, centreId } = await manager(undefined, { roles: ['trainer', 'manager'] });
      await staff({ centreId });
      const old = phone();
      await old.signIn(login, PASSWORD);
      expect(await recovery.look(login)).toMatchObject({ onlyManager: true, centres: [expect.any(String)] });
      const { code } = await recovery.forgotten(login);
      expect(await statusOf(old.get('/me'))).toBe('UNAUTHENTICATED');
      expect(await statusOf(phone().signIn(login, PASSWORD))).toBe('BAD_CREDENTIALS');
      const { status, answer } = await phone().activate(login, code, NEXT);
      expect([status, answer.active.roles]).toEqual([200, ['trainer', 'manager']]);
    });

    test('is sent to the other manager if there is one', async () => {
      const one = await manager();
      const two = await manager(one.centreId);
      for (const { login } of [one, two]) {
        expect((await recovery.look(login))?.onlyManager).toBe(false);
        await expect(recovery.forgotten(login)).rejects.toThrow(SENT_AWAY);
        expect(await statusOf(phone().signIn(login, PASSWORD))).toBe(200);
      }
    });

    test('is helped if the other one was only invited, or was removed, or manages another centre', async () => {
      const one = await manager();
      await manager(one.centreId, { code: 'ABC234' });
      const gone = await manager(one.centreId);
      await db.collection('memberships').updateOne({ userId: gone.userId }, { $set: { status: 'removed' } });
      await manager();
      const { code } = await recovery.forgotten(one.login);
      expect(await statusOf(phone().activate(one.login, code, NEXT))).toBe(200);
    });

    test('is not helped as a trainer, also when nobody manages the centre', async () => {
      const { login } = await staff();
      expect((await recovery.look(login))?.onlyManager).toBe(false);
      await expect(recovery.forgotten(login)).rejects.toThrow(SENT_AWAY);
      expect(await statusOf(phone().signIn(login, PASSWORD))).toBe(200);
    });

    test('who manages two centres alone is not "the only manager": those are two centres, and they are helped as such', async () => {
      const one = await manager();
      await joins({ userId: one.userId, centreId: newId(), membershipId: newId(), roles: ['manager'] });
      const known = await recovery.look(one.login);
      expect([known?.onlyManager, known?.centres.length]).toEqual([false, 2]);
    });

    test('is not helped if at this very moment a second manager starts, or they manage another centre instead', async () => {
      const also = async ({ centreId }: { centreId: string }) => void (await manager(centreId));
      const elsewhere = async ({ userId }: { userId: string }) => {
        await db.collection('memberships').updateOne({ userId }, { $set: { status: 'removed' } });
        await joins({ userId, centreId: newId(), membershipId: newId(), roles: ['manager'] });
      };
      for (const change of [also, elsewhere]) {
        const who = await manager();
        const late = createRecovery({ client: justBefore(() => change(who)), db });
        await expect(late.forgotten(who.login)).rejects.toThrow('changed at this very moment');
        expect(await statusOf(phone().signIn(who.login, PASSWORD))).toBe(200);
        expect(await system(db, 'users').findOne({ _id: who.userId })).not.toHaveProperty('recovery');
      }
    });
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
    // What the centre meant for this email is the owner's now, but its old code is worth nothing. A new one opens it.
    expect(await statusOf(phone().activate(wrong.login, 'ABC234', NEXT))).toBe('CODE_INVALID');
    await giveCode({ ...invitation, login: wrong.login }, 'DEF567');
    expect((await phone().activate(wrong.login, 'DEF567', NEXT)).answer.active.id).toBe(invitation.membershipId);
    expect((await users.findOne({ _id: wrong.userId }))?.login).toBe(`gone:${wrong.userId}`);
  });

  test('an email that somebody uses at work, or that is the operator’s, is not taken from them', async () => {
    const { login } = await staff();
    await expect(recovery.emailTaken(login, 'Meera')).rejects.toThrow('First that centre removes them');
    const operator = await person({ login: email(), secret: PASSWORD, operator: true });
    await expect(recovery.emailTaken(operator.login, 'Meera')).rejects.toThrow('operator of the platform');
    expect(await statusOf(phone().signIn(login, PASSWORD))).toBe(200);
  });

  test('INV-09 the owner of a taken email comes first: no code of a centre sets their password before them', async () => {
    const wrong = await left();
    const { code } = await recovery.emailTaken(wrong.login, 'Meera');
    const owner = await system(db, 'users').findOne({ login: wrong.login });
    // Whoever sent the wrong invitation sends another one.
    const again = { userId: owner?._id ?? '', centreId: newId(), membershipId: newId() };
    await joins({ ...again, roles: ['trainer'], status: 'invited' });
    await giveCode({ ...again, login: wrong.login }, 'ABC234');
    expect(await statusOf(phone().activate(wrong.login, 'ABC234', PASSWORD))).toBe('CODE_INVALID');
    expect(await statusOf(phone().activate(wrong.login, code, NEXT))).toBe(200);
  });

  test('their place in a batch goes to the owner of the email too', async () => {
    const wrong = await left();
    const invitation = { userId: wrong.userId, centreId: newId(), membershipId: newId() };
    await joins({ ...invitation, roles: ['trainer'], status: 'invited' });
    const [batchId, other] = [newId(), newId()];
    const batches = db.collection<{ _id: string; trainerIds: string[]; memberIds: string[]; rev: number }>('batches');
    const batch = { centreId: invitation.centreId, name: 'Batch 1', status: 'active', rev: 3, memberIds: [other] };
    await batches.insertOne({ _id: batchId, ...batch, trainerIds: [other, wrong.userId] });
    await db
      .collection<{ _id: string }>('memberships')
      .updateOne({ _id: invitation.membershipId }, { $set: { invitedTo: batchId } });
    await recovery.emailTaken(wrong.login, 'Meera');
    const owner = await system(db, 'users').findOne({ login: wrong.login });
    expect(await batches.findOne({ _id: batchId })).toMatchObject({
      ...{ trainerIds: [other, owner?._id], memberIds: [other], rev: 4 },
    });
  });

  test('also if they were moved to another batch since. An archived one keeps its list', async () => {
    const wrong = await left();
    const [invited, centreId] = [newId(), newId()];
    const at = { userId: wrong.userId, centreId, membershipId: invited };
    await joins({ ...at, roles: ['trainee'], status: 'invited' });
    const batches = db.collection<{ _id: string; memberIds: string[] }>('batches');
    const make = async (status: string, centre = centreId) => {
      const batch = { centreId: centre, name: 'Batch', status, rev: 0, trainerIds: [] };
      const { insertedId } = await batches.insertOne({ _id: newId(), ...batch, memberIds: [wrong.userId] });
      return insertedId;
    };
    const [first, now, old, elsewhere] = [
      newId(),
      await make('active'),
      await make('archived'),
      await make('active', newId()),
    ];
    await db.collection<{ _id: string }>('memberships').updateOne({ _id: invited }, { $set: { invitedTo: first } });
    await recovery.emailTaken(wrong.login, 'Meera');
    const owner = await system(db, 'users').findOne({ login: wrong.login });
    const membersOf = async (id: string) => (await batches.findOne({ _id: id }))?.memberIds;
    expect(await membersOf(now)).toEqual([owner?._id]);
    expect([await membersOf(old), await membersOf(elsewhere)]).toEqual([[wrong.userId], [wrong.userId]]);
  });

  test('an invitation that is accepted at this very moment stops both, and nothing is changed', async () => {
    for (const how of ['forgotten', 'emailTaken'] as const) {
      const who = await left();
      const joining = { userId: who.userId, centreId: newId(), membershipId: newId(), roles: ['trainer' as const] };
      const late = createRecovery({ client: justBefore(() => joins(joining)), db });
      await expect(late[how](who.login, 'Meera')).rejects.toThrow('changed at this very moment');
      expect(await statusOf(phone().signIn(who.login, PASSWORD))).toBe(200);
    }
  });
});
