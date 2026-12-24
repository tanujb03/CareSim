import { allowed, ROUTE_IDS, ROUTES, Role, type RouteEntry, type RouteId } from '@caresim/contracts';
import type { Db } from 'mongodb';
import type { Session } from '../http/session.ts';
import { newId } from '../ids.ts';
import type { TestServer } from './server.ts';

/** The names of the IDs in a route's path. A version number or a purpose is not an ID. */
const idsIn = (id: RouteId) =>
  [...ROUTES[id].path.matchAll(/:(\w+)/g)].flatMap(([, name = '']) => (['n', 'purpose'].includes(name) ? [] : [name]));

/** Every route that takes an ID, except those for things that all centres share. */
export const ROUTES_WITH_ID = ROUTE_IDS.filter((id) => idsIn(id).length > 0 && ROUTES[id].scope !== 'platform');

/** A centre with one person in each role, who have everything to do with each other. */
type Centre = { readonly centreId: string; readonly batchId: string; readonly people: Record<Role, Session> };

export function newCentre(): Centre {
  const centreId = newId();
  const people = Role.options.map((role) => [role, { userId: newId(), centreId, roles: [role] }]);
  return { centreId, batchId: newId(), people: Object.fromEntries(people) };
}

type Item = { readonly params: Readonly<Record<string, string>>; readonly in: string };
type Doc = { _id: string; [field: string]: unknown };

/**
 * One thing of a centre for each kind of address, saved as the database holds it. A chapter that builds the
 * first route of a new kind adds it here; until then the test of that route fails and says so.
 */
const ITEMS: Readonly<Record<string, (db: Db, centre: Centre) => Promise<Item>>> = {
  batches: async (db, { centreId, batchId, people }) => {
    const members = { trainerIds: [people.trainer.userId], memberIds: [people.trainee.userId] };
    return save(db, 'batches', { _id: batchId, centreId, name: 'Batch', status: 'active', rev: 0, ...members });
  },
  goals: async (db, { centreId }) =>
    save(db, 'goals', { _id: newId(), centreId, text: { en: 'Goal' }, criterionIds: [], active: true, rev: 0 }),
  attempts: async (db, centre) => {
    await ITEMS.batches?.(db, centre);
    const { centreId, batchId, people } = centre;
    const attempt = { _id: newId(), centreId, batchId, traineeId: people.trainee.userId, kind: 'assigned' };
    return save(db, 'attempts', { ...attempt, shared: false, status: 'completed', lastTurnAt: new Date() });
  },
};

async function save(db: Db, name: string, doc: Doc): Promise<Item> {
  await db.collection<Doc>(name).replaceOne({ _id: doc._id }, doc, { upsert: true });
  return { params: { id: doc._id, n: '1' }, in: name };
}

/** A body that passes the route's own check, so that the answer is about the ID and nothing else. */
const BODIES: { readonly [K in RouteId]?: unknown } = {
  'goals.update': { rev: 0, active: false },
};

const kindOf = (id: RouteId) => ROUTES[id].path.replace(/^\/api\/v1\/(review\/|insight\/)?/, '').split('/')[0] ?? '';

/**
 * Calls one route with another centre's IDs, as each role. Gives every way in which the answer tells more
 * than "does not exist", or in which something changed.
 */
export async function leaksOf(id: RouteId, server: TestServer, db: Db): Promise<string[]> {
  const route: RouteEntry = ROUTES[id];
  const make = ITEMS[kindOf(id)];
  if (!make) return [`${id}: add an item for "${kindOf(id)}" to ITEMS`];
  if (route.body && !(id in BODIES)) return [`${id}: add a body to BODIES`];
  const [mine, theirs] = [newCentre(), newCentre()];
  const [own, other] = [await make(db, mine), await make(db, theirs)];

  const call = async (as: Session, params: Item['params']) => {
    const path = route.path.replace(/:(\w+)/g, (_, name: string) => params[name] ?? newId());
    const body = route.body ? { body: JSON.stringify(BODIES[id]) } : {};
    const { status, text } = await server.call(path, { method: route.method, as, ...body });
    // The request ID differs in every answer.
    const { requestId: _, ...answer } = text.startsWith('{') ? JSON.parse(text) : { text };
    return { status, code: answer.code as string | undefined, same: JSON.stringify({ status, answer }) };
  };
  const content = () => db.collection(other.in).find({ centreId: theirs.centreId }).toArray();
  const before = JSON.stringify(await content());
  const leaks: string[] = [];

  for (const role of Role.options) {
    const nothing = await call(mine.people[role], {});
    const found = await call(mine.people[role], other.params);
    // A role that may never call this route hears that first, whatever the ID.
    const expected = allowed(role, id) ? 'NOT_FOUND' : 'FORBIDDEN';
    if (found.code !== expected) leaks.push(`${id} as ${role}: ${found.status} ${found.code ?? ''}, not ${expected}`);
    if (found.same !== nothing.same) leaks.push(`${id} as ${role}: differs from an ID that does not exist`);
    // Another centre's second ID, such as a turn, below something of one's own.
    const [, second] = idsIn(id);
    if (second && allowed(role, id)) {
      const mixed = await call(mine.people[role], { ...own.params, [second]: other.params[second] ?? newId() });
      if (mixed.code !== 'NOT_FOUND') leaks.push(`${id} as ${role}: another centre's ${second} gives ${mixed.status}`);
    }
  }
  if (JSON.stringify(await content()) !== before) leaks.push(`${id}: something of the other centre changed`);

  // Without this, a route that never finds anything would pass.
  const answers = await Promise.all(
    Role.options.filter((role) => allowed(role, id)).map((role) => call(theirs.people[role], other.params)),
  );
  if (answers.every(({ code }) => code === 'NOT_FOUND' || code === 'INTERNAL'))
    leaks.push(`${id}: does not work for its own centre either, so this proves nothing`);
  return leaks;
}
