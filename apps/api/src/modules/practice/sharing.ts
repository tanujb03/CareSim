import type { AttemptSummary } from '@caresim/contracts';
import type { ClientSession } from 'mongodb';
import { now } from '../../clock.ts';
import type { AttemptDoc } from '../../data/collections.ts';
import { scoped, together } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import { ApiError } from '../../http/errors.ts';
import type { AuditOfCall } from '../../http/router.ts';
import type { Session } from '../../http/session.ts';
import { isOpen } from './attempts.ts';
import type { PracticeParts } from './service.ts';
import { summaryOf } from './view.ts';

/** Free practice is the trainee's own (API 6): they show it to their trainer, take that back, or delete it. */
export function createSharing({ client, db }: Pick<PracticeParts, 'client' | 'db'>) {
  const scopes = createScopes(db);
  const attempts = scoped(db, 'attempts');
  const target = (id: string) => ({ kind: 'attempt', id });

  /** One's own, of one of these kinds, and over: nobody can judge a visit that is still going on. */
  async function mine(
    caller: Session,
    id: string,
    kinds: readonly AttemptDoc['kind'][],
    session: ClientSession,
  ): Promise<AttemptDoc> {
    const doc = await attempts.get(scopes.self(caller), id, { session });
    if (!kinds.includes(doc.kind) || isOpen(doc))
      throw new ApiError('INVALID_STATE', { details: { status: doc.status } });
    return doc;
  }

  const setShared = (caller: Session, id: string, shared: boolean, audit: AuditOfCall): Promise<AttemptSummary> =>
    together(client, async (session) => {
      const before = await mine(caller, id, ['free'], session);
      if (before.shared === shared) {
        audit.nothingChanged();
        return summaryOf(before);
      }
      const doc = await attempts.note(scopes.self(caller), id, { shared, updatedAt: now() }, { session });
      await audit.record({ target: target(id), before: { shared: before.shared }, after: { shared } }, { session });
      return summaryOf(doc);
    });

  return {
    share: (caller: Session, id: string, audit: AuditOfCall) => setShared(caller, id, true, audit),
    unshare: (caller: Session, id: string, audit: AuditOfCall) => setShared(caller, id, false, audit),

    /** The one way in which turns are ever removed (INV-05): the person whose words they are wants them gone. */
    remove: (caller: Session, id: string, audit: AuditOfCall): Promise<undefined> =>
      together(client, async (session) => {
        await mine(caller, id, ['free', 'branch'], session);
        const scope = await scopes.attempt(caller, id);
        const all = { attemptId: id };
        // Readable, yet not theirs to change: a guest and the prepared demo (INV-22).
        if ((await attempts.erase(scopes.self(caller), { _id: id }, { session })) !== 1)
          throw new ApiError('FORBIDDEN');
        await scoped(db, 'turns').erase(scope, all, { session });
        await scoped(db, 'debriefs').erase(scope, all, { session });
        await scoped(db, 'reviews').erase(scope, all, { session });
        await scoped(db, 'signals').erase(scope, all, { session });
        await scoped(db, 'photos').erase(scope, all, { session });
        await audit.record({ target: target(id) }, { session });
        return undefined;
      }),
  };
}
