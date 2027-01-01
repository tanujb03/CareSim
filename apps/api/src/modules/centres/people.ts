import { type CentreRole, type InvitePeople, LIMITS, type ListPeople, type Person } from '@caresim/contracts';
import type { ClientSession, Db, Filter, MongoClient } from 'mongodb';
import type { z } from 'zod';
import type { AuditEntry } from '../../data/audit.ts';
import type { BatchDoc, MembershipDoc } from '../../data/collections.ts';
import { emailOf } from '../../data/guest-centre.ts';
import { scoped, together } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import { ApiError, wrongField } from '../../http/errors.ts';
import type { AuditOfCall } from '../../http/router.ts';
import type { Session } from '../../http/session.ts';
import { isEmail, oneLogin } from '../identity/codes.ts';
import type { Identity } from '../identity/service.ts';
import { createCodeEnding, createTurns } from './changes.ts';
import { nameKey, searchFor } from './names.ts';

export type CentresParts = { readonly client: MongoClient; readonly db: Db; readonly identity: Identity };
type Invited = z.infer<typeof InvitePeople>['people'][number];
/** Someone invited into a batch. `line` is their place in the request, for saying which one is wrong. */
type Joining = Pick<MembershipDoc, 'userId' | 'roles'> & { readonly line: number; readonly batchId: string };

const DIGITS = 4; // Of an ID such as SHAKTI-0417. Contract: LoginId.
const isOnlyTrainee = (roles: readonly CentreRole[]) => roles.every((role) => role === 'trainee');
/** Whoever is no trainer now may have been one when they made a code. What a manager made stays (decisions B-56). */
const madeAsTrainer = ({ roles }: MembershipDoc): Filter<MembershipDoc> =>
  roles.includes('trainer') ? {} : { 'code.byTrainer': true };
const without = (ids: readonly string[], gone: string) => ids.filter((id) => id !== gone);

export function createPeople({ client, db, identity }: CentresParts) {
  const scopes = createScopes(db);
  const memberships = scoped(db, 'memberships');
  const centres = scoped(db, 'centres');
  const batches = scoped(db, 'batches');
  const assignments = scoped(db, 'assignments');
  const oneAtATime = createTurns(db);
  const endCodesOf = createCodeEnding(db);

  /** A manager reaches everyone in the centre. A trainer reaches the trainees of their own batches (SDD 17.2, B). */
  async function whoIsReached(caller: Session, session?: ClientSession): Promise<Filter<MembershipDoc>> {
    if (caller.roles.includes('manager')) return {};
    const trained = { trainerIds: caller.userId };
    const own = await batches.list(await scopes.batch(caller), trained, session ? { session } : {});
    return { userId: { $in: own.flatMap(({ memberIds }) => memberIds) } };
  }

  async function reached(caller: Session, id: string, session?: ClientSession): Promise<MembershipDoc> {
    const ask = { $and: [{ _id: id }, await whoIsReached(caller, session)] };
    const found = await memberships.find(scopes.centre(caller), ask, session ? { session } : {});
    if (!found) throw new ApiError('NOT_FOUND');
    return found;
  }

  /** As the caller may see them: only the caller's own batches are named. */
  async function shown(caller: Session, docs: readonly MembershipDoc[], session?: ClientSession): Promise<Person[]> {
    const ids = docs.map(({ userId }) => userId);
    const mine = caller.roles.includes('manager') ? {} : { trainerIds: caller.userId };
    const inThem = { $or: [{ trainerIds: { $in: ids } }, { memberIds: { $in: ids } }] };
    const ask = { $and: [{ status: 'active' as const }, mine, inThem] };
    const found = await batches.list(await scopes.batch(caller), ask, session ? { session } : {});
    return docs.map(({ _id, rev, name, login, roles, status, userId, lastSeenOn }) => ({
      ...{ id: _id, rev, name, roles, status },
      ...(isEmail(login) ? { email: emailOf(login) } : { login }),
      batches: found
        .filter(({ trainerIds, memberIds }) => trainerIds.includes(userId) || memberIds.includes(userId))
        .map((batch) => ({ id: batch._id, name: batch.name })),
      ...(lastSeenOn === undefined ? {} : { lastSeen: lastSeenOn }),
    }));
  }

  async function one(caller: Session, doc: MembershipDoc, session?: ClientSession): Promise<Person> {
    const [person] = await shown(caller, [doc], session);
    if (!person) throw new ApiError('NOT_FOUND');
    return person;
  }

  async function mustKeepAManager(caller: Session, leaving: MembershipDoc, session: ClientSession): Promise<void> {
    if (leaving.status !== 'active' || !leaving.roles.includes('manager')) return;
    const another = { _id: { $ne: leaving._id }, roles: 'manager', status: 'active' } as const;
    if (!(await memberships.find(scopes.centre(caller), another, { session }))) throw new ApiError('LAST_MANAGER');
  }

  /**
   * Takes someone out of their batches, and puts `heir` in their place as a trainer. A trainee's visits keep their
   * batch, so the trainer still sees them. Gives the batches that would be left without a trainer; the caller must
   * then refuse, which undoes everything.
   */
  async function leaveBatches(
    caller: Session,
    { userId }: MembershipDoc,
    as: { readonly trainer: boolean; readonly trainee: boolean; readonly heir?: string | undefined },
    session: ClientSession,
  ): Promise<{ changed: string[]; orphans: BatchDoc[] }> {
    const scope = await scopes.batch(caller);
    // Archived ones too: visits in them may still wait for a review.
    const trained = as.trainer ? await batches.list(scope, { trainerIds: userId }, { session }) : [];
    for (const batch of trained) {
      const { heir } = as;
      if (heir !== undefined && batch.memberIds.includes(heir)) throw wrongField('handOverTo', 'is_in_this_batch');
      const trainerIds = without(batch.trainerIds, userId);
      if (heir !== undefined && !trainerIds.includes(heir)) trainerIds.push(heir);
      await batches.edit(scope, batch._id, batch.rev, { trainerIds }, { session });
    }
    // An archived batch keeps its list of trainees: it is history.
    const joined = as.trainee ? await batches.list(scope, { status: 'active', memberIds: userId }, { session }) : [];
    for (const batch of joined)
      await batches.edit(scope, batch._id, batch.rev, { memberIds: without(batch.memberIds, userId) }, { session });
    // Someone who has not accepted yet cannot look after a batch.
    const others = { userId: { $in: trained.flatMap(({ trainerIds }) => without(trainerIds, userId)) } };
    const here = await memberships.list(scopes.centre(caller), { ...others, status: 'active' }, { session });
    const isLookedAfter = ({ trainerIds }: BatchDoc) =>
      here.some((one) => one.userId !== userId && trainerIds.includes(one.userId));
    return {
      changed: [...trained, ...joined].map(({ _id }) => _id),
      orphans: as.heir === undefined ? trained.filter((batch) => !isLookedAfter(batch)) : [],
    };
  }

  async function joinBatches(caller: Session, people: readonly Joining[], session: ClientSession): Promise<void> {
    if (people.length === 0) return;
    const scope = await scopes.batch(caller);
    const wanted = [...new Set(people.map(({ batchId }) => batchId))];
    const found = await batches.list(scope, { _id: { $in: wanted } }, { session });
    if (found.length < wanted.length) throw new ApiError('NOT_FOUND');
    for (const { _id, rev, status, ...batch } of found) {
      const ids = { trainerIds: [...batch.trainerIds], memberIds: [...batch.memberIds] };
      for (const { line, roles, userId } of people.filter(({ batchId }) => batchId === _id)) {
        const wrong = (problem: string) => wrongField(`people.${line}.batchId`, problem);
        if (status === 'archived') throw wrong('archived');
        if (!roles.includes('trainee') && !roles.includes('trainer')) throw wrong('only_trainees_and_trainers');
        const [joined, most] = roles.includes('trainee')
          ? [ids.memberIds, LIMITS.batchMembers]
          : [ids.trainerIds, LIMITS.batchTrainers];
        if (joined.push(userId) > most) throw wrong('full');
      }
      await batches.edit(scope, _id, rev, ids, { session });
    }
  }

  return {
    async list(caller: Session, { q, role, batchId, status, limit, cursor }: z.infer<typeof ListPeople>) {
      // A batch that is not theirs to see gives an empty page, exactly like one that does not exist.
      const batch = batchId && (await batches.find(await scopes.batch(caller), { _id: batchId }));
      const asks: Filter<MembershipDoc>[] = [
        await whoIsReached(caller),
        status ? { status } : { status: { $ne: 'removed' } },
        ...(role ? [{ roles: role }] : []),
        ...(batchId ? [{ userId: { $in: batch ? [...batch.trainerIds, ...batch.memberIds] : [] } }] : []),
        ...(q ? [searchFor(q)] : []),
      ];
      const page = { limit, ...(cursor === undefined ? {} : { cursor }) };
      const { items, next } = await memberships.page(scopes.centre(caller), { $and: asks }, page);
      return { items: await shown(caller, items), ...(next === undefined ? {} : { next }) };
    },

    get: async (caller: Session, id: string): Promise<Person> => one(caller, await reached(caller, id)),

    /** All of them, or nobody. Each gets a code that opens this centre only, and is shown once. */
    invite: (caller: Session, invited: readonly Invited[], audit: AuditOfCall) =>
      together(client, async (session) => {
        const scope = scopes.centre(caller);
        const centre = await oneAtATime(caller, session);
        const codes = new Map<string, string>();
        const cameBack = new Map<string, string>();
        const given = invited.map(({ id, name, roles, email, batchId }) => ({
          ...{ _id: id, name: name.trim(), roles },
          ...(email === undefined ? {} : { login: oneLogin(email) }),
          ...(batchId === undefined ? {} : { invitedTo: batchId }),
        }));
        const line = (id: string) => given.findIndex(({ _id }) => _id === id);
        const emailInUse = (id: string) => {
          const field = `people.${line(id)}.email`;
          return new ApiError('EMAIL_IN_USE', { details: { fields: [{ field, problem: 'in_use' }] } });
        };

        const made = await memberships.createMany(
          scope,
          given,
          async (fresh) => {
            let number = centre.lastNumber ?? 0;
            const people = fresh.map(({ _id, name = '', login }) => {
              if (login === undefined) number += 1;
              return { _id, name, login: login ?? `${centre.code}-${String(number).padStart(DIGITS, '0')}` };
            });
            if (String(number).length > DIGITS) throw new Error('This centre has given out all its numbers');
            if (number !== centre.lastNumber)
              await centres.note(scope, centre._id, { lastNumber: number }, { session });

            const twice = people.find(({ login }, i) => people.findIndex((other) => other.login === login) < i);
            if (twice) throw emailInUse(twice._id);
            const accounts = await identity.accountsFor(people, session);
            const here = await memberships.list(scope, { userId: { $in: [...accounts.values()] } }, { session });
            for (const { _id, login } of people) {
              const before = here.find((one) => one.login === login);
              if (before && before.status !== 'removed') throw emailInUse(_id);
              // Someone who was removed comes back as a new person of the centre. Their work is tied to their login.
              if (before) {
                await memberships.replaced(scope, before._id, { session });
                cameBack.set(_id, before._id);
              }
            }
            return people.map(({ _id, name, login }) => {
              const userId = accounts.get(login);
              if (userId === undefined) throw new Error('A person without an account');
              const { code, saved } = identity.newCode(login, { resets: false, madeBy: caller.userId });
              codes.set(_id, code);
              return { userId, login, nameKey: nameKey(name), status: 'invited' as const, code: saved };
            });
          },
          { session },
        );

        const fresh = made.filter(({ isNew }) => isNew);
        if (fresh.length === 0) audit.nothingChanged();
        else {
          const joining = made.flatMap(({ doc: { userId, roles, invitedTo }, isNew }, line): Joining[] =>
            isNew && invitedTo !== undefined ? [{ line, userId, roles, batchId: invitedTo }] : [],
          );
          await joinBatches(caller, joining, session);
          const entries = fresh.map(({ doc: { _id, roles, invitedTo } }): AuditEntry => {
            const before = cameBack.get(_id);
            return {
              target: { kind: 'person', id: _id },
              ...(before === undefined ? {} : { before: { person: before, status: 'removed' } }),
              after: { status: 'invited', roles, ...(invitedTo === undefined ? {} : { batch: invitedTo }) },
            };
          });
          await audit.record(entries, { session });
        }
        const people = await shown(
          caller,
          made.map(({ doc }) => doc),
          session,
        );
        return {
          people: people.map((person) => {
            const code = codes.get(person.id);
            return { person, ...(code === undefined ? {} : { code }) };
          }),
        };
      }),

    /** What this centre calls somebody. Another centre never notices, and nothing here tells that there is one (INV-09). */
    rename: (caller: Session, id: string, rev: number, given: string, audit: AuditOfCall) =>
      together(client, async (session) => {
        await oneAtATime(caller, session);
        const scope = scopes.centre(caller);
        const name = given.trim();
        const before = await memberships.get(scope, id, { session });
        if (before.status === 'removed') throw new ApiError('NOT_FOUND');
        const saved = await memberships.edit(scope, id, rev, { name, nameKey: nameKey(name) }, { session });
        await identity.rename(saved, name, session);
        const target = { kind: 'person', id };
        await audit.record({ target, before: { name: before.name }, after: { name } }, { session });
        return one(caller, saved, session);
      }),

    setRoles: (caller: Session, id: string, rev: number, given: readonly CentreRole[], audit: AuditOfCall) =>
      together(client, async (session) => {
        await oneAtATime(caller, session);
        const scope = scopes.centre(caller);
        const roles = [...new Set(given)];
        const before = await memberships.get(scope, id, { session });
        if (before.status === 'removed') throw new ApiError('NOT_FOUND');
        // A trainer can make a code for a trainee. It must not open what this person is about to become.
        const becomesStaff = isOnlyTrainee(before.roles) && !isOnlyTrainee(roles);
        // First, so that an old page hears "someone else saved first" and not something about what it could not see.
        const saved = await memberships.edit(
          scope,
          id,
          rev,
          { roles, ...(becomesStaff ? { code: null } : {}) },
          { session },
        );
        // Nor may a password that a trainer may know. The manager then gives a new code.
        if (becomesStaff && before.status === 'active' && (await identity.mayTrainerKnowSecret(before.userId, session)))
          await identity.endSecret(before.userId, caller.centreId, session).catch((error: unknown) => {
            if (error instanceof ApiError && error.code === 'INVALID_STATE')
              throw wrongField('roles', 'in_two_centres');
            throw error;
          });
        // Staff sign in with an email and a password (SDD 17.1).
        if (!isOnlyTrainee(roles) && !isEmail(before.login)) throw wrongField('roles', 'staff_need_an_email');
        if (!roles.includes('manager')) await mustKeepAManager(caller, before, session);
        const gone = (role: CentreRole) => before.roles.includes(role) && !roles.includes(role);
        const left = await leaveBatches(
          caller,
          before,
          { trainer: gone('trainer'), trainee: gone('trainee') },
          session,
        );
        if (left.orphans.length > 0) throw wrongField('roles', 'only_trainer_of_a_batch');
        // Somebody who is still a trainer or a manager could make them all again.
        const leaves = (gone('trainer') || gone('manager')) && !roles.includes('trainer') && !roles.includes('manager');
        const endedSignInCodes = leaves ? await endCodesOf(caller, before.userId, session, madeAsTrainer(before)) : 0;
        const after = { roles, leftBatches: left.changed, endedSignInCodes };
        await audit.record({ target: { kind: 'person', id }, before: { roles: before.roles }, after }, { session });
        return one(caller, saved, session);
      }),

    /** Their work stays. Whatever only they looked after goes to a named person, in the same step. */
    remove: (caller: Session, id: string, handOverTo: string | undefined, audit: AuditOfCall) =>
      together(client, async (session) => {
        await oneAtATime(caller, session);
        const scope = scopes.centre(caller);
        const before = await memberships.get(scope, id, { session });
        const heir = handOverTo === undefined ? undefined : await memberships.get(scope, handOverTo, { session });
        if (before.status === 'removed') {
          audit.nothingChanged();
          return one(caller, before, session);
        }
        await mustKeepAManager(caller, before, session);
        if (heir && (heir._id === id || heir.status !== 'active' || !heir.roles.includes('trainer')))
          throw wrongField('handOverTo', 'not_an_active_trainer');
        const left = await leaveBatches(caller, before, { trainer: true, trainee: true, heir: heir?.userId }, session);
        if (left.orphans.length > 0) {
          const ids = left.orphans.map(({ _id }) => _id);
          const open = { status: 'open', batchId: { $in: ids } } as const;
          const set = await assignments.list(await scopes.batch(caller), open, { session });
          throw new ApiError('HAS_OPEN_WORK', {
            details: {
              batches: left.orphans.map(({ _id, name }) => ({ id: _id, name })),
              assignments: set.map(({ _id, batchId }) => ({ id: _id, batchId })),
            },
          });
        }
        const saved = await memberships.edit(scope, id, before.rev, { status: 'removed', code: null }, { session });
        const endedSignInCodes = await endCodesOf(caller, before.userId, session, madeAsTrainer(before));
        await audit.record(
          {
            target: { kind: 'person', id },
            before: { status: before.status, roles: before.roles },
            after: {
              ...{ status: 'removed', leftBatches: left.changed, handedOverTo: heir?._id ?? null },
              endedSignInCodes,
            },
          },
          { session },
        );
        return one(caller, saved, session);
      }),

    /** A new code. For someone who already works here, the old PIN or password ends, on every device. */
    resetSecret: (caller: Session, id: string, audit: AuditOfCall) =>
      together(client, async (session) => {
        await oneAtATime(caller, session);
        const person = await reached(caller, id, session);
        const { userId, login, roles, status } = person;
        // Otherwise a trainer could make themselves a manager.
        if (!caller.roles.includes('manager')) {
          // An archived batch can still be read, but its trainees are the manager's to reset.
          const active = { status: 'active' as const, trainerIds: caller.userId, memberIds: userId };
          const own = await batches.find(await scopes.batch(caller), active, { session });
          if (!isOnlyTrainee(roles) || !own) throw new ApiError('FORBIDDEN');
        }
        if (status === 'removed') throw new ApiError('INVALID_STATE', { details: { status } });
        const resets = status === 'active';
        if (resets) await identity.endSecret(userId, caller.centreId, session);
        const { code, saved } = identity.newCode(login, {
          resets,
          madeBy: caller.userId,
          byTrainer: !caller.roles.includes('manager'),
        });
        await memberships.note(scopes.centre(caller), id, { code: saved }, { session });
        await audit.record({ target: { kind: 'person', id }, after: { signedOut: resets } }, { session });
        return { code };
      }),
  };
}
