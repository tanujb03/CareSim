import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Handlers } from '../http/router.ts';
import type { Session } from '../http/session.ts';
import { newId } from '../ids.ts';
import { testDatabase, testServer } from '../test/server.ts';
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
