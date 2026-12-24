import type { ClientSession, Db, Filter } from 'mongodb';
import { now } from '../../clock.ts';
import type { MembershipDoc, ScopedDocs } from '../../data/collections.ts';
import { scoped } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import { ApiError } from '../../http/errors.ts';
import type { Session } from '../../http/session.ts';
import { newId } from '../../ids.ts';

/**
 * Changes of who is who in a centre happen one after another. Without this, two managers could remove each other at
 * once, or a trainer could be given the work of one who is just leaving. Call it first in the transaction.
 * Whoever was removed or lost a role while waiting for their turn is refused.
 */
export function createTurns(db: Db) {
  const [centres, memberships, scopes] = [scoped(db, 'centres'), scoped(db, 'memberships'), createScopes(db)];
  return async (caller: Session, session: ClientSession): Promise<ScopedDocs['centres']> => {
    const scope = scopes.centre(caller);
    const centre = await centres.note(scope, scope.centreId ?? '', { peopleChange: newId() }, { session });
    const now = await memberships.find(scope, { userId: caller.userId, status: 'active' }, { session });
    const still: readonly string[] = now?.roles ?? [];
    // The operator's role belongs to the platform, and to no membership.
    if (!caller.roles.every((role) => role === 'operator' || still.includes(role))) throw new ApiError('FORBIDDEN');
    return centre;
  };
}

/**
 * Ends the unused codes that somebody made: they know them, and could still take over a trainee's account. `which`
 * narrows it to some of them. Gives how many ended; the manager makes new ones.
 */
export function createCodeEnding(db: Db) {
  const [memberships, scopes] = [scoped(db, 'memberships'), createScopes(db)];
  return async (
    caller: Session,
    madeBy: string,
    session: ClientSession,
    which: Filter<MembershipDoc> = {},
  ): Promise<number> => {
    const scope = scopes.centre(caller);
    const open = await memberships.list(scope, { $and: [{ 'code.madeBy': madeBy }, which] }, { session });
    for (const { _id } of open) await memberships.note(scope, _id, { code: null }, { session });
    return open.filter(({ code }) => code && code.until > now()).length;
  };
}
