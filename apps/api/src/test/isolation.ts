import { allowed, ROUTE_IDS, ROUTES, Role, type RouteEntry, type RouteId } from '@caresim/contracts';
import type { Db } from 'mongodb';
import { z } from 'zod';
import { COLLECTION_NAMES } from '../data/migrations.ts';
import type { Session } from '../http/session.ts';
import { newId } from '../ids.ts';
import type { TestServer } from './server.ts';

/** The names of the IDs in a route's path. A version number or a purpose is not an ID. */
const idsIn = (id: RouteId) =>
  [...ROUTES[id].path.matchAll(/:(\w+)/g)].flatMap(([, name = '']) => (['n', 'purpose'].includes(name) ? [] : [name]));

/** Every route that takes an ID, except those for things that all centres share. */
export const ROUTES_WITH_ID = ROUTE_IDS.filter((id) => idsIn(id).length > 0 && ROUTES[id].scope !== 'platform');

/** Fields such as batchId or attemptIds, however deep. A route's own new `id` is not one. */
function idFields(schema: RouteEntry['body'] | RouteEntry['query']): string[] {
  if (!schema || 'kind' in schema) return [];
  const names = new Set<string>();
  const walk = (part: unknown): void => {
    if (typeof part !== 'object' || part === null) return;
    if ('properties' in part && typeof part.properties === 'object')
      for (const name of Object.keys(part.properties ?? {})) if (/Ids?$/.test(name) || name === 'ids') names.add(name);
    Object.values(part).forEach(walk);
  };
  walk(z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }));
  return [...names];
}

/** Every route that takes an ID of something else in its body or its query (SDD 18). */
export const ROUTES_WITH_ID_INSIDE = ROUTE_IDS.filter((id) => {
  const route: RouteEntry = ROUTES[id];
  return route.scope !== 'platform' && idFields(route.body).length + idFields(route.query).length > 0;
});

/** A centre with one person in each role, who have everything to do with each other. */
type Centre = { readonly centreId: string; readonly batchId: string; readonly people: Record<Role, Session> };

/** With `twin`, the same people work in both centres. A check of the person alone is then not enough. */
export function newCentre(twin?: Centre): Centre {
  const centreId = newId();
  const people = Role.options.map((role) => {
    const userId = twin?.people[role].userId ?? newId();
    return [role, { userId, centreId, roles: [role] }];
  });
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
  // One's own sign-ins. They belong to a person and to no centre.
  sessions: async (db, { people }) => {
    const session = {
      _id: newId(),
      tokenHash: newId(),
      userId: people.trainee.userId,
      device: 'Chrome, Android',
      deviceHash: newId(),
    };
    const times = { createdAt: new Date(), lastSeenAt: new Date(), expiresAt: new Date(Date.now() + 3_600_000) };
    return save(db, 'sessions', { ...session, ...times, sharedPhone: false });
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

/** Everything the other centre has, in every collection, and the item itself. */
async function contentOf(db: Db, { centreId }: Centre, item?: Item): Promise<string> {
  const all = COLLECTION_NAMES.map((name) => db.collection(name).find({ centreId }).sort({ _id: 1 }).toArray());
  const one = item ? await db.collection<Doc>(item.in).findOne({ _id: item.params.id ?? '' }) : null;
  return JSON.stringify([await Promise.all(all), one]);
}

/** For each route with an ID inside: what to send, naming things of the given centre. */
export type Inside = {
  readonly [K in RouteId]?: (db: Db, centre: Centre) => Promise<{ body?: unknown; query?: Record<string, string> }>;
};
const INSIDE: Inside = {
  'me.switch': async (db, { centreId, batchId, people }) => {
    const { userId, roles } = people.trainee;
    await save(db, 'users', { _id: userId, login: userId, name: 'आशा' });
    // The test server uses the person's ID for their sign-in too.
    const times = { createdAt: new Date(), lastSeenAt: new Date(), expiresAt: new Date(Date.now() + 3_600_000) };
    await save(db, 'sessions', {
      _id: userId,
      tokenHash: newId(),
      userId,
      device: '?',
      deviceHash: newId(),
      sharedPhone: false,
      ...times,
    });
    const { params } = await save(db, 'memberships', { _id: batchId, userId, centreId, roles, status: 'active' });
    return { body: { membershipId: params.id } };
  },
};

/** The same attack, with the other centre's IDs in the body or the query. */
export async function leaksInside(id: RouteId, server: TestServer, db: Db, inside = INSIDE): Promise<string[]> {
  const route: RouteEntry = ROUTES[id];
  const make = inside[id];
  if (!make) return [`${id}: add what to send to INSIDE`];
  const mine = newCentre();
  // As in leaksOf: a person's own membership is theirs, wherever they work now.
  const theirs = newCentre(route.scope === 'self' ? undefined : mine);
  const leaks: string[] = [];
  const call = async (as: Session, { body, query }: Awaited<ReturnType<typeof make>>) => {
    const path = `${route.path}${query ? `?${new URLSearchParams(query)}` : ''}`;
    const sent = body === undefined ? {} : { body: JSON.stringify(body) };
    const { status, text } = await server.call(path, { method: route.method, as, ...sent });
    return { status, code: text.startsWith('{') ? (JSON.parse(text).code as string | undefined) : undefined };
  };
  const roles = Role.options.filter((role) => allowed(role, id));
  for (const role of roles) {
    const sent = await make(db, theirs);
    const before = await contentOf(db, theirs);
    const { status, code } = await call(mine.people[role], sent);
    if (code !== 'NOT_FOUND') leaks.push(`${id} as ${role}: ${status} ${code ?? ''}, not NOT_FOUND`);
    if ((await contentOf(db, theirs)) !== before) leaks.push(`${id} as ${role}: something of the other centre changed`);
  }
  const own = await Promise.all(roles.map(async (role) => call(theirs.people[role], await make(db, theirs))));
  if (own.every(({ status }) => status >= 400)) leaks.push(`${id}: does not work for its own centre either`);
  return leaks;
}

const kindOf = (id: RouteId) =>
  ROUTES[id].path.replace(/^\/api\/v1\/(review\/|insight\/|me\/)?/, '').split('/')[0] ?? '';

/**
 * Calls one route with another centre's IDs, as each role. Gives every way in which the answer tells more
 * than "does not exist", or in which something changed.
 */
export async function leaksOf(id: RouteId, server: TestServer, db: Db): Promise<string[]> {
  const route: RouteEntry = ROUTES[id];
  const make = ITEMS[kindOf(id)];
  if (!make) return [`${id}: add an item for "${kindOf(id)}" to ITEMS`];
  if (route.body && !(id in BODIES)) return [`${id}: add a body to BODIES`];
  const mine = newCentre();
  // One's own things are one's own in every centre, so there the other must be another person.
  const theirs = newCentre(route.scope === 'self' ? undefined : mine);
  const [own, other] = [await make(db, mine), await make(db, theirs)];

  const call = async (as: Session, params: Item['params']) => {
    const path = route.path.replace(/:(\w+)/g, (_, name: string) => params[name] ?? newId());
    const body = route.body ? { body: JSON.stringify(BODIES[id]) } : {};
    const { status, text } = await server.call(path, { method: route.method, as, ...body });
    // The request ID differs in every answer.
    const { requestId: _, ...answer } = text.startsWith('{') ? JSON.parse(text) : { text };
    return { status, code: answer.code as string | undefined, same: JSON.stringify({ status, answer }) };
  };
  const content = () => contentOf(db, theirs, other);
  const before = await content();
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
  if ((await content()) !== before) leaks.push(`${id}: something of the other centre changed`);

  // Without this, a route that never finds anything would pass.
  const answers = await Promise.all(
    Role.options.filter((role) => allowed(role, id)).map((role) => call(theirs.people[role], other.params)),
  );
  if (answers.every(({ code }) => code === 'NOT_FOUND' || code === 'INTERNAL'))
    leaks.push(`${id}: does not work for its own centre either, so this proves nothing`);
  return leaks;
}
