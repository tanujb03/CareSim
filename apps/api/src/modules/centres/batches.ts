import type { Batch, BatchWithPeople, CreateBatch, ListBatches, UpdateBatch } from '@caresim/contracts';
import type { ClientSession, Filter } from 'mongodb';
import type { z } from 'zod';
import type { BatchDoc, MembershipDoc } from '../../data/collections.ts';
import { scoped, together } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import { ApiError, wrongField } from '../../http/errors.ts';
import type { AuditOfCall } from '../../http/router.ts';
import type { Session } from '../../http/session.ts';
import { createCodeEnding, createTurns } from './changes.ts';
import type { CentresParts } from './people.ts';

/** The people of a batch: by their IDs in the centre outside, and by their logins' IDs in the database. */
type People = Pick<BatchDoc, 'trainerIds' | 'memberIds'>;
const NOBODY: People = { trainerIds: [], memberIds: [] };
const PLACES = [
  ['trainerIds', 'trainer'],
  ['memberIds', 'trainee'],
] as const;

export function createBatches({ client, db }: Pick<CentresParts, 'client' | 'db'>) {
  const scopes = createScopes(db);
  const batches = scoped(db, 'batches');
  const memberships = scoped(db, 'memberships');
  const frameworks = scoped(db, 'frameworks');
  const assignments = scoped(db, 'assignments');
  const oneAtATime = createTurns(db);
  const endCodesOf = createCodeEnding(db);
  // A guest changes only batches of their own visit, and no guest can change who works in the demo centre.
  const inTurn = async (caller: Session, session: ClientSession) =>
    caller.guestVisit === undefined ? void (await oneAtATime(caller, session)) : undefined;

  /** A trainer who is also a trainee somewhere reaches, here, only the batches they train. */
  const mine = (caller: Session): Filter<BatchDoc> =>
    caller.roles.includes('manager') ? {} : { trainerIds: caller.userId };

  async function reached(caller: Session, id: string, session?: ClientSession): Promise<BatchDoc> {
    const ask = { $and: [{ _id: id }, mine(caller)] };
    const found = await batches.find(await scopes.batch(caller), ask, session ? { session } : {});
    if (!found) throw new ApiError('NOT_FOUND');
    return found;
  }

  /** With names, and the course. One question for all of them, however many there are. */
  async function shown(
    caller: Session,
    docs: readonly BatchDoc[],
    session?: ClientSession,
  ): Promise<BatchWithPeople[]> {
    const options = session ? { session } : {};
    const userIds = [...new Set(docs.flatMap(({ trainerIds, memberIds }) => [...trainerIds, ...memberIds]))];
    const courses = [...new Set(docs.map(({ frameworkId }) => frameworkId))];
    const people = await memberships.list(scopes.centre(caller), { userId: { $in: userIds } }, options);
    const known = await frameworks.list(scopes.platform(caller), { _id: { $in: courses } }, options);
    const refs = (ids: readonly string[]) =>
      ids.flatMap((id) => people.filter(({ userId }) => userId === id).map(({ _id, name }) => ({ id: _id, name })));
    return docs.map(({ _id, rev, name, status, frameworkId, trainerIds, memberIds }) => {
      const course = known.find((one) => one._id === frameworkId);
      if (!course) throw new Error('A batch without a course');
      return {
        ...{ id: _id, rev, name, status, trainers: refs(trainerIds), members: refs(memberIds) },
        framework: { id: course._id, code: course.code, version: course.version },
        memberCount: memberIds.length,
      };
    });
  }

  async function one(caller: Session, doc: BatchDoc, session?: ClientSession): Promise<BatchWithPeople> {
    const [batch] = await shown(caller, [doc], session);
    if (!batch) throw new ApiError('NOT_FOUND');
    return batch;
  }
  const plain = ({ members: _, ...batch }: BatchWithPeople): Batch => batch;

  /** The people named in a request. Someone of another centre does not exist here. */
  async function find(caller: Session, ids: readonly string[], session: ClientSession) {
    const wanted = [...new Set(ids)];
    const found = await memberships.list(scopes.centre(caller), { _id: { $in: wanted } }, { session });
    if (found.length < wanted.length) throw new ApiError('NOT_FOUND');
    const byId = new Map(found.map((person) => [person._id, person]));
    return (given: readonly string[]) =>
      [...new Set(given)].flatMap((id): MembershipDoc[] => {
        const person = byId.get(id);
        return person ? [person] : [];
      });
  }

  /** Whoever is new in a batch must work here in that role. Those already in it were checked when they came. */
  function mustFit(people: ReturnType<typeof usersIn>, after: People, before: People): void {
    for (const [field, role] of PLACES) {
      for (const [i, { userId, status, roles }] of people[field].entries()) {
        const other = field === 'memberIds' ? after.trainerIds : after.memberIds;
        if (other.includes(userId)) throw wrongField(`${field}.${i}`, 'trainer_and_trainee');
        if (before[field].includes(userId)) continue;
        if (status === 'removed') throw wrongField(`${field}.${i}`, 'removed');
        if (!roles.includes(role)) throw wrongField(`${field}.${i}`, `not_a_${role}`);
      }
    }
  }
  /**
   * A code that somebody made as a trainer works only while they train that trainee in an active batch: they know it,
   * and could take over the account. Call it after the change, for every trainer it may concern.
   */
  async function endCodesOfTheUntrained(
    caller: Session,
    trainers: readonly string[],
    session: ClientSession,
  ): Promise<number> {
    // A guest's batch is not real, and the codes of the prepared centre are not theirs to end.
    if (caller.guestVisit !== undefined) return 0;
    let ended = 0;
    for (const trainerId of trainers) {
      const trains = await batches.list(
        scopes.centre(caller),
        { status: 'active', trainerIds: trainerId },
        { session },
      );
      const others = { userId: { $nin: trains.flatMap(({ memberIds }) => memberIds) } };
      ended += await endCodesOf(caller, trainerId, session, { ...others, 'code.byTrainer': true });
    }
    return ended;
  }
  const usersIn = (found: Awaited<ReturnType<typeof find>>, ids: { [K in keyof People]?: string[] | undefined }) => ({
    trainerIds: found(ids.trainerIds ?? []),
    memberIds: found(ids.memberIds ?? []),
  });
  const idsOf = (people: readonly MembershipDoc[]) => people.map(({ userId }) => userId);

  return {
    async list(caller: Session, { status, limit, cursor }: z.infer<typeof ListBatches>) {
      const ask = { $and: [mine(caller), status ? { status } : {}] };
      const page = { limit, ...(cursor === undefined ? {} : { cursor }) };
      const { items, next } = await batches.page(await scopes.batch(caller), ask, page);
      return { items: (await shown(caller, items)).map(plain), ...(next === undefined ? {} : { next }) };
    },

    get: async (caller: Session, id: string) => one(caller, await reached(caller, id)),

    create: (caller: Session, { id, name, frameworkId, ...ids }: z.infer<typeof CreateBatch>, audit: AuditOfCall) =>
      together(client, async (session): Promise<Batch> => {
        await inTurn(caller, session);
        await frameworks.get(scopes.platform(caller), frameworkId, { session });
        const people = usersIn(await find(caller, [...ids.trainerIds, ...ids.memberIds], session), ids);
        const members = { trainerIds: idsOf(people.trainerIds), memberIds: idsOf(people.memberIds) };
        const given = { _id: id, name: name.trim(), frameworkId, ...members };
        const { doc, isNew } = await batches.create(scopes.centre(caller), given, { status: 'active' }, { session });
        if (!isNew) audit.nothingChanged();
        else {
          mustFit(people, members, NOBODY);
          const after = { name: doc.name, frameworkId, ...ids };
          await audit.record({ target: { kind: 'batch', id }, after }, { session });
        }
        return plain(await one(caller, doc, session));
      }),

    update: (
      caller: Session,
      id: string,
      { rev, name, frameworkId, ...ids }: z.infer<typeof UpdateBatch>,
      audit: AuditOfCall,
    ) =>
      together(client, async (session): Promise<Batch> => {
        await inTurn(caller, session);
        const before = await reached(caller, id, session);
        if (frameworkId !== undefined) await frameworks.get(scopes.platform(caller), frameworkId, { session });
        const people = usersIn(await find(caller, [...(ids.trainerIds ?? []), ...(ids.memberIds ?? [])], session), ids);
        const changes = {
          ...(name === undefined ? {} : { name: name.trim() }),
          ...(frameworkId === undefined ? {} : { frameworkId }),
          ...(ids.trainerIds ? { trainerIds: idsOf(people.trainerIds) } : {}),
          ...(ids.memberIds ? { memberIds: idsOf(people.memberIds) } : {}),
        };
        // First, so that an old page hears "someone else saved first" and nothing else.
        const saved = await batches.edit(await scopes.batch(caller), id, rev, changes, { session });
        mustFit(people, saved, before);
        if (before.trainerIds.length > 0 && saved.trainerIds.length === 0)
          throw wrongField('trainerIds', 'needs_a_trainer');
        const [was, is] = await shown(caller, [before, saved], session);
        if (!was || !is) throw new ApiError('NOT_FOUND');
        const seen = (batch: BatchWithPeople) => ({
          ...(name === undefined ? {} : { name: batch.name }),
          ...(frameworkId === undefined ? {} : { frameworkId: batch.framework.id }),
          ...(ids.trainerIds ? { trainerIds: batch.trainers.map((ref) => ref.id) } : {}),
          ...(ids.memberIds ? { memberIds: batch.members.map((ref) => ref.id) } : {}),
        });
        const gone = (field: keyof People) => before[field].filter((one) => !saved[field].includes(one));
        // Without a trainee, every trainer of the batch has one less.
        const concerned = gone('memberIds').length > 0 ? before.trainerIds : gone('trainerIds');
        const endedSignInCodes = await endCodesOfTheUntrained(caller, concerned, session);
        const after = { ...seen(is), ...(concerned.length > 0 ? { endedSignInCodes } : {}) };
        await audit.record({ target: { kind: 'batch', id }, before: seen(was), after }, { session });
        return plain(is);
      }),

    /** Nothing is taken away: the batch, its people and their visits can still be read. */
    archive: (caller: Session, id: string, audit: AuditOfCall) =>
      together(client, async (session): Promise<Batch> => {
        await inTurn(caller, session);
        const before = await reached(caller, id, session);
        if (before.status === 'archived') {
          audit.nothingChanged();
          return plain(await one(caller, before, session));
        }
        const scope = await scopes.batch(caller);
        const open = await assignments.list(scope, { batchId: id, status: 'open' }, { session });
        if (open.length > 0) {
          const details = { assignments: open.map(({ _id, batchId }) => ({ id: _id, batchId })) };
          throw new ApiError('HAS_OPEN_WORK', { details });
        }
        const saved = await batches.edit(scope, id, before.rev, { status: 'archived' }, { session });
        const endedSignInCodes = await endCodesOfTheUntrained(caller, before.trainerIds, session);
        const target = { kind: 'batch', id };
        const after = { status: 'archived', endedSignInCodes };
        await audit.record({ target, before: { status: 'active' }, after }, { session });
        return plain(await one(caller, saved, session));
      }),
  };
}
