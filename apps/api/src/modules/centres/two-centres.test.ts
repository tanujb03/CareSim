import { afterAll, afterEach, describe, expect, test } from 'vitest';
import { setNow } from '../../clock.ts';
import { migrate } from '../../data/migrations.ts';
import { system } from '../../data/repository.ts';
import { newId } from '../../ids.ts';
import { centreTools, email, result, trainee } from '../../test/centre.ts';
import { PASSWORD, signInServer } from '../../test/people.ts';
import { testDatabase } from '../../test/server.ts';
import { createRecovery } from '../identity/recovery.ts';

const database = await testDatabase();
const { db } = database;
await migrate(db);
const { server, person, joins } = await signInServer(database);
const tools = centreTools({ db, server, person });
const { newVisitor, raw, saved, membership, staff, batch, page, invitedBy } = tools;
const { invite, rename, setRoles, remove, reset } = tools;
afterEach(() => setNow());
afterAll(async () => {
  await server.close();
  await database.close();
});

describe('INV-09: one login, two centres', () => {
  /** Works in centre A. The manager of centre B, who is up to no good, invites their email and holds the code. */
  async function attack() {
    const victim = await staff(['manager']);
    const attacker = await staff(['manager']);
    const asked = trainee({ name: 'Anybody', roles: ['trainer'], email: victim.login });
    const { code } = await invitedBy(attacker.phone, asked);
    return { victim, attacker, code, membershipId: asked.id };
  }
  /** Everything of the victim is as it was, and their own password still opens it. */
  async function isUntouched(victim: Awaited<ReturnType<typeof staff>>) {
    const { answer } = await victim.phone.get('/me');
    expect(answer.memberships.map((m: { id: string }) => m.id)).toEqual([victim.membershipId]);
    expect((await newVisitor().signIn(victim.login, PASSWORD)).status).toBe(200);
  }

  test('INV-09: a corrected name is this centre’s alone, and nobody can tell that they work elsewhere too', async () => {
    const [here, there] = [await staff(['manager']), await staff(['manager'])];
    const joined = async (status: string) => {
      const who = await staff(['trainer'], { centreId: here.centreId, name: 'Asha Pawr' });
      const second = { userId: who.userId, centreId: there.centreId, membershipId: newId() };
      await joins({ ...second, roles: ['trainer'], status }, 'Asha P.');
      return { ...who, second };
    };
    const [works, invited, left] = [await joined('active'), await joined('invited'), await joined('removed')];
    const onlyHere = await staff(['trainer'], { centreId: here.centreId, name: 'Asha Pawr' });
    const nameOf = async (who: typeof onlyHere) => (await who.phone.get('/me')).answer.name;
    const logOf = async () => (await there.phone.get('/audit')).answer;

    for (const who of [works, invited, left]) {
      const [before, log] = [await membership(who.second), await logOf()];
      const { status, answer } = await rename(here.phone, who.membershipId, 'Asha Pawar');
      expect([status, answer.name]).toEqual([200, 'Asha Pawar']);
      // The other centre has everything as it was, and reads nothing about it.
      expect(await membership(who.second)).toEqual(before);
      expect(await logOf()).toEqual(log);
    }
    // Where they work or are invited too, their own name stays theirs. Elsewhere it is over.
    expect([await nameOf(works), await nameOf(invited), await nameOf(left)]).toEqual([
      ...['Asha Pawr', 'Asha Pawr', 'Asha Pawar'],
    ]);

    // What this manager gets back, and what is in the log, is the same for somebody who works only here.
    const { answer } = await rename(here.phone, onlyHere.membershipId, 'Asha Pawar');
    expect(await nameOf(onlyHere)).toBe('Asha Pawar');
    const shapeOf = ({ id: _, email: __, ...rest }: Record<string, unknown>) => rest;
    expect(shapeOf(answer)).toEqual(shapeOf((await here.phone.get(`/people/${works.membershipId}`)).answer));
    const entries = (await here.phone.get('/audit?action=people.rename')).answer.items;
    const about = (id: string) => {
      const { before, after } = entries.find(({ target }: { target: { id: string } }) => target.id === id);
      return { before, after };
    };
    expect(about(works.membershipId)).toEqual(about(onlyHere.membershipId));

    // Somebody of another centre does not exist here, by the ID that they have there.
    expect(result(await rename(here.phone, works.second.membershipId, 'Mine now'))).toEqual([404, 'NOT_FOUND']);
    expect((await membership(works.second))?.name).toBe('Asha P.');
  });

  test('INV-09: inviting a stranger gives no power over their own name, and the manager cannot tell', async () => {
    const { phone } = await staff(['manager']);
    const nobody = await staff(['trainer'], { name: 'Meera Kulkarni' });
    await raw('memberships').deleteOne({ _id: nobody.membershipId });
    const operator = await person({ login: email(), secret: PASSWORD, operator: true, name: 'Tanuj Bhide' });
    const fresh = await person({ login: email(), operator: true, code: 'ABC234', name: 'New Operator' });
    const names = async () => {
      const saved = await raw('users').find({ _id: { $in: [nobody, operator, fresh].map(({ userId }) => userId) } });
      return (await saved.toArray()).map(({ name }) => name).sort();
    };
    for (const { login } of [nobody, operator, fresh]) {
      const { membershipId } = await invitedBy(phone, trainee({ name: 'Asha', roles: ['trainer'], email: login }));
      const { status, answer } = await rename(phone, membershipId, 'Changed by a stranger');
      expect([status, answer.name]).toEqual([200, 'Changed by a stranger']);
    }
    expect(await names()).toEqual(['Meera Kulkarni', 'New Operator', 'Tanuj Bhide']);
  });

  test('INV-09: nor over the own name of somebody whose login "pnpm operator" made, and who has no password yet', async () => {
    const [before, { phone }] = [await staff(['trainer']), await staff(['manager'])];
    await raw('memberships').deleteOne({ _id: before.membershipId });
    await createRecovery(database).emailTaken(before.login, 'Meera Kulkarni');
    const owner = async () => system(db, 'users').findOne({ login: before.login });
    expect(await owner()).toMatchObject({ name: 'Meera Kulkarni', recovery: {} });
    expect(await owner()).not.toHaveProperty('secretHash');
    const { membershipId } = await invitedBy(phone, trainee({ roles: ['trainer'], email: before.login }));
    const { status, answer } = await rename(phone, membershipId, 'Changed by a stranger');
    expect([status, answer.name]).toEqual([200, 'Changed by a stranger']);
    expect((await owner())?.name).toBe('Meera Kulkarni');
  });

  test('INV-09, 1: a code opens the centre that made it, and no other', async () => {
    const [a, b] = [await staff(['manager']), await staff(['manager'])];
    const login = email();
    const first = await invitedBy(a.phone, trainee({ roles: ['manager'], email: login }));
    // A second invitation does not break the first: each centre has its own code.
    const second = await invitedBy(b.phone, trainee({ roles: ['trainer'], email: login }));
    const phone = newVisitor();
    const { status, answer } = await phone.activate(login, second.code, 'the first password');
    expect([status, answer.memberships.length, answer.active.id]).toEqual([200, 1, second.membershipId]);
    expect(await membership(first)).toMatchObject({ status: 'invited' });
    const switched = await phone.post('/me/membership', { membershipId: first.membershipId });
    expect(switched.answer.code).toBe('NOT_FOUND');
    // Used up here, and never worth anything there.
    expect(result(await newVisitor().activate(login, second.code, 'the first password'))).toEqual([
      401,
      'CODE_INVALID',
    ]);
    const both = await phone.activate(login, first.code, 'the first password');
    expect(both.answer.memberships).toHaveLength(2);
    expect(both.answer.active.id).toBe(first.membershipId);
  });

  test('INV-09, 2: whoever has a password must know it. The code alone gives nothing', async () => {
    const { victim, code, membershipId } = await attack();
    const mine = newVisitor();
    const heard = [];
    for (let i = 0; i < 6; i++)
      heard.push((await mine.activate(victim.login, code, `a password of my own ${i}`)).answer.code);
    // Counted as wrong tries at the password, so the code cannot be used to guess it either.
    expect(heard).toEqual([...Array(5).fill('CODE_INVALID'), 'RATE_LIMITED']);
    expect(mine.jar.has('cs_session')).toBe(false);
    expect((await mine.activate(victim.login, code, PASSWORD)).answer.code).toBe('RATE_LIMITED');
    expect(await saved('memberships', membershipId)).toMatchObject({ status: 'invited' });
    await isUntouched(victim);
  });

  // More than twenty passwords are checked, and each check is slow on purpose.
  test('INV-09, 2: twenty wrong passwords close it to unknown devices, as at the door', {
    timeout: 15_000,
  }, async () => {
    const { victim, code } = await attack();
    const start = Date.now();
    const heard = [];
    for (let i = 0; i < 22; i++) {
      setNow(new Date(start + i * 7 * 60_000));
      heard.push((await newVisitor().activate(victim.login, code, 'not the password')).answer.code);
    }
    expect(heard).toEqual([...Array(20).fill('CODE_INVALID'), 'RATE_LIMITED', 'RATE_LIMITED']);
    expect((await newVisitor().signIn(victim.login, PASSWORD)).answer.code).toBe('SIGN_IN_LOCKED');
    // Not on the victim's own device.
    expect((await victim.phone.signIn(victim.login, PASSWORD)).status).toBe(200);
  });

  test('INV-09, 2: with the password they have, they accept. No device is signed out', async () => {
    const { victim, attacker, code, membershipId } = await attack();
    const before = (await system(db, 'users').findOne({ _id: victim.userId }))?.secretHash;
    const laptop = newVisitor();
    const { status, answer } = await laptop.activate(victim.login, code, PASSWORD);
    expect([status, answer.active.id, answer.memberships.length]).toEqual([200, membershipId, 2]);
    expect((await victim.phone.get('/me')).status).toBe(200);
    expect((await system(db, 'users').findOne({ _id: victim.userId }))?.secretHash).toBe(before);
    expect((await page(attacker.phone, { q: victim.login })).map((p) => p.status)).toEqual(['active']);
  });

  test('INV-09, 3: the answer does not tell that an email is used elsewhere', async () => {
    const victim = await staff(['manager'], { name: 'Kavita Deshmukh' });
    const attacker = await staff(['manager']);
    const seen: string[] = [];
    for (const login of [victim.login, email()]) {
      const asked = trainee({ name: 'Anybody', roles: ['trainer'], email: login });
      const invited = await invite(attacker.phone, [asked]);
      const again = await invite(attacker.phone, [asked]);
      const read = await attacker.phone.get(`/people/${asked.id}`);
      const renewed = await reset(attacker.phone, asked.id);
      const all = JSON.stringify([invited, again, read, renewed].map((r) => [r.status, r.answer]));
      seen.push(
        all
          .replaceAll(login, 'EMAIL')
          .replaceAll(asked.id, 'ID')
          .replace(/"code":"\w{6}"/g, '"code":"CODE"'),
      );
    }
    expect(seen[0]).toContain('"status":"invited"');
    expect(seen[0]).not.toContain('Kavita');
    expect(seen[1]).toBe(seen[0]);
    await isUntouched(victim);
  });

  test('INV-09, 4: nobody is reset by one of two centres, and never the operator', async () => {
    const attacker = await staff(['manager']);
    const both = await staff(['manager']);
    const second = { userId: both.userId, centreId: attacker.centreId, membershipId: newId() };
    await joins({ ...second, roles: ['trainer'] });
    const operator = await person({ login: email(), secret: PASSWORD, operator: true });
    const theirs = { userId: operator.userId, centreId: attacker.centreId, membershipId: newId() };
    await joins({ ...theirs, roles: ['trainer'] });
    for (const { membershipId } of [second, theirs]) {
      const { status, answer } = await reset(attacker.phone, membershipId);
      expect([status, answer.code, answer.details]).toEqual([409, 'INVALID_STATE', { status: 'active' }]);
      expect((await saved('memberships', membershipId))?.code).toBeUndefined();
    }
    expect((await both.phone.get('/me')).status).toBe(200);
    expect((await newVisitor().signIn(operator.login, PASSWORD)).status).toBe(200);
  });

  test('INV-09, 4: for someone who has not accepted, a new code is only a new invitation', async () => {
    const { victim, attacker, code, membershipId } = await attack();
    const { status, answer } = await reset(attacker.phone, membershipId);
    expect(status).toBe(201);
    expect((await victim.phone.get('/me')).status).toBe(200);
    for (const each of [code, answer.code])
      expect((await newVisitor().activate(victim.login, each, 'my own password')).answer.code).toBe('CODE_INVALID');
    await isUntouched(victim);
    expect((await newVisitor().activate(victim.login, answer.code, PASSWORD)).status).toBe(200);
  });

  test('INV-09, 4: an invitation from elsewhere cannot use the moment of a reset', async () => {
    const { victim, code, membershipId } = await attack();
    const manager = await staff(['manager'], { centreId: victim.centreId });
    const renewed = await reset(manager.phone, victim.membershipId);
    expect(renewed.status).toBe(201);
    // The old password has ended, and only the code of the reset sets a new one.
    for (const secret of ['my own password', PASSWORD])
      expect((await newVisitor().activate(victim.login, code, secret)).answer.code).toBe('CODE_INVALID');
    expect((await newVisitor().signIn(victim.login, PASSWORD)).answer.code).toBe('BAD_CREDENTIALS');
    const { answer } = await newVisitor().activate(victim.login, renewed.answer.code, 'the new password');
    expect(answer.memberships.map((m: { id: string }) => m.id)).toEqual([victim.membershipId]);
    expect(await saved('memberships', membershipId)).toMatchObject({ status: 'invited' });
  });

  test('INV-09, 4: after a reset and a removal, an invitation from elsewhere still does not open the account', async () => {
    const { victim, code } = await attack();
    const manager = await staff(['manager'], { centreId: victim.centreId });
    await reset(manager.phone, victim.membershipId);
    expect((await remove(manager.phone, victim.membershipId)).status).toBe(200);
    // They work nowhere now, but what they did before is still theirs.
    expect((await newVisitor().activate(victim.login, code, 'my own password')).answer.code).toBe('CODE_INVALID');
  });

  test('INV-09, 4: the centre that ended the secret may invite again with a new one, and no other centre', async () => {
    const { victim, attacker, code } = await attack();
    const manager = await staff(['manager'], { centreId: victim.centreId });
    await reset(manager.phone, victim.membershipId);
    await remove(manager.phone, victim.membershipId);
    const back = await invitedBy(manager.phone, trainee({ roles: ['trainer'], email: victim.login }));
    const again = await reset(attacker.phone, (await page(attacker.phone, { q: victim.login }))[0]?.id ?? '');
    for (const theirs of [code, again.answer.code])
      expect((await newVisitor().activate(victim.login, theirs, 'my own password')).answer.code).toBe('CODE_INVALID');
    const { status, answer } = await newVisitor().activate(victim.login, back.code, 'the new password');
    expect([status, answer.memberships.map((m: { id: string }) => m.id)]).toEqual([200, [back.membershipId]]);
    expect((await newVisitor().signIn(victim.login, 'the new password')).status).toBe(200);
    // From now on it is a secret like any other.
    expect((await newVisitor().activate(victim.login, again.answer.code, 'my own password')).answer.code).toBe(
      'CODE_INVALID',
    );
  });

  test('INV-09, 4: not when they work elsewhere by then, and not for a secret that nobody ended', async () => {
    const manager = await staff(['manager']);
    const invitedAgain = async (ended: boolean) => {
      const who = await staff(['trainer'], { centreId: manager.centreId });
      if (ended) await reset(manager.phone, who.membershipId);
      await remove(manager.phone, who.membershipId);
      return { ...who, ...(await invitedBy(manager.phone, trainee({ roles: ['trainer'], email: who.login }))) };
    };
    const [elsewhere, kept] = [await invitedAgain(true), await invitedAgain(false)];
    await joins({ userId: elsewhere.userId, centreId: newId(), membershipId: newId(), roles: ['manager'] });
    for (const { login, code } of [elsewhere, kept])
      expect((await newVisitor().activate(login, code, 'my own password')).answer.code).toBe('CODE_INVALID');
    expect((await newVisitor().activate(kept.login, kept.code, PASSWORD)).status).toBe(200);
  });

  /** A trainee with an email, whose password a trainer has set and still knows. */
  async function knownToTrainer() {
    const trainer = await staff(['trainer']);
    const { centreId } = trainer;
    const manager = await staff(['manager'], { centreId });
    const who = await person({ login: email(), secret: PASSWORD, centreId });
    await batch(centreId, [trainer], [who]);
    const { answer } = await reset(trainer.phone, who.membershipId);
    const known = 'the trainer knows this';
    const thief = newVisitor();
    expect((await thief.activate(who.login, answer.code, known)).status).toBe(200);
    /** What the trainer may do with it, in any centre. */
    const roles = async () => {
      const phone = newVisitor();
      const { status, answer: me } = await phone.signIn(who.login, known);
      return status === 200 ? me.memberships.flatMap((m: { roles: string[] }) => m.roles) : [];
    };
    return { centreId, manager, who, known, thief, roles };
  }

  test('INV-09, 5: nor after they were removed and invited again as staff', async () => {
    const { manager, who, known, roles } = await knownToTrainer();
    await remove(manager.phone, who.membershipId);
    const back = await invitedBy(manager.phone, trainee({ roles: ['manager'], email: who.login }));
    expect((await newVisitor().activate(who.login, back.code, known)).answer.code).toBe('CODE_INVALID');
    expect(await roles()).toEqual([]);
    // They come in as a trainee. Then becoming staff ends the password, and the manager gives a code.
    await remove(manager.phone, back.membershipId);
    const learns = await invitedBy(manager.phone, trainee({ email: who.login }));
    expect((await newVisitor().activate(who.login, learns.code, known)).status).toBe(200);
    expect((await setRoles(manager.phone, learns.membershipId, ['manager'])).status).toBe(200);
    expect(await roles()).toEqual([]);
    const { answer } = await reset(manager.phone, learns.membershipId);
    expect((await newVisitor().activate(who.login, answer.code, 'nobody else knows')).status).toBe(200);
  });

  test('INV-09, 5: nor in another centre, invited as staff or made staff there', async () => {
    const { who, known, roles } = await knownToTrainer();
    const other = await staff(['manager']);
    const asStaff = await invitedBy(other.phone, trainee({ roles: ['manager'], email: who.login }));
    expect((await newVisitor().activate(who.login, asStaff.code, known)).answer.code).toBe('CODE_INVALID');
    const third = await staff(['manager']);
    const learns = await invitedBy(third.phone, trainee({ email: who.login }));
    expect((await newVisitor().activate(who.login, learns.code, known)).status).toBe(200);
    const refused = await setRoles(third.phone, learns.membershipId, ['manager']);
    expect(refused.answer.details.fields).toEqual([{ field: 'roles', problem: 'in_two_centres' }]);
    expect(await roles()).toEqual(['trainee', 'trainee']);
  });

  test('INV-09, 5: nor when the trainer changes that password. A code from the manager ends it', async () => {
    const { manager, who, known, thief } = await knownToTrainer();
    expect((await thief.post('/me/secret', { current: known, next: 'changed by the trainer' })).status).toBe(204);
    expect((await setRoles(manager.phone, who.membershipId, ['manager'])).status).toBe(200);
    expect((await thief.get('/me')).status).toBe(401);
    // Someone whom the manager reset keeps their own password when they become staff.
    const second = await knownToTrainer();
    const { answer } = await reset(second.manager.phone, second.who.membershipId);
    const own = newVisitor();
    await own.activate(second.who.login, answer.code, 'nobody else knows');
    expect((await setRoles(second.manager.phone, second.who.membershipId, ['manager'])).status).toBe(200);
    expect((await own.get('/me')).answer.active.roles).toEqual(['manager']);
  });

  test('INV-09, 5: learning together in an active batch gives a trainer nothing', async () => {
    const trainer = await staff(['trainer', 'trainee']);
    const who = await person({ centreId: trainer.centreId });
    await batch(trainer.centreId, [trainer], [who], { status: 'archived' });
    await batch(trainer.centreId, [], [trainer, who]);
    expect(result(await reset(trainer.phone, who.membershipId))).toEqual([403, 'FORBIDDEN']);
  });

  test('INV-09, 5: an archived batch can be read, but only the manager resets its trainees', async () => {
    const trainer = await staff(['trainer']);
    const manager = await staff(['manager'], { centreId: trainer.centreId });
    const who = await person({ centreId: trainer.centreId });
    await batch(trainer.centreId, [trainer], [who], { status: 'archived' });
    expect((await trainer.phone.get(`/people/${who.membershipId}`)).status).toBe(200);
    expect(result(await reset(trainer.phone, who.membershipId))).toEqual([403, 'FORBIDDEN']);
    expect((await system(db, 'users').findOne({ _id: who.userId }))?.secretEndedAt).toBeUndefined();
    expect((await reset(manager.phone, who.membershipId)).status).toBe(201);
  });

  test('INV-09, 4: the code of a reset is worth nothing once the person works in a second centre', async () => {
    const attacker = await staff(['manager']);
    const who = await staff(['trainer'], { centreId: attacker.centreId });
    const { answer } = await reset(attacker.phone, who.membershipId);
    await joins({ userId: who.userId, centreId: newId(), membershipId: newId(), roles: ['manager'] });
    expect((await newVisitor().activate(who.login, answer.code, 'my own password')).answer.code).toBe('CODE_INVALID');
    expect((await system(db, 'users').findOne({ _id: who.userId }))?.secretEndedAt).toBeInstanceOf(Date);
  });

  test('INV-09, 5: a trainer resets the trainees of their own batches, never staff', async () => {
    const trainer = await staff(['trainer']);
    const { centreId } = trainer;
    const [own, other, promoted] = [
      await person({ centreId }),
      await person({ centreId }),
      await person({ centreId, roles: ['trainee', 'manager'] }),
    ];
    const [manager, colleague] = [await staff(['manager'], { centreId }), await staff(['trainer'], { centreId })];
    await batch(centreId, [trainer, colleague], [own, promoted]);
    await batch(centreId, [colleague], [other]);
    expect((await reset(trainer.phone, own.membershipId)).status).toBe(201);
    expect(result(await reset(trainer.phone, promoted.membershipId))).toEqual([403, 'FORBIDDEN']);
    for (const { membershipId } of [other, manager, colleague, trainer])
      expect(result(await reset(trainer.phone, membershipId))).toEqual([404, 'NOT_FOUND']);
    for (const who of [other, promoted, manager, colleague]) {
      expect((await membership(who))?.code).toBeUndefined();
      expect((await system(db, 'users').findOne({ _id: who.userId }))?.secretEndedAt).toBeUndefined();
    }
  });

  test('INV-09, 5: a code that a trainer made for a trainee does not open a manager', async () => {
    const trainer = await staff(['trainer']);
    const manager = await staff(['manager'], { centreId: trainer.centreId });
    const login = email();
    const invited = await invitedBy(manager.phone, trainee({ email: login }));
    const active = await person({ login: email(), secret: PASSWORD, centreId: trainer.centreId });
    const userId = String((await membership(invited))?.userId);
    await batch(trainer.centreId, [trainer], [{ userId }, active]);
    for (const who of [invited, active]) {
      const { answer } = await reset(trainer.phone, who.membershipId);
      expect((await setRoles(manager.phone, who.membershipId, ['manager'])).status).toBe(200);
      const { code } = (await newVisitor().activate(who.login, answer.code, 'my own password')).answer;
      expect(code).toBe('CODE_INVALID');
    }
  });

  test('INV-09, 5: nor does the password that a trainer set with it before', async () => {
    const trainer = await staff(['trainer']);
    const manager = await staff(['manager'], { centreId: trainer.centreId });
    const [taken, own] = [
      await person({ login: email(), secret: PASSWORD, centreId: trainer.centreId }),
      await staff(['trainee'], { centreId: trainer.centreId }),
    ];
    await batch(trainer.centreId, [trainer], [taken]);
    const { answer } = await reset(trainer.phone, taken.membershipId);
    const thief = newVisitor();
    expect((await thief.activate(taken.login, answer.code, 'my own password')).status).toBe(200);
    for (const who of [taken, own])
      expect((await setRoles(manager.phone, who.membershipId, ['manager'])).status).toBe(200);
    expect((await thief.get('/me')).status).toBe(401);
    expect((await thief.signIn(taken.login, 'my own password')).answer.code).toBe('BAD_CREDENTIALS');
    // The manager's own code works, and whoever was never reset by a trainer notices nothing.
    const renewed = await reset(manager.phone, taken.membershipId);
    expect((await newVisitor().activate(taken.login, renewed.answer.code, 'the real password')).status).toBe(200);
    expect((await own.phone.get('/me')).answer.active.roles).toEqual(['manager']);
  });
});
