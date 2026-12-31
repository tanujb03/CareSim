import { createHash } from 'node:crypto';
import {
  type ClientSession,
  type Collection,
  type Db,
  type Document,
  type Filter,
  type MongoClient,
  MongoError,
} from 'mongodb';
import { now } from '../clock.ts';
import { ApiError } from '../http/errors.ts';
import {
  type MembershipDoc,
  RULES,
  type ScopedDocs,
  type ScopedName,
  type ScopeOf,
  type SystemDocs,
} from './collections.ts';
import { removableFrom, unlockedFor } from './locks.ts';
import { isIssued, type Scope, visibleTo } from './scope.ts';
import { asOfNow, knowsTheTime } from './time.ts';

/** Set here and nowhere else. */
const STAMPED = ['_id', 'centreId', 'guestVisit', 'rev', 'changedBy', 'changedAt', 'madeFrom'] as const;
type Stamped = (typeof STAMPED)[number];
type Given<D> = Omit<D, Exclude<Stamped, '_id'>>;
type Changes<D> = Partial<Omit<D, Stamped>>;
type EditableName = { [N in ScopedName]: ScopedDocs[N] extends { rev: number } ? N : never }[ScopedName];
export type InTransaction = { readonly session?: ClientSession };
type Without<D> = { readonly without?: readonly (keyof Omit<D, Stamped> & string)[] };
type New<D> = Partial<Given<D>> & { _id: string };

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
/** Of what is in it, whatever the order of its fields. */
export const fingerprint = (value: unknown): string =>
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

/**
 * "Turns are only ever added. No turn is edited or removed, except by a privacy deletion" (INV-05). The same holds for
 * what a trainer did in a review: a changed result stands beside the first one (INV-12).
 */
function neverChanged(name: ScopedName): void {
  if (name === 'turns') throw new Error('A saved turn never changes');
  if (name === 'reviews') throw new Error('A saved step of a review never changes');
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

  /** A new document, with everything that is stamped here and nowhere else. */
  function stamp(scope: S, given: New<D>, extra: Partial<Given<D>>): Document & { _id: string; madeFrom: string } {
    const { ofCentre, within: limit } = limitOf(name, scope);
    if (!scope.mayChange) throw new ApiError('FORBIDDEN');
    const { userId, centreId, guestVisit } = scope;
    const doc = {
      ...given,
      ...extra,
      _id: given._id,
      ...(guestVisit === undefined ? {} : { guestVisit }),
      ...(ofCentre ? { centreId } : {}),
      rev: 0,
      changedBy: userId,
      changedAt: now(),
      madeFrom: fingerprint({ given, userId }),
    };
    mustBeWithin(limit, doc);
    return doc;
  }

  /** Who saved last, by the name this centre knows. Nothing if they were never in it. */
  async function nameOf(userId: unknown, { centreId }: Scope, options: InTransaction) {
    if (centreId === undefined) return undefined;
    const ask = { centreId, userId: String(userId) };
    const found = await db.collection<MembershipDoc>('memberships').findOne(ask, options);
    return found ? { id: found._id, name: found.name } : undefined;
  }

  /** A change of what nobody edits, checked like every other. */
  function noted(scope: S, changes: Changes<D>, without: readonly string[]): Document {
    neverChanged(name);
    const { within: limit } = limitOf(name, scope);
    const stamped = STAMPED.find((field) => field in changes || without.includes(field));
    if (stamped) throw new Error(`"${stamped}" is set by the repository only`);
    if (limit !== 'all' && (limit.field in changes || without.includes(limit.field))) mustBeWithin(limit, changes);
    const gone = Object.fromEntries(without.map((field) => [field, '']));
    return { $set: changes as Document, ...(without.length > 0 ? { $unset: gone } : {}) };
  }

  return {
    find,
    get,

    /** All that fit, the oldest first. Only for questions with a small answer: a list for a person uses `page`. */
    async list(scope: S, ask: Filter<D>, { session }: InTransaction = {}): Promise<D[]> {
      const query = collection.find(within(scope, 'read', ask), session ? { session } : {}).sort({ _id: 1 });
      return ((await query.toArray()) as unknown as D[]).map((d) => asOfNow(name, d));
    },

    /** Only these fields of all that fit, for a list that would otherwise read whole scenarios. */
    async some<K extends keyof D & string>(scope: S, ask: Filter<D>, fields: readonly K[]): Promise<Pick<D, K>[]> {
      const projection = Object.fromEntries(fields.map((field) => [field, 1]));
      const query = collection.find(within(scope, 'read', ask), { projection }).sort({ _id: 1 });
      return (await query.toArray()) as unknown as Pick<D, K>[];
    },

    /** How many there are. */
    count: (scope: S, ask: Filter<D> = {}, { session }: InTransaction = {}): Promise<number> =>
      collection.countDocuments(within(scope, 'read', ask), session ? { session } : {}),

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
      given: New<D>,
      extra: Partial<Given<D>> = {},
      { session }: InTransaction = {},
    ): Promise<{ doc: D; isNew: boolean }> {
      const doc = stamp(scope, given, extra);
      // An upsert, because a refused insert would end the transaction it is part of.
      const before = await collection.findOneAndUpdate(
        { _id: doc._id },
        { $setOnInsert: doc },
        { upsert: true, returnDocument: 'before', ...(session ? { session } : {}) },
      );
      if (!before) return { doc: doc as unknown as D, isNew: true };
      if (before.madeFrom !== doc.madeFrom || before.centreId !== doc.centreId) throw new ApiError('ID_IN_USE');
      return { doc: await get(scope, doc._id, session ? { session } : {}), isNew: false };
    },

    /**
     * Many at once, all or none, with few questions to the database: a whole class is invited in one step.
     * `finish` hears only of those that are new, and gives what the server adds to each, in the same order.
     */
    async createMany(
      scope: S,
      given: readonly New<D>[],
      finish: (fresh: readonly New<D>[]) => Promise<readonly Partial<Given<D>>[]>,
      { session }: { readonly session: ClientSession },
    ): Promise<{ doc: D; isNew: boolean }[]> {
      const ids = given.map(({ _id }) => _id);
      if (new Set(ids).size < ids.length) throw new ApiError('ID_IN_USE');
      const before = await collection.find({ _id: { $in: ids } }, { session }).toArray();
      const known = new Map(before.map((doc) => [doc._id, doc]));
      for (const one of given) {
        const found = known.get(one._id);
        const { madeFrom, centreId } = stamp(scope, one, {});
        if (found && (found.madeFrom !== madeFrom || found.centreId !== centreId)) throw new ApiError('ID_IN_USE');
      }
      const fresh = given.filter(({ _id }) => !known.has(_id));
      const extras = fresh.length > 0 ? await finish(fresh) : [];
      const docs = fresh.map((one, i) => stamp(scope, one, extras[i] ?? {}));
      if (docs.length > 0) await collection.insertMany(docs, { session });
      const made = new Map(docs.map((doc) => [doc._id, doc]));
      return ids.flatMap((id) => {
        const doc = made.get(id) ?? known.get(id);
        return doc ? [{ doc: asOfNow(name, doc as unknown as D), isNew: made.has(id) }] : [];
      });
    },

    /** Saves only if nobody saved since `rev` was read. */
    async edit(
      editable: N extends EditableName ? S : never,
      id: string,
      rev: number,
      changes: Changes<D>,
      { session }: InTransaction = {},
    ): Promise<D> {
      neverChanged(name);
      const scope = editable as S; // "never" above only keeps out collections without a rev.
      const stamped = STAMPED.find((field) => field in changes);
      if (stamped) throw new Error(`"${stamped}" is set by the repository only`);
      const { within: limit } = limitOf(name, scope);
      if (limit !== 'all' && limit.field in changes) mustBeWithin(limit, changes);
      const saved = await collection.findOneAndUpdate(
        within(scope, 'change', { $and: [{ _id: id, rev }, unlockedFor(name, changes)] }),
        { $set: { ...changes, changedBy: scope.userId, changedAt: now() }, $inc: { rev: 1 } },
        { returnDocument: 'after', ignoreUndefined: true, ...(session ? { session } : {}) },
      );
      if (saved) return asOfNow(name, saved as unknown as D);
      const current = (await get(scope, id, session ? { session } : {})) as unknown as Document;
      // Readable and up to date, yet not theirs to change: a guest and the prepared demo. Or nobody's: see locks.ts.
      if (current.rev === rev) throw new ApiError('FORBIDDEN');
      const by = await nameOf(current.changedBy, scope, session ? { session } : {});
      throw new ApiError('EDIT_CONFLICT', {
        details: { ...(by ? { by } : {}), at: current.changedAt.toISOString(), rev: current.rev },
      });
    },

    /** What the server keeps for itself, such as a counter. Nobody edits it, so `rev` and "who saved last" stay. */
    async note(scope: S, id: string, changes: Changes<D>, { session }: InTransaction = {}): Promise<D> {
      const ask = { $and: [{ _id: id }, unlockedFor(name, changes)] };
      const saved = await collection.findOneAndUpdate(within(scope, 'change', ask), noted(scope, changes, []), {
        returnDocument: 'after',
        ignoreUndefined: true,
        ...(session ? { session } : {}),
      });
      if (!saved) throw new ApiError('NOT_FOUND');
      return asOfNow(name, saved as unknown as D);
    },

    /**
     * Like `note`, but only if the question still finds it at the moment of writing. Nothing if it does not: then
     * somebody else was faster. `without` takes fields away.
     */
    async noteIf(
      scope: S,
      id: string,
      ask: Filter<D>,
      changes: Changes<D>,
      { session, without = [] }: InTransaction & Without<D> = {},
    ): Promise<D | undefined> {
      const saved = await collection.findOneAndUpdate(
        within(scope, 'change', { $and: [{ _id: id }, ask, unlockedFor(name, changes, without)] }),
        noted(scope, changes, without),
        { returnDocument: 'after', ignoreUndefined: true, ...(session ? { session } : {}) },
      );
      return saved ? asOfNow(name, saved as unknown as D) : undefined;
    },

    /** Every one that the question finds, such as all messages of a person. For what nobody edits, like `note`. */
    async noteAll(
      scope: S,
      ask: Filter<D>,
      changes: Changes<D>,
      { session, without = [] }: InTransaction & Without<D> = {},
    ): Promise<number> {
      const to = noted(scope, changes, without);
      const asked = within(scope, 'change', { $and: [ask, unlockedFor(name, changes, without)] });
      return (await collection.updateMany(asked, to, session ? { session } : {})).modifiedCount;
    },

    /** For a privacy deletion alone (INV-05): the person whose words these are wants them gone. */
    async erase(scope: S, ask: Filter<D>, { session }: { readonly session: ClientSession }): Promise<number> {
      const asked = within(scope, 'change', { $and: [ask, removableFrom(name)] });
      return (await collection.deleteMany(asked, { session })).deletedCount;
    },

    /** Only where a new document takes the place of this one, or a draft is thrown away, in the same transaction. */
    async replaced(scope: S, id: string, { session }: { readonly session: ClientSession }): Promise<void> {
      neverChanged(name);
      const { deletedCount } = await collection.deleteOne(
        within(scope, 'change', { $and: [{ _id: id }, removableFrom(name)] }),
        { session },
      );
      if (deletedCount !== 1) throw new ApiError('NOT_FOUND');
    },
  };
}

/** The server's own collections: no person's scope applies. */
export const system = <N extends keyof SystemDocs>(db: Db, name: N): Collection<SystemDocs[N]> => db.collection(name);

/**
 * All of it is saved, or nothing. No AI call inside (SDD 9.1): it may also run more than once.
 * By itself the driver would go on trying for two minutes. Here a new try starts only while `PATIENCE` lasts.
 */
export function together<T>(client: MongoClient, work: (session: ClientSession) => Promise<T>): Promise<T> {
  const end = performance.now() + client.options.socketTimeoutMS;
  const isLate = () => performance.now() > end;
  let tries = 0;
  return client.withSession((session) =>
    session.withTransaction(async () => {
      // An error of the driver's own would only make it try again.
      if (tries++ > 0 && isLate()) throw new ApiError('DB_UNAVAILABLE');
      const result = await work(session);
      for (;;) {
        try {
          await session.commitTransaction();
          return result;
        } catch (error) {
          const isUnknown = error instanceof MongoError && error.hasErrorLabel('UnknownTransactionCommitResult');
          if (!isUnknown || isLate()) throw error;
        }
      }
    }),
  );
}
