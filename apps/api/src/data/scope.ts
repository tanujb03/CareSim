import type { RouteEntry } from '@caresim/contracts';
import type { ClientSession, Db } from 'mongodb';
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
  /** Only for one attempt. */
  readonly by?: Way;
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

/** Visits that a trainer can review: over, and somebody has said something (SDD 5.3). */
const REVIEWABLE = {
  status: { $in: ['completed', 'debriefed', 'reviewed'] satisfies AttemptDoc['status'][] },
  spokenTurns: { $gt: 0 },
};

/** Why somebody reaches an attempt: it is theirs, they train its batch, or a grant covers it. */
export type Way = 'own' | 'trainer' | 'grant';

export type Scopes = ReturnType<typeof createScopes>;

export function createScopes(db: Db) {
  const batches = db.collection<BatchDoc>('batches');
  const attempts = db.collection<AttemptDoc>('attempts');
  const grants = db.collection<GrantDoc>('grants');

  async function wayTo(
    attempt: AttemptDoc,
    { userId, centreId, roles, guestVisit }: Session,
  ): Promise<Way | undefined> {
    if (attempt.traineeId === userId) return 'own';
    if (centreId === undefined) return undefined;
    // A trainer sees free practice only if the trainee has shared it (API 6). A guest's demo is shared from the start: the
    // only trainer who can reach it is the same guest (SDD 17.1).
    if (roles.includes('trainer') && (attempt.kind === 'assigned' || attempt.shared)) {
      // What was set belongs to its batch. What was shared belongs to no batch: whoever trains them now sees it.
      const ofBatch = attempt.batchId === undefined ? [] : [{ _id: attempt.batchId }];
      const ofTrainee = attempt.shared ? [{ memberIds: attempt.traineeId, status: 'active' as const }] : [];
      const theirs = { centreId, trainerIds: userId, ...visibleTo(guestVisit), $or: [...ofBatch, ...ofTrainee] };
      if (theirs.$or.length > 0 && (await batches.findOne(theirs))) return 'trainer';
    }
    if (!roles.includes('assessor')) return undefined;
    const grant = { centreId, personId: userId, kind: 'assessor', attemptIds: attempt._id } as const;
    const covers = await grants.findOne({ ...grant, until: { $gt: now() }, endedAt: { $exists: false } });
    return covers ? 'grant' : undefined;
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
      const { userId } = session;
      const mine = [
        ...(session.roles.includes('manager') ? [{}] : []),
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
      const by = attempt ? await wayTo(attempt, session) : undefined;
      if (!by) throw new ApiError('NOT_FOUND');
      const scope = issue('attempt', { ...callerOf(session), ids: [attemptId], mayChange: true, by });
      return scope as typeof scope & { readonly by: Way };
    },

    /**
     * The open previews of one version in the caller's centre, whoever started them. Only to end them, because the
     * version has changed (SDD 5.3). Whether the caller may change it is for the studio to know.
     */
    async previews(session: Session, versionId: string, transaction: ClientSession) {
      const centreId = centreOf(session);
      const open = { centreId, versionId, kind: 'preview' as const, openKey: { $exists: true } };
      const ask = { ...open, ...visibleTo(session.guestVisit) };
      const found = await attempts.find(ask, { session: transaction, projection: { _id: 1 } }).toArray();
      return issue('attempt', { ...callerOf(session), ids: found.map(({ _id }) => _id), mayChange: true });
    },

    /**
     * Every visit that the caller may review: set for a batch they train now, or free practice that somebody they train
     * now has shared. The same as `attempt` says of each of them, and never their own. `among`: only these.
     */
    async reviewable(session: Session, among?: readonly string[], transaction?: ClientSession) {
      const centreId = centreOf(session);
      const { userId, guestVisit } = session;
      const inside = transaction ? { session: transaction } : {};
      const trained = session.roles.includes('trainer')
        ? await batches.find({ centreId, trainerIds: userId, ...visibleTo(guestVisit) }, inside).toArray()
        : [];
      const active = trained.filter(({ status }) => status === 'active');
      const ask = {
        ...{ centreId, ...visibleTo(guestVisit), ...REVIEWABLE },
        $and: [{ traineeId: { $ne: userId } }, ...(among ? [{ _id: { $in: [...among] } }] : [])],
        $or: [
          { kind: 'assigned' as const, batchId: { $in: trained.map(({ _id }) => _id) } },
          {
            ...{ kind: { $in: ['free', 'demo'] satisfies AttemptDoc['kind'][] }, shared: true },
            traineeId: { $in: active.flatMap(({ memberIds }) => memberIds) },
          },
        ],
      };
      const found = await attempts.find(ask, { ...inside, projection: { _id: 1 } }).toArray();
      return issue('attempt', { ...callerOf(session), ids: found.map(({ _id }) => _id), mayChange: true });
    },

    /**
     * The finished visits that were set for one batch, whoever did them. For its numbers alone, so it changes nothing,
     * and only for whoever trains the batch or manages the centre. A member of it is neither.
     */
    async setForBatch(session: Session, batchId: string) {
      const centreId = centreOf(session);
      const mine = session.roles.includes('manager') ? {} : { trainerIds: session.userId };
      const isStaff = session.roles.includes('manager') || session.roles.includes('trainer');
      const seen = visibleTo(session.guestVisit);
      if (!isStaff || !(await batches.findOne({ _id: batchId, centreId, ...seen, ...mine })))
        throw new ApiError('NOT_FOUND');
      const ask = { ...{ centreId, batchId, kind: 'assigned' as const }, ...seen, ...REVIEWABLE };
      const found = await attempts.find(ask, { projection: { _id: 1 } }).toArray();
      return issue('attempt', { ...callerOf(session), ids: found.map(({ _id }) => _id), mayChange: false });
    },

    /**
     * How often somebody had tried a scenario freely before this visit. Only how often: what they said there is their
     * own until they share it (API 6). For whoever reaches the visit as its trainer.
     */
    async freeTriesBefore(session: Session, { _id, traineeId, scenarioId, startedAt }: AttemptDoc) {
      const centreId = centreOf(session);
      const { by } = await this.attempt(session, _id);
      if (by !== 'trainer') throw new ApiError('FORBIDDEN');
      const ask = { ...{ centreId, traineeId, scenarioId, kind: 'free' as const }, startedAt: { $lt: startedAt } };
      return attempts.countDocuments({ ...ask, ...visibleTo(session.guestVisit), ...REVIEWABLE });
    },

    /** Shared things. Changing them needs the operator role. */
    platform: (session: Session) =>
      issue('platform', { ...callerOf(session), ids: 'all', mayChange: session.roles.includes('operator') }),
  };
}
