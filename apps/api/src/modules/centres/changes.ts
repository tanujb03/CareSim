import type { ClientSession, Db } from 'mongodb';
import type { ScopedDocs } from '../../data/collections.ts';
import { scoped } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import type { Session } from '../../http/session.ts';
import { newId } from '../../ids.ts';

/**
 * Changes of who is who in a centre happen one after another. Without this, two managers could remove each other at
 * once, or a trainer could be given the work of one who is just leaving. Call it first in the transaction.
 */
export function createTurns(db: Db) {
  const [centres, scopes] = [scoped(db, 'centres'), createScopes(db)];
  return (caller: Session, session: ClientSession): Promise<ScopedDocs['centres']> => {
    const scope = scopes.centre(caller);
    return centres.note(scope, scope.centreId ?? '', { peopleChange: newId() }, { session });
  };
}
