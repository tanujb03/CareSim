import type { RouteEntry } from '@caresim/contracts';
import type { Db } from 'mongodb';
import { now } from '../clock.ts';
import { ApiError } from '../http/errors.ts';
import type { Session } from '../http/session.ts';
import type { AttemptDoc, BatchDoc, GrantDoc } from './collections.ts';

export type ScopeKind = RouteEntry['scope'];
declare const made: unique symbol;

/** How far one caller reaches (API 2.5). Made only here, from a session. */
export type Scope<K extends ScopeKind = ScopeKind> = {
  readonly [made]: true;
  readonly kind: K;
  readonly userId?: string;
  readonly centreId?: string;
  readonly guestVisit?: string;
  /** The IDs this scope narrows to. "all" is everything in the centre, or everything shared. */
  readonly ids: readonly string[] | 'all';
  readonly mayChange: boolean;
};

const issued = new WeakSet<object>();
/** Also catches a scope that was typed by hand and forced past the compiler. */
export const isIssued = (scope: unknown): boolean => typeof scope === 'object' && scope !== null && issued.has(scope);

function issue<K extends ScopeKind>(kind: K, fields: Omit<Scope<K>, typeof made | 'kind'>): Scope<K> {
  const scope = Object.freeze({ kind, ...fields }) as Scope<K>;
  issued.add(scope);
  return scope;
}

const callerOf = ({ userId, centreId, guestVisit }: Session) => ({
  userId,
  ...(centreId === undefined ? {} : { centreId }),
  ...(guestVisit === undefined ? {} : { guestVisit }),
});

function centreOf({ centreId }: Session): string {
  if (centreId === undefined) throw new ApiError('FORBIDDEN');
  return centreId;
}

/** `null` also finds documents without the field: the prepared demo, and everything outside it. */
export function visibleTo(guestVisit: string | undefined): { guestVisit: { $in: string[] } } {
  const seen = guestVisit === undefined ? [null] : [null, guestVisit];
  // The driver's types do not know that null means "missing".
  return { guestVisit: { $in: seen as string[] } };
}

export type Scopes = ReturnType<typeof createScopes>;

export function createScopes(db: Db) {
  const batches = db.collection<BatchDoc>('batches');
  const attempts = db.collection<AttemptDoc>('attempts');
  const grants = db.collection<GrantDoc>('grants');

  async function mayReach(attempt: AttemptDoc, { userId, centreId, roles }: Session): Promise<boolean> {
    if (attempt.traineeId === userId) return true;
    if (centreId === undefined) return false;
    // A trainer sees free practice only if the trainee has shared it (API 6).
    if (roles.includes('trainer') && attempt.batchId && (attempt.kind === 'assigned' || attempt.shared)) {
      if (await batches.findOne({ _id: attempt.batchId, centreId, trainerIds: userId })) return true;
    }
    if (!roles.includes('assessor')) return false;
    const grant = { centreId, personId: userId, kind: 'assessor', attemptIds: attempt._id } as const;
    return Boolean(await grants.findOne({ ...grant, until: { $gt: now() }, endedAt: { $exists: false } }));
  }

  return {
    public: () => issue('public', { ids: [], mayChange: false }),

    self: (session: Session) => issue('self', { ...callerOf(session), ids: [session.userId], mayChange: true }),

    centre(session: Session) {
      return issue('centre', { ...callerOf(session), ids: [centreOf(session)], mayChange: true });
    },

    /** Batches the caller trains or belongs to. A centre manager reaches every batch in the centre. */
    async batch(session: Session) {
      const centreId = centreOf(session);
      const caller = { ...callerOf(session), mayChange: true };
      if (session.roles.includes('manager')) return issue('batch', { ...caller, ids: 'all' });
      const { userId } = session;
      const mine = [
        ...(session.roles.includes('trainer') ? [{ trainerIds: userId }] : []),
        ...(session.roles.includes('trainee') ? [{ memberIds: userId }] : []),
      ];
      if (mine.length === 0) return issue('batch', { ...caller, ids: [] });
      const found = batches.find({ centreId, ...visibleTo(session.guestVisit), $or: mine }, { projection: { _id: 1 } });
      return issue('batch', { ...caller, ids: (await found.toArray()).map((b) => b._id) });
    },

    /** One attempt: yours, or you train its batch, or a grant covers it now. Anything else does not exist. */
    async attempt(session: Session, attemptId: string) {
      const centreId = centreOf(session);
      const attempt = await attempts.findOne({ _id: attemptId, centreId, ...visibleTo(session.guestVisit) });
      if (!attempt || !(await mayReach(attempt, session))) throw new ApiError('NOT_FOUND');
      return issue('attempt', { ...callerOf(session), ids: [attemptId], mayChange: true });
    },

    /** Shared things. Changing them needs the operator role. */
    platform: (session: Session) =>
      issue('platform', { ...callerOf(session), ids: 'all', mayChange: session.roles.includes('operator') }),
  };
}
