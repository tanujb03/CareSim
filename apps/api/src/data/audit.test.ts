import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Handlers } from '../http/router.ts';
import type { Session } from '../http/session.ts';
import { newId } from '../ids.ts';
import { testDatabase, testServer } from '../test/server.ts';
import { createTyped } from '../test/typed.ts';
import { createAudit } from './audit.ts';
import { migrate } from './migrations.ts';
import { scoped, together } from './repository.ts';
import { createScopes } from './scope.ts';

const { db, client, close } = await testDatabase();
beforeAll(() => migrate(db));
afterAll(() => close());

const audit = createAudit(db);
const scopes = createScopes(db);
const [goals, log] = [scoped(db, 'goals'), scoped(db, 'audit')];
const manager = (): Session => ({ userId: newId(), centreId: newId(), roles: ['manager'] });
const entries = async (who: Session) => (await log.page(scopes.centre(who), {}, { limit: 25 })).items;
const goal = () => ({ id: newId(), text: { en: 'Goal' }, criterionIds: [newId()] });

/** As a real route will be: the change and its record are saved together. */
const handlers: Handlers = {
  'goals.create': async ({ session: caller, body, audit }) => {
    const { id, ...rest } = body;
    const { doc } = await together(client, async (session) => {
      const made = await goals.create(scopes.centre(caller), { _id: id, ...rest, active: true }, {}, { session });
      if (made.isNew) await audit.record({ target: { kind: 'goal', id }, after: { active: true } }, { session });
      else audit.nothingChanged();
      return made;
    });
    return {
      id,
      rev: doc.rev,
      text: { en: doc.text.en ?? '' },
      criterionIds: doc.criterionIds,
      active: doc.active,
      addedByCentre: true,
    };
  },
  'goals.update': async ({ params }) => ({ ...goal(), id: params.id, rev: 1, active: true, addedByCentre: true }),
};

test('a change is recorded once, with who, what and whether the Copilot did it', async () => {
  const server = await testServer({ handlers, audit });
  const [me, other] = [manager(), manager()];
  const send = (body: string, headers = {}) => server.call('/api/v1/goals', { method: 'POST', as: me, body, headers });
  const [first, second] = [goal(), goal()];
  expect((await send(JSON.stringify(first))).status).toBe(201);
  expect((await send(JSON.stringify(first))).status).toBe(201);
  expect((await send(JSON.stringify(second), { 'x-acting': 'copilot' })).status).toBe(201);
  const found = await entries(me);
  expect(found).toHaveLength(2);
  expect(found.map(({ byCopilot, target }) => [byCopilot, target.id])).toEqual([
    [true, second.id],
    [false, first.id],
  ]);
  expect(found[0]).toMatchObject({ action: 'goals.create', actorId: me.userId, after: { active: true } });
  expect(await entries(other)).toEqual([]);
  await server.close();
});

test('a route that should be recorded and is not, fails', async () => {
  const server = await testServer({ handlers, audit });
  const change = { method: 'PATCH', body: '{"rev":0,"active":true}', as: manager() };
  const res = await server.call(`/api/v1/goals/${newId()}`, change);
  expect([res.status, res.json().code]).toEqual([500, 'INTERNAL']);
  await server.close();
});

test('if the change is not saved, neither is its record', async () => {
  const me = manager();
  const call = { action: 'goals.create', byCopilot: false } as const;
  const both = together(client, async (session) => {
    await audit.record(me, call, [{ target: { kind: 'goal', id: 'x' } }], { session });
    throw new Error('stop');
  });
  await expect(both).rejects.toThrow('stop');
  expect(await entries(me)).toEqual([]);
});

test('secrets and spoken words are refused', async () => {
  const call = { action: 'me.changeSecret', byCopilot: false } as const;
  const target = { kind: 'user', id: 'x' };
  const entries = [{ target }, { target, after: { pin: '123456' } }];
  await expect(audit.record(manager(), call, entries)).rejects.toThrow('"pin" may not');
});

test('the scan of the whole test run finds what a trainee typed, and only that', async () => {
  const own = await testDatabase();
  const log = createAudit(own.db);
  const call = { action: 'goals.create', byCopilot: false } as const;
  const as = (...roles: Session['roles'][number][]): Session => ({ userId: newId(), centreId: newId(), roles });
  const typed = createTyped();
  const door = { method: 'POST', path: '/api/v1/auth/sign-in' };
  const send = (body: object, who?: Session) =>
    typed.heard({ ...door, cookie: '', as: who, body: JSON.stringify(body) }, { cookies: [], text: '{}' });
  send({ turns: [{ text: 'मला अंघोळ नको' }], purpose: 'voice', id: newId() }, as('trainee'));
  send({ name: 'Batch 3' }, as('trainer'));
  send({ secret: '730164' });
  // Signed in with a cookie: the first answer says who it is.
  const me = (role: string) => JSON.stringify({ allowed: [], active: { roles: [role] } });
  typed.heard(
    { ...door, cookie: '', as: undefined, body: '{"login":"A"}' },
    { cookies: ['cs_session=x; Path=/'], text: me('trainee') },
  );
  typed.heard(
    { ...door, cookie: 'cs_device=1; cs_session=x', as: undefined, body: '{"text":"हो"}' },
    { cookies: [], text: '' },
  );
  typed.heard(
    { ...door, cookie: '', as: undefined, body: '{"login":"B"}' },
    { cookies: ['cs_session=y'], text: me('manager') },
  );
  expect(typed.count()).toBe(4);
  const record = (after: Record<string, string | string[]>) =>
    log.record(as('trainer'), call, [{ target: { kind: 'goal', id: newId() }, after }]);
  await record({ name: 'Batch 3', purpose: 'voice', other: 'होळी' });
  expect(await typed.inAuditOf(own.db)).toEqual([]);
  await record({ reason: 'She said: मला अंघोळ नको.' });
  await record({ part: 'अंघोळ नको' });
  await record({ list: ['हो'] });
  await record({ 730164: 'x' });
  const found = (await typed.inAuditOf(own.db)).map((line) => line.split(': ')[1]);
  expect(found.sort()).toEqual(['"730164"', '"मला अंघोळ नको"', '"मला अंघोळ नको"', '"हो"'].sort());
  await own.close();
});

test('the scan knows a quote, other capitals and a masked number, and who counts as a trainee', async () => {
  const sent = 'My number is 98765 43210, Call me after the bath ';
  const who = (...roles: Session['roles'][number][]): Session => ({ userId: newId(), roles });
  const find = async (written: string, as: Session = who('trainee'), path = '/api/v1/auth/sign-in') => {
    const own = await testDatabase();
    const typed = createTyped();
    const call = { method: 'POST', path, cookie: '', as, body: JSON.stringify({ text: sent }) };
    typed.heard(call, { cookies: [], text: '{"code":"FORBIDDEN"}' });
    const entry = { target: { kind: 'goal', id: newId() }, after: { written } };
    await createAudit(own.db).record(who('manager'), { action: 'goals.create', byCopilot: false }, [entry]);
    const { length } = await typed.inAuditOf(own.db);
    await own.close();
    return length;
  };
  for (const written of [sent, sent.trim(), 'after the bath', 'my number is ***, call me after the bath'])
    expect(await find(written), written).toBe(1);
  expect(await find(sent, who('trainee', 'trainer'))).toBe(1);
  expect(await find(sent, who())).toBe(1);
  expect(await find(sent, who('trainer'))).toBe(0);
  // Only the router's own refusal means that nobody has read it.
  expect(await find(sent, who('trainee'), '/api/v1/goals')).toBe(0);
  expect(await find('something else')).toBe(0);
});

test('a forbidden name is refused at any depth', async () => {
  const call = { action: 'goals.create', byCopilot: false } as const;
  const entry = { target: { kind: 'goal', id: 'x' }, after: { said: { text: 'x' } } };
  await expect(audit.record(manager(), call, [entry])).rejects.toThrow('"text" may not');
});
