import { createHash } from 'node:crypto';
import type { ClientSession, Collection, Db, Document, Filter, MongoClient } from 'mongodb';
import { now } from '../clock.ts';
import { ApiError } from '../http/errors.ts';
import { RULES, type ScopedDocs, type ScopedName, type ScopeOf, type SystemDocs } from './collections.ts';
import { isIssued, type Scope, visibleTo } from './scope.ts';
import { asOfNow, knowsTheTime } from './time.ts';

/** Set here and nowhere else. */
const STAMPED = ['_id', 'centreId', 'guestVisit', 'rev', 'changedBy', 'changedAt', 'madeFrom'] as const;
type Stamped = (typeof STAMPED)[number];
type Given<D> = Omit<D, Exclude<Stamped, '_id'>>;
type Changes<D> = Partial<Omit<D, Stamped>>;
type EditableName = { [N in ScopedName]: ScopedDocs[N] extends { rev: number } ? N : never }[ScopedName];
type InTransaction = { readonly session?: ClientSession };

/** The same contents always give the same text, whatever the order of their fields. */
function inOrder(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(inOrder);
  if (value === null || typeof value !== 'object' || value instanceof Date) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => [k, inOrder(v)]),
  );
}
const fingerprint = (value: unknown) =>
  createHash('sha256')
    .update(JSON.stringify(inOrder(value)))
    .digest('hex');

type Limit = { readonly field: string; readonly ids: readonly string[] } | 'all';

/** Nobody can put a thing where they could not reach it, such as work in another trainer's batch. */
function mustBeWithin(limit: Limit, doc: Document): void {
  if (limit !== 'all' && !limit.ids.includes(String(doc[limit.field]))) throw new ApiError('NOT_FOUND');
}

function limitOf(name: ScopedName, scope: Scope): { ofCentre: boolean; within: Limit } {
  if (!isIssued(scope)) throw new Error(`A query on ${name} without a scope`);
  const { ofCentre, reach }: { ofCentre: boolean; reach: Partial<Record<Scope['kind'], string>> } = RULES[name];
  const field = reach[scope.kind];
  if (field === undefined) throw new Error(`The scope "${scope.kind}" does not reach ${name}`);
  if (ofCentre && scope.centreId === undefined) throw new ApiError('FORBIDDEN');
  return { ofCentre, within: field === 'all' || scope.ids === 'all' ? 'all' : { field, ids: scope.ids } };
}

/** What every query on this collection carries, whatever else it asks for (INV-09). */
function reachable(name: ScopedName, scope: Scope, to: 'read' | 'change'): Document {
  const { ofCentre, within } = limitOf(name, scope);
  if (to === 'change' && !scope.mayChange) throw new ApiError('FORBIDDEN');
  const { centreId, guestVisit } = scope;
  // The prepared demo is read-only for a guest: they change only what their own visit made.
  const visit = to === 'change' && guestVisit !== undefined ? { guestVisit } : visibleTo(guestVisit);
  return {
    ...visit,
    ...(ofCentre ? { centreId } : {}),
    ...(within === 'all' ? {} : { [within.field]: { $in: within.ids } }),
  };
}

export type Page<D> = { items: D[]; next?: string };
export type Repository<N extends ScopedName> = ReturnType<typeof scoped<N>>;

/** The only way to a collection that holds people's or centres' data. Every function takes the scope first. */
export function scoped<N extends ScopedName>(db: Db, name: N) {
  type D = ScopedDocs[N];
  type S = Scope<ScopeOf<N>>;
  // The driver's own types cannot follow a document type that depends on N, so they are loosened inside this file.
  const collection = db.collection(name) as unknown as Collection<{ _id: string } & Document>;
  // Joined with $and, so no question can take the limit away.
  const within = (scope: S, to: 'read' | 'change', ask: Filter<D> | Document) => ({
    $and: [reachable(name, scope, to), knowsTheTime(name, ask as Document)],
  });

  async function find(scope: S, ask: Filter<D> = {}, { session }: InTransaction = {}): Promise<D | undefined> {
    const found = await collection.findOne(within(scope, 'read', ask), { ...(session ? { session } : {}) });
    return found ? asOfNow(name, found as unknown as D) : undefined;
  }

  /** Someone else's and missing give the same answer. */
  async function get(scope: S, id: string, options: InTransaction = {}): Promise<D> {
    const found = await find(scope, { _id: id } as Filter<D>, options);
    if (!found) throw new ApiError('NOT_FOUND');
    return found;
  }

  return {
    find,
    get,

    /** How many there are. */
    count: (scope: S, ask: Filter<D> = {}): Promise<number> => collection.countDocuments(within(scope, 'read', ask)),

    /** Newest first: IDs sort by time. `next` is where the following page starts. */
    async page(scope: S, ask: Filter<D>, { limit, cursor }: { limit: number; cursor?: string }): Promise<Page<D>> {
      const from = cursor === undefined ? {} : { _id: { $lt: cursor } };
      const query = collection.find(within(scope, 'read', { $and: [ask, from] })).sort({ _id: -1 });
      const found = ((await query.limit(limit + 1).toArray()) as unknown as D[]).map((d) => asOfNow(name, d));
      const items = found.slice(0, limit);
      const last = items.at(-1);
      return { items, ...(found.length > limit && last ? { next: last._id } : {}) };
    },

    /**
     * The caller chooses the ID. The same request again gives the first result with `isNew: false`, even if that
     * was edited since. `extra` is what the server adds, such as a time, which would differ between the two.
     */
    async create(
      scope: S,
      given: Partial<Given<D>> & { _id: string },
      extra: Partial<Given<D>> = {},
      { session }: InTransaction = {},
    ): Promise<{ doc: D; isNew: boolean }> {
      const { ofCentre, within: limit } = limitOf(name, scope);
      if (!scope.mayChange) throw new ApiError('FORBIDDEN');
      const { userId, centreId, guestVisit } = scope;
      const madeFrom = fingerprint({ given, userId });
      const doc: Document & { _id: string } = {
        ...given,
        ...extra,
        _id: given._id,
        ...(guestVisit === undefined ? {} : { guestVisit }),
        ...(ofCentre ? { centreId } : {}),
        rev: 0,
        changedBy: userId,
        changedAt: now(),
        madeFrom,
      };
      mustBeWithin(limit, doc);
      // An upsert, because a refused insert would end the transaction it is part of.
      const before = await collection.findOneAndUpdate(
        { _id: doc._id },
        { $setOnInsert: doc },
        { upsert: true, returnDocument: 'before', ...(session ? { session } : {}) },
      );
      if (!before) return { doc: doc as unknown as D, isNew: true };
      if (before.madeFrom !== madeFrom || before.centreId !== doc.centreId) throw new ApiError('ID_IN_USE');
      return { doc: await get(scope, doc._id, session ? { session } : {}), isNew: false };
    },

    /** Saves only if nobody saved since `rev` was read. */
    async edit(
      editable: N extends EditableName ? S : never,
      id: string,
      rev: number,
      changes: Changes<D>,
      { session }: InTransaction = {},
    ): Promise<D> {
      const scope = editable as S; // "never" above only keeps out collections without a rev.
      const stamped = STAMPED.find((field) => field in changes);
      if (stamped) throw new Error(`"${stamped}" is set by the repository only`);
      const { within: limit } = limitOf(name, scope);
      if (limit !== 'all' && limit.field in changes) mustBeWithin(limit, changes);
      const saved = await collection.findOneAndUpdate(
        within(scope, 'change', { _id: id, rev }),
        { $set: { ...changes, changedBy: scope.userId, changedAt: now() }, $inc: { rev: 1 } },
        { returnDocument: 'after', ignoreUndefined: true, ...(session ? { session } : {}) },
      );
      if (saved) return asOfNow(name, saved as unknown as D);
      const current = (await get(scope, id, session ? { session } : {})) as unknown as Document;
      // Readable and up to date, yet not theirs to change: a guest and the prepared demo.
      if (current.rev === rev) throw new ApiError('FORBIDDEN');
      const { changedBy, changedAt } = current;
      throw new ApiError('EDIT_CONFLICT', {
        details: { by: changedBy, at: changedAt.toISOString(), rev: current.rev },
      });
    },
  };
}

/** The server's own collections: no person's scope applies. */
export const system = <N extends keyof SystemDocs>(db: Db, name: N): Collection<SystemDocs[N]> => db.collection(name);

/** All of it is saved, or nothing. No AI call inside (SDD 9.1): it may also run more than once. */
export const together = <T>(client: MongoClient, work: (session: ClientSession) => Promise<T>): Promise<T> =>
  client.withSession((session) => session.withTransaction(() => work(session)));
