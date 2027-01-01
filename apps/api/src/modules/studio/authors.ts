import type { Db } from 'mongodb';
import type { VersionDoc } from '../../data/collections.ts';
import { type InTransaction, scoped } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import type { Session } from '../../http/session.ts';

export type Written = Pick<VersionDoc, 'authorId' | 'status' | 'guestVisit'>;

/** They wrote any part of it. One guest plays every role in turn, so there it counts for nothing (SDD 17.1). */
export const hasWritten = ({ userId, guestVisit }: Session, { writerIds }: Pick<VersionDoc, 'writerIds'>): boolean =>
  guestVisit === undefined && writerIds.includes(userId);

/**
 * Who counts as the author of a version. The list says it and the acts ask it, both here, so that nobody is offered
 * what is then refused.
 */
export function createAuthors(db: Db) {
  const [scopes, memberships] = [createScopes(db), scoped(db, 'memberships')];

  /** For all of these versions with one question to the database. */
  return async (caller: Session, versions: readonly Written[], options: InTransaction = {}) => {
    const { userId, guestVisit } = caller;
    const isTrainer = caller.roles.includes('trainer');
    // The draft of somebody who has left would otherwise stay for ever, and block every new one. Nothing else of theirs
    // needs anybody: a reviewer or a manager can pause it, and a manager can retire it.
    const mayBeLeft = (one: Written) =>
      isTrainer && one.status === 'draft' && one.authorId !== userId && guestVisit === undefined;
    const asked = [...new Set(versions.filter(mayBeLeft).map(({ authorId }) => authorId))];
    const ask = { userId: { $in: asked }, status: 'active', roles: 'trainer' } as const;
    const working = asked.length === 0 ? [] : await memberships.list(scopes.centre(caller), ask, options);
    const works = new Set(working.map((one) => one.userId));
    return (one: Written): boolean =>
      // The prepared demo is read-only for a guest (SDD 17.1).
      isTrainer &&
      one.guestVisit === guestVisit &&
      (one.authorId === userId || (mayBeLeft(one) && !works.has(one.authorId)));
  };
}
