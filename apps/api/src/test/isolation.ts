import { allowed, allowedToGuest, ROUTE_IDS, ROUTES, Role, type RouteEntry, type RouteId } from '@caresim/contracts';
import type { Db } from 'mongodb';
import { z } from 'zod';
import type { GuestRole } from '../data/collections.ts';
import { COLLECTION_NAMES } from '../data/migrations.ts';
import type { Session } from '../http/session.ts';
import { newId } from '../ids.ts';
import { PIN } from './people.ts';
import { attemptOf, FROM_DEVICE, saveAssignment, saveVersion, turnOf } from './practice.ts';
import type { TestServer } from './server.ts';
import { saveScenario, WITHOUT_GOALS } from './studio.ts';

/** The names of the IDs in a route's path. A version number or a purpose is not an ID. */
const idsIn = (id: RouteId) =>
  [...ROUTES[id].path.matchAll(/:(\w+)/g)].flatMap(([, name = '']) => (['n', 'purpose'].includes(name) ? [] : [name]));

/** Every route that takes an ID, except those for things that all centres share. */
export const ROUTES_WITH_ID = ROUTE_IDS.filter((id) => idsIn(id).length > 0 && ROUTES[id].scope !== 'platform');

/**
 * New IDs that the browser has just chosen, and those of the official course, which belongs to no centre. A scenario
 * may also name a goal of its centre: studio/save.test.ts tries that with another centre's.
 */
const NOT_OF_A_CENTRE = ['id', 'turnId', 'frameworkId', 'criterionId', 'criterionIds', 'strengths', 'rubric'];

/** Every field that takes the ID of something else, however deep and whatever its name, such as handOverTo. */
function idFields(schema: RouteEntry['body'] | RouteEntry['query']): string[] {
  if (!schema || 'kind' in schema) return [];
  const names = new Set<string>();
  const walk = (part: unknown, name: string): void => {
    if (typeof part !== 'object' || part === null) return;
    if ('format' in part && part.format === 'uuid' && !NOT_OF_A_CENTRE.includes(name)) names.add(name);
    const { properties, ...rest } = part as { properties?: object };
    for (const [field, value] of Object.entries(properties ?? {})) walk(value, field);
    for (const value of Object.values(rest)) walk(value, name);
  };
  walk(z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }), '');
  return [...names];
}

/** The same request with other IDs in one field, wherever that is. */
function withIds(sent: unknown, field: string, replace: (was: unknown) => unknown): unknown {
  if (Array.isArray(sent)) return sent.map((one) => withIds(one, field, replace));
  if (typeof sent !== 'object' || sent === null) return sent;
  return Object.fromEntries(
    Object.entries(sent).map(([name, value]) => [
      name,
      name === field ? replace(value) : withIds(value, field, replace),
    ]),
  );
}
const idsAt = (sent: unknown, field: string): unknown => {
  let found: unknown;
  withIds(sent, field, (was) => {
    found ??= was;
    return was;
  });
  return found;
};
const unknownIds = (was: unknown): unknown => (Array.isArray(was) ? was.map(() => newId()) : newId());

/** Every route that takes an ID of something else in its body or its query (SDD 18). */
export const ROUTES_WITH_ID_INSIDE = ROUTE_IDS.filter((id) => {
  const route: RouteEntry = ROUTES[id];
  return route.scope !== 'platform' && idFields(route.body).length + idFields(route.query).length > 0;
});

/** A centre with one person in each role, who have everything to do with each other. */
type Centre = {
  readonly centreId: string;
  readonly batchId: string;
  readonly people: Record<Role, Session>;
  /** Their IDs in this centre. In another centre, the same person has another one. */
  readonly memberOf: Record<Role, string>;
  /** Everything made for it belongs to this guest. The centre and its people are there for all of them. */
  readonly guestVisit?: string;
  /** The batch too is one that the guest has made. */
  readonly ownBatch?: boolean;
};

/** What is being kept apart: two centres, or two guests of one centre (INV-22), who are the very same people in it. */
export type Between = 'centres' | 'guests';
const GUEST_ROLES: readonly GuestRole[] = ['trainee', 'trainer', 'reviewer', 'manager'];

function guestIn(centre: Centre, ownBatch: boolean): Centre {
  const guestVisit = newId();
  const people = Object.fromEntries(
    Object.entries(centre.people).map(([role, session]) => [role, { ...session, guestVisit }]),
  ) as Centre['people'];
  return { ...centre, people, guestVisit, ownBatch, ...(ownBatch ? { batchId: newId() } : {}) };
}

/** The caller, and the one of whom they may learn nothing. */
function twoOf(between: Between, { scope }: RouteEntry, ownBatch: boolean): { mine: Centre; theirs: Centre } {
  const mine = newCentre();
  // One's own things are one's own in every centre, so there the other must be another person.
  if (between === 'centres') return { mine, theirs: newCentre(scope === 'self' ? undefined : mine) };
  return { mine: guestIn(mine, ownBatch), theirs: guestIn(mine, ownBatch) };
}

/** Prepared for all guests, or shared by all centres. */
const FOR_ALL = ['centres', 'memberships', 'users', 'frameworks', 'batches', 'sessions', 'limits'];
/** Makes something for this centre. If it is a guest's, everything new belongs to them. */
async function makeFor<T>(db: Db, centre: Centre, make: () => Promise<T>): Promise<T> {
  const { guestVisit, batchId, ownBatch } = centre;
  if (guestVisit === undefined) return make();
  const names = COLLECTION_NAMES.filter((name) => !FOR_ALL.includes(name));
  const idsOf = (name: string) => db.collection<Doc>(name).distinct('_id');
  const before = new Map(await Promise.all(names.map(async (name) => [name, await idsOf(name)] as const)));
  const made = await make();
  const its = { $set: { guestVisit } };
  for (const name of names)
    await db
      .collection<Doc>(name)
      .updateMany({ _id: { $nin: before.get(name) ?? [] }, guestVisit: { $exists: false } }, its);
  if (ownBatch) await db.collection<Doc>('batches').updateOne({ _id: batchId }, its);
  return made;
}
const rolesFor = (between: Between) => (between === 'guests' ? GUEST_ROLES : Role.options);
const mayCall = (between: Between, role: Role, id: RouteId) =>
  between === 'guests' ? allowedToGuest(role, id) : allowed(role, id);

/** Whom something is about is the same for every guest, and so is no secret. A sign-in is tried in guests.test.ts. */
const PEOPLE_OF_ALL = ['people', 'sessions'];
const FIELDS_FOR_ALL = [
  'membershipId',
  'trainerIds',
  'memberIds',
  'traineeId',
  'recipientIds',
  'actorId',
  'handOverTo',
];
export const isForGuests = (id: RouteId): boolean => ROUTES[id].guests && !PEOPLE_OF_ALL.includes(kindOf(id));
export const guestFields = (id: RouteId): string[] =>
  fieldsOf(id).filter(
    (field) => !FIELDS_FOR_ALL.includes(field) && !(id === 'attempts.start' && field === 'assignmentId'),
  );
function fieldsOf(id: RouteId): string[] {
  const { body, query }: RouteEntry = ROUTES[id];
  return [...idFields(body), ...idFields(query)];
}

/** With `twin`, the same people work in both centres. A check of the person alone is then not enough. */
export function newCentre(twin?: Centre): Centre {
  const centreId = newId();
  const people = Role.options.map((role) => {
    const userId = twin?.people[role].userId ?? newId();
    return [role, { userId, centreId, roles: [role] }];
  });
  const memberOf = Object.fromEntries(Role.options.map((role) => [role, newId()])) as Centre['memberOf'];
  return { centreId, batchId: newId(), people: Object.fromEntries(people), memberOf };
}

type Item = { readonly params: Readonly<Record<string, string>>; readonly in: string };
type Doc = { _id: string; [field: string]: unknown };

/**
 * One thing of a centre for each kind of address, saved as the database holds it. A chapter that builds the
 * first route of a new kind adds it here; until then the test of that route fails and says so.
 */
const ITEMS: Readonly<Record<string, (db: Db, centre: Centre) => Promise<Item>>> = {
  people: async (db, centre) => {
    await ITEMS.batches?.(db, centre);
    return { params: { id: centre.memberOf.trainee }, in: 'memberships' };
  },
  batches: async (db, centre) => {
    const { centreId, batchId, people } = centre;
    await saveStaff(db, centre);
    // The course belongs to every centre.
    await save(db, 'frameworks', { _id: COURSE, code: 'HSS/Q6002', version: '2.0' });
    const members = { trainerIds: [people.trainer.userId], memberIds: [people.trainee.userId], frameworkId: COURSE };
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
  scenarios: async (db, centre) => {
    await ITEMS.batches?.(db, centre); // With them the centre itself is there.
    const { centreId, people } = centre;
    const version = await saveScenario(db, { centreId, authorId: people.trainer.userId });
    return { params: { id: version.scenarioId, n: '1' }, in: 'scenarios' };
  },
  assignments: async (db, centre) => {
    await ITEMS.batches?.(db, centre);
    const { centreId, batchId, people } = centre;
    const version = await saveScenario(db, { centreId, authorId: people.trainer.userId });
    return save(db, 'assignments', await saveAssignment(db, version, { batchId, languages: ['en'] }));
  },
  copilot: async (db, { people }) => {
    const run = {
      status: 'working',
      steps: [],
      answers: [],
      kept: [],
      hidden: {},
      left: [],
      saved: 0,
      n: 0,
      calls: 0,
      fails: 0,
      page: '/batches',
    };
    const { userId } = people.trainee;
    return save(db, 'copilotRuns', { _id: newId(), userId, createdAt: new Date(), request: 'Help me', ...run });
  },
  attempts: async (db, centre) => {
    await ITEMS.batches?.(db, centre);
    const { centreId, batchId, people } = centre;
    const version = await saveVersion(db, centreId);
    const whose = { centreId, batchId, traineeId: people.trainee.userId, kind: 'assigned' } as const;
    const attempt = attemptOf(version, { ...whose, spokenTurns: 1 });
    const turn = turnOf(attempt);
    await save(db, 'turns', turn);
    const { params } = await save(db, 'attempts', { ...attempt, status: 'completed', n: 1 });
    return { params: { ...params, turnId: turn.turnId }, in: 'attempts' };
  },
};

const COURSE = newId();

/** Everyone of the centre, with a login. */
async function saveStaff(db: Db, { centreId, memberOf, people }: Centre): Promise<void> {
  const settings = { languages: ['en'], keepMonths: 12, trainersPublishDirectly: false, independentLimit: 3 };
  await save(db, 'centres', { _id: centreId, name: 'Centre', code: 'CODE', rev: 0, ...settings });
  for (const role of Role.options) {
    const { userId } = people[role];
    const login = `${userId}@example.org`;
    await save(db, 'users', { _id: userId, login, name: 'आशा', secretHash: 'none' });
    const doc = { userId, centreId, login, name: 'आशा', nameKey: 'as', roles: [role], status: 'active', rev: 0 };
    await save(db, 'memberships', { _id: memberOf[role], ...doc });
  }
}

async function save(db: Db, name: string, doc: Doc): Promise<Item> {
  await db.collection<Doc>(name).replaceOne({ _id: doc._id }, doc, { upsert: true });
  return { params: { id: doc._id, n: '1' }, in: name };
}

/**
 * The test server takes any code for a person's click. That a code is needed at all is tested elsewhere (INV-10). The key
 * is that of the active device of every attempt made here: whoever has it must still not reach another centre.
 */
const CLICKED = { 'x-confirm': 'any', ...FROM_DEVICE };

/** A body that passes the route's own check, so that the answer is about the ID and nothing else. */
const BODIES: { readonly [K in RouteId]?: unknown } = {
  'goals.update': { rev: 0, active: false },
  'people.rename': { rev: 0, name: 'पूजा नाईक' },
  'people.setRoles': { rev: 0, roles: ['trainee'] },
  'people.remove': {},
  'batches.update': { rev: 0, name: 'New name' },
  'attempts.pause': { break: false },
  'attempts.heartbeat': { visible: true },
  'attempts.move': { secret: PIN, reason: 'battery' },
  'assignments.update': { rev: 0, due: '2099-12-31' },
  'assignments.reopen': { due: '2099-12-31' },
  'versions.create': { from: 1 },
  'versions.save': { rev: 0, content: WITHOUT_GOALS },
  'versions.submit': {},
  'versions.decide': { rev: 0, decision: 'approve', reason: 'Safe to teach', languages: ['en'] },
  'versions.suspend': { reason: 'A joke at turn 4' },
  'versions.restore': { reason: 'It is none' },
  'copilot.stop': { by: 'person' },
  'copilot.step': {
    ...{ n: 0, result: { ok: true }, page: '/batches', controls: [], text: '', language: 'en' },
  },
  'attempts.turn': { turnId: newId(), n: 1, text: 'Namaste', input: 'text' },
  'debrief.selfRate': { answer: 3 },
  'debrief.disagree': { id: newId(), about: { pointId: newId() }, note: 'He laughed.' },
  'review.scores': { results: [{ criterionId: newId(), result: 'shown' }] },
  'review.override': {
    ...{ id: newId(), rev: 0, criterionId: newId(), result: 'shown', reason: 'She did ask.', evidence: [1] },
  },
  'review.comment': { id: newId(), text: 'Well done.' },
  'review.complete': { rev: 0, strengths: [] },
};

/** The same for a question in the address. */
const QUERIES: { readonly [K in RouteId]?: string } = { 'versions.compare': '?since=1' };

/** Everything the other centre has, in every collection, and the item itself. */
async function contentOf(db: Db, { centreId, guestVisit }: Centre, item?: Item): Promise<string> {
  const its = guestVisit === undefined ? { centreId } : { centreId, guestVisit };
  const all = COLLECTION_NAMES.map((name) => db.collection(name).find(its).sort({ _id: 1 }).toArray());
  const one = item ? await db.collection<Doc>(item.in).findOne({ _id: item.params.id ?? '' }) : null;
  return JSON.stringify([await Promise.all(all), one]);
}

/** For each route with an ID inside: what to send, naming things of the given centre. */
export type Inside = {
  readonly [K in RouteId]?: (db: Db, centre: Centre, field: string) => Promise<Sent>;
};
type Sent = {
  readonly params?: Readonly<Record<string, string>>;
  readonly body?: unknown;
  readonly query?: Readonly<Record<string, string>>;
  /** Only these roles may name such a thing. The others are refused before anybody looks at the ID. */
  readonly by?: readonly Role[];
};
/** The settings of a visit for one person of a batch, who has more time than the others. */
const visitFor = (batchId: string, traineeId: string) => ({
  ...{ batchId, recipientIds: [traineeId], mode: 'guided', languages: ['en'], inputs: 'both', due: '2099-12-01' },
  ...{ camera: 'off', supervised: false, hints: true, exceptions: [{ traineeId, due: '2099-12-31' }] },
});
const INSIDE: Inside = {
  'people.list': async (db, centre) => {
    await ITEMS.people?.(db, centre);
    return { query: { batchId: centre.batchId } };
  },
  'people.invite': async (db, centre) => {
    await ITEMS.people?.(db, centre);
    const one = { id: newId(), name: 'पूजा', roles: ['trainee'], email: `${newId()}@example.org` };
    return { body: { people: [{ ...one, batchId: centre.batchId }] } };
  },
  'batches.create': async (db, centre) => {
    await ITEMS.batches?.(db, centre);
    const ids = { trainerIds: [centre.memberOf.trainer], memberIds: [centre.memberOf.trainee] };
    return { body: { id: newId(), name: 'New', frameworkId: COURSE, ...ids } };
  },
  'batches.update': async (db, centre) => {
    await ITEMS.batches?.(db, centre);
    const ids = { trainerIds: [centre.memberOf.trainer], memberIds: [centre.memberOf.trainee] };
    return { params: { id: centre.batchId }, body: { rev: 0, ...ids } };
  },
  'scenarios.create': async (db, centre) => {
    const { centreId, people } = centre;
    const { _id: copyFrom } = await saveScenario(db, { centreId, authorId: people.trainer.userId });
    return { body: { id: newId(), title: { en: 'A copy' }, copyFrom } };
  },
  // The trainer did something in each centre. They have another ID in each.
  'audit.list': async (db, centre) => {
    await ITEMS.people?.(db, centre);
    const { centreId, people, memberOf } = centre;
    const entry = { action: 'goals.create', byCopilot: false, target: { kind: 'goal', id: newId() } };
    const by = { centreId, actorId: people.trainer.userId, createdAt: new Date() };
    await save(db, 'audit', { _id: newId(), ...entry, ...by });
    return { query: { actorId: memberOf.trainer } };
  },
  // Exactly one of the three, and each is for other roles.
  'attempts.start': async (db, centre, field) => {
    await ITEMS.batches?.(db, centre);
    const { centreId, batchId } = centre;
    const version = await saveVersion(db, centreId);
    const body = { id: newId(), language: 'en' };
    if (field === 'versionId')
      return { by: ['trainer', 'reviewer'], body: { ...body, kind: 'preview', versionId: version._id } };
    if (field === 'scenarioId')
      return {
        by: ['trainee'],
        body: { ...body, kind: centre.guestVisit ? 'demo' : 'free', scenarioId: version.scenarioId },
      };
    const { _id: assignmentId } = await saveAssignment(db, version, { batchId });
    return { by: ['trainee'], body: { ...body, kind: 'assigned', assignmentId } };
  },
  'assignments.list': async (db, centre) => {
    await ITEMS.assignments?.(db, centre);
    return { query: { batchId: centre.batchId } };
  },
  'assignments.create': async (db, centre) => {
    await ITEMS.batches?.(db, centre);
    const { centreId, batchId, people, memberOf } = centre;
    const { scenarioId } = await saveScenario(db, { centreId, authorId: people.trainer.userId });
    return { body: { id: newId(), scenarioId, version: 1, ...visitFor(batchId, memberOf.trainee) } };
  },
  'assignments.update': async (db, centre) => {
    const id = (await ITEMS.assignments?.(db, centre))?.params.id ?? '';
    await db.collection<Doc>('assignments').updateOne({ _id: id }, { $set: { status: 'draft' } });
    return { params: { id }, body: { rev: 0, ...visitFor(centre.batchId, centre.memberOf.trainee) } };
  },
  // One's own list: a scenario of another centre finds what one that does not exist finds.
  'attempts.list': async (db, centre) => {
    const { centreId, people } = centre;
    const version = await saveVersion(db, centreId);
    for (const role of ['trainee', 'trainer', 'reviewer'] as const)
      await save(db, 'attempts', attemptOf(version, { centreId, traineeId: people[role].userId }));
    return { query: { scenarioId: version.scenarioId } };
  },
  'notifications.read': async (db, { people }) => {
    const message = { kind: 'visit_ready', values: {}, link: '/', read: false, createdAt: new Date() };
    const { params } = await save(db, 'notifications', { _id: newId(), userId: people.trainee.userId, ...message });
    return { body: { ids: [params.id] } };
  },
  // The feedback on a visit, with one point and one goal of that centre.
  'debrief.disagree': async (db, centre, field) => {
    const { params = {} } = (await ITEMS.attempts?.(db, centre)) ?? {};
    const attemptId = params.id ?? '';
    const [pointId, criterionId] = [newId(), centre.batchId];
    const point = { id: pointId, turn: 1, quote: 'Namaste', event: 'commanded', rules: [], better: ['offered_choice'] };
    const goal = { criterionId, result: 'shown', certainty: 'clear', evidence: [] };
    const criteria = [{ id: criterionId, kind: 'centre' }];
    await db
      .collection<Doc>('scenarioVersions')
      .updateMany({ centreId: centre.centreId }, { $set: { 'content.criteria': criteria } });
    await save(db, 'debriefs', {
      ...{ _id: `${attemptId}:1`, centreId: centre.centreId, attemptId, version: 1, disagreements: [] },
      ...{ selfRating: { answer: 3 } },
      byRules: { engine: '1', goals: [goal], wentWell: [], points: [point], safety: [], missedSomething: false },
    });
    const about = field === 'criterionId' ? { criterionId } : { pointId };
    return { params, body: { id: newId(), about, note: 'He laughed.' }, by: ['trainee'] };
  },
  // One visit that waits, of one person, for one assignment of one batch.
  'review.queue': async (db, centre, field) => {
    const { params: { id = '' } = {} } = (await ITEMS.attempts?.(db, centre)) ?? {};
    const assignmentId = newId();
    await db.collection<Doc>('attempts').updateOne({ _id: id }, { $set: { assignmentId } });
    const all = { batchId: centre.batchId, traineeId: centre.memberOf.trainee, assignmentId };
    return { query: Object.fromEntries(Object.entries(all).filter(([name]) => name === field)) };
  },
  'review.completeGroup': async (db, centre) => {
    const { params: { id = '' } = {} } = (await ITEMS.attempts?.(db, centre)) ?? {};
    return { body: { attemptIds: [id] } };
  },
  // The trainer leaves, and the work goes to a second one.
  'people.remove': async (db, centre) => {
    await ITEMS.people?.(db, centre);
    const [heir, userId] = [centre.memberOf.reviewer, centre.people.reviewer.userId];
    const doc = {
      userId,
      centreId: centre.centreId,
      login: `${userId}@example.org`,
      name: 'नेहा',
      nameKey: 'neh',
      rev: 0,
    };
    await save(db, 'memberships', { _id: heir, ...doc, roles: ['trainer'], status: 'active' });
    return { params: { id: centre.memberOf.trainer }, body: { handOverTo: heir } };
  },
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

/**
 * The same attack, with the other centre's IDs in the body or the query, one field at a time and the rest as it should
 * be. The answer must be the same as for an ID that does not exist, so a list may give an empty page. Whatever saves
 * something answers "not found". Either way, nothing changes.
 */
export async function leaksInside(
  id: RouteId,
  server: TestServer,
  db: Db,
  inside = INSIDE,
  between: Between = 'centres',
): Promise<string[]> {
  const route: RouteEntry = ROUTES[id];
  const make = inside[id];
  if (!make) return [`${id}: add what to send to INSIDE`];
  const fields = between === 'guests' ? guestFields(id) : fieldsOf(id);
  const { mine, theirs } = twoOf(between, route, fields.includes('batchId'));
  const leaks: string[] = [];
  const call = async (as: Session, { params = {}, body, query }: Sent) => {
    const address = route.path.replace(/:(\w+)/g, (_, name: string) => params[name] ?? newId());
    const path = `${address}${query ? `?${new URLSearchParams(query)}` : ''}`;
    const sent = body === undefined ? {} : { body: JSON.stringify(body) };
    const { status, text } = await server.call(path, { method: route.method, as, headers: CLICKED, ...sent });
    const { requestId: _, ...answer } = text.startsWith('{') ? JSON.parse(text) : { text };
    return { status, code: answer.code as string | undefined, same: JSON.stringify({ status, answer }) };
  };
  const everything = async () => [await contentOf(db, theirs), await contentOf(db, mine)].join();
  const roles = rolesFor(between).filter((role) => mayCall(between, role, id));
  for (const field of fields) {
    let works = false;
    for (const role of roles) {
      const foreign = await makeFor(db, theirs, () => make(db, theirs, field));
      const own = await makeFor(db, mine, () => make(db, mine, field));
      if (own.by && !own.by.includes(role)) continue;
      const ids = idsAt(foreign, field);
      if (ids === undefined) {
        leaks.push(`${id}: INSIDE sends no ${field}`);
        break;
      }
      const before = await everything();
      const nothing = await call(mine.people[role], withIds(own, field, unknownIds) as Sent);
      const found = await call(mine.people[role], withIds(own, field, () => ids) as Sent);
      const where = `${id} as ${role}, ${field}`;
      if (found.same !== nothing.same) leaks.push(`${where}: ${found.status}, differs from an ID that does not exist`);
      if (route.method !== 'GET' && found.code !== 'NOT_FOUND')
        leaks.push(`${where}: ${found.status} ${found.code ?? ''}, not NOT_FOUND`);
      if ((await everything()) !== before) leaks.push(`${where}: something changed`);
      const right = await call(mine.people[role], await makeFor(db, mine, () => make(db, mine, field)));
      works ||= right.status < 400 && right.same !== nothing.same;
    }
    // Without this, a route that never finds anything would pass.
    if (!works) leaks.push(`${id}, ${field}: does not work for its own centre either`);
  }
  return leaks;
}

const kindOf = (id: RouteId) =>
  ROUTES[id].path.replace(/^\/api\/v1\/(review\/|insight\/|me\/)?/, '').split('/')[0] ?? '';

/**
 * Calls one route with another centre's IDs, as each role. Gives every way in which the answer tells more
 * than "does not exist", or in which something changed.
 */
export async function leaksOf(
  id: RouteId,
  server: TestServer,
  db: Db,
  between: Between = 'centres',
): Promise<string[]> {
  const route: RouteEntry = ROUTES[id];
  const make = ITEMS[kindOf(id)];
  if (!make) return [`${id}: add an item for "${kindOf(id)}" to ITEMS`];
  if (route.body && !(id in BODIES)) return [`${id}: add a body to BODIES`];
  const { mine, theirs } = twoOf(between, route, kindOf(id) === 'batches');
  const own = await makeFor(db, mine, () => make(db, mine));
  const other = await makeFor(db, theirs, () => make(db, theirs));

  const call = async (as: Session, params: Item['params']) => {
    // A version has a number and no ID.
    const path = route.path.replace(/:(\w+)/g, (_, name: string) => params[name] ?? (name === 'n' ? '1' : newId()));
    const body = route.body ? { body: JSON.stringify(BODIES[id]) } : {};
    const sent = { method: route.method, as, headers: CLICKED, ...body };
    const { status, text } = await server.call(`${path}${QUERIES[id] ?? ''}`, sent);
    // The request ID differs in every answer.
    const { requestId: _, ...answer } = text.startsWith('{') ? JSON.parse(text) : { text };
    return { status, code: answer.code as string | undefined, same: JSON.stringify({ status, answer }) };
  };
  const content = () => contentOf(db, theirs, other);
  const before = await content();
  const leaks: string[] = [];

  for (const role of rolesFor(between)) {
    const nothing = await call(mine.people[role], {});
    const found = await call(mine.people[role], other.params);
    // A role that may never call this route hears that first, whatever the ID.
    const expected = mayCall(between, role, id) ? 'NOT_FOUND' : 'FORBIDDEN';
    if (found.code !== expected) leaks.push(`${id} as ${role}: ${found.status} ${found.code ?? ''}, not ${expected}`);
    if (found.same !== nothing.same) leaks.push(`${id} as ${role}: differs from an ID that does not exist`);
    // Another centre's second ID, such as a turn, below something of one's own.
    const [, second] = idsIn(id);
    if (second && mayCall(between, role, id)) {
      const mixed = await call(mine.people[role], { ...own.params, [second]: other.params[second] ?? newId() });
      if (mixed.code !== 'NOT_FOUND') leaks.push(`${id} as ${role}: another centre's ${second} gives ${mixed.status}`);
    }
  }
  if ((await content()) !== before) leaks.push(`${id}: something of the other centre changed`);

  // Without this, a route that never finds anything would pass.
  const answers = await Promise.all(
    rolesFor(between)
      .filter((role) => mayCall(between, role, id))
      .map((role) => call(theirs.people[role], other.params)),
  );
  if (answers.every(({ code }) => code === 'NOT_FOUND' || code === 'INTERNAL'))
    leaks.push(`${id}: does not work for its own centre either, so this proves nothing`);
  return leaks;
}
