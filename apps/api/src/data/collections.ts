import type { Role, Settings } from '@caresim/contracts';
import type { LimitDoc } from '../http/limits.ts';
import type { Session } from '../http/session.ts';
import type { ScopeKind } from './scope.ts';

/** Only the fields that access, indexes and time need. Each chapter adds the fields of what it builds. */
/** `guestVisit` marks what a guest made (INV-22). It and `centreId` are stamped by repository.ts. */
type Doc = { readonly _id: string; readonly guestVisit?: string };
/** Belongs to one centre. */
type CentreDoc = Doc & { readonly centreId: string };
type OfAttempt = CentreDoc & { readonly attemptId: string };
type Editable = { readonly rev: number; readonly changedBy: string; readonly changedAt: Date };

export type BatchDoc = CentreDoc &
  Editable & { name: string; trainerIds: string[]; memberIds: string[]; status: 'active' | 'archived' };
export type AttemptDoc = CentreDoc & {
  traineeId: string;
  batchId?: string;
  kind: 'assigned' | 'free' | 'branch' | 'preview' | 'demo';
  /** Free practice is the trainee's own, until they share it. */
  shared: boolean;
  status: 'active' | 'paused' | 'completed' | 'debriefed' | 'reviewed' | 'abandoned' | 'stopped';
  /** The last turn, or the start before the first. Idle time is counted from here (SDD 5.3), in time.ts. */
  lastTurnAt: Date;
  resumedAt?: Date;
  updatedAt: Date;
  openKey?: string;
};
export type GrantDoc = CentreDoc & {
  kind: 'assessor' | 'supervisor';
  personId: string;
  attemptIds?: string[];
  until: Date;
  endedAt?: Date;
};
export type AuditDoc = CentreDoc & {
  createdAt: Date;
  actorId: string;
  byCopilot: boolean;
  action: string;
  target: { kind: string; id: string };
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
};
export type JobDoc = Doc & {
  kind: string;
  payload: Record<string, unknown>;
  /** Whom it works for. Its scope is made from this, so a job reaches no more than they do. */
  by?: Session;
  status: 'waiting' | 'running' | 'done' | 'failed';
  runAt: Date;
  tries: number;
  lock?: { token: string; until: Date };
};

/** One person, in however many centres. Only `identity` reads or writes it. */
export type UserDoc = Doc & {
  /** An ID such as SHAKTI-0417, or an email in small letters. */
  login: string;
  name: string;
  /** Argon2id. Missing until the first sign-in code is used. */
  secretHash?: string;
  /** The one-time code from the centre: only its keyed hash. */
  code?: { hash: string; until: Date };
  adultConfirmedAt?: Date;
  /** Only what the person has changed. The rest is in settings.ts of `identity`. */
  settings?: Partial<Settings>;
  /** Keyed hashes of the browsers that signed in to this login (API 2.1). The newest is last. */
  devices?: string[];
  /** Belongs to the platform, not to a centre. */
  operator?: boolean;
};
export type SessionDoc = Doc & {
  tokenHash: string;
  userId: string;
  /** The active centre is that of this membership. */
  membershipId?: string;
  /** Such as "Chrome, Android". */
  device: string;
  /** The keyed hash of the browser, as in `devices` of the user. */
  deviceHash: string;
  sharedPhone: boolean;
  createdAt: Date;
  lastSeenAt: Date;
  expiresAt: Date;
};
/** One click of one person, for one exact action (API 2.4). `_id` is the keyed hash of the code. */
export type ConfirmationDoc = Doc & {
  userId: string;
  /** The sign-in it was asked with, and the centre and roles that were active then. */
  sessionId: string;
  centreId?: string;
  action: string;
  /** The full address, which holds the target's ID. */
  target: string;
  fingerprint: string;
  expiresAt: Date;
};
export type MembershipDoc = CentreDoc & { userId: string; roles: Role[]; status: 'invited' | 'active' | 'removed' };

/** What is reached with a scope. */
export type ScopedDocs = {
  memberships: MembershipDoc;
  batches: BatchDoc;
  goals: CentreDoc & Editable & { text: Record<string, string>; criterionIds: string[]; active: boolean };
  scenarios: CentreDoc & { title: string; authorId: string; status: string };
  scenarioVersions: CentreDoc & { scenarioId: string; n: number };
  assignments: CentreDoc & Editable & { batchId: string; recipients?: string[]; status: string; due: Date };
  attempts: AttemptDoc;
  turns: OfAttempt & { n: number; turnId: string };
  debriefs: OfAttempt & { version: number };
  reviews: OfAttempt & { createdAt: Date };
  signals: OfAttempt & { kind: string };
  photos: OfAttempt & { deleteBy: Date };
  grants: GrantDoc;
  audit: AuditDoc;
  consents: Doc & { userId: string; purpose: string };
  notifications: Doc & { userId: string; read: boolean; createdAt: Date };
  copilotRuns: Doc & { userId: string; createdAt: Date };
  centres: Doc & Editable & { name: string };
  frameworks: Doc & { code: string; version: string };
};
export type ScopedName = keyof ScopedDocs;

/** The server's own. No centre's work is in them, and only the module that owns one may use it. */
export type SystemDocs = {
  users: UserDoc;
  sessions: SessionDoc;
  confirmations: ConfirmationDoc;
  jobs: JobDoc;
  usage: Doc & { provider: string; day: string; count: number };
  limits: LimitDoc;
};

type Rule<D> = {
  /** Every query also carries the caller's centre (INV-09). */
  readonly ofCentre: boolean;
  /**
   * Which scopes may be used here, and the field each one narrows. "all" narrows no further than the centre.
   * A scope that is not named does not compile, and is refused when running.
   */
  readonly reach: { readonly [K in ScopeKind]?: (keyof D & string) | 'all' };
};

export const RULES = {
  memberships: { ofCentre: true, reach: { centre: 'all' } },
  batches: { ofCentre: true, reach: { centre: 'all', batch: '_id' } },
  goals: { ofCentre: true, reach: { centre: 'all' } },
  scenarios: { ofCentre: true, reach: { centre: 'all' } },
  scenarioVersions: { ofCentre: true, reach: { centre: 'all' } },
  assignments: { ofCentre: true, reach: { batch: 'batchId' } },
  attempts: { ofCentre: true, reach: { self: 'traineeId', attempt: '_id' } },
  turns: { ofCentre: true, reach: { attempt: 'attemptId' } },
  debriefs: { ofCentre: true, reach: { attempt: 'attemptId' } },
  reviews: { ofCentre: true, reach: { attempt: 'attemptId' } },
  signals: { ofCentre: true, reach: { attempt: 'attemptId' } },
  photos: { ofCentre: true, reach: { attempt: 'attemptId' } },
  grants: { ofCentre: true, reach: { self: 'personId', centre: 'all' } },
  audit: { ofCentre: true, reach: { centre: 'all' } },
  // A person's own, in whichever centre they are working.
  consents: { ofCentre: false, reach: { self: 'userId' } },
  notifications: { ofCentre: false, reach: { self: 'userId' } },
  copilotRuns: { ofCentre: false, reach: { self: 'userId' } },
  // Shared things.
  centres: { ofCentre: false, reach: { centre: '_id', platform: 'all' } },
  frameworks: { ofCentre: false, reach: { platform: 'all' } },
} as const satisfies { readonly [N in ScopedName]: Rule<ScopedDocs[N]> };

/** The scopes a collection takes. */
export type ScopeOf<N extends ScopedName> = keyof (typeof RULES)[N]['reach'] & ScopeKind;
