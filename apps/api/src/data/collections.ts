import type {
  AssignmentSettings,
  AttemptSummary,
  CentreRole,
  Debrief,
  Framework,
  Goal,
  MoveAttempt,
  Purpose,
  ScenarioContent,
  Settings,
  Signal,
  TurnInput,
  Version,
} from '@caresim/contracts';
import type { Moment, PlayedEvent, RuleResult, RuleRun, State } from '@caresim/engine';
import type { MessageKind } from '@caresim/lang';
import type { LimitDoc } from '../http/limits.ts';
import type { Session } from '../http/session.ts';
import type { ScopeKind } from './scope.ts';

/** Only the fields that access, indexes and time need. Each chapter adds the fields of what it builds. */
/** `guestVisit` marks what a guest made (INV-22). It and `centreId` are stamped by repository.ts. */
type Doc = { readonly _id: string; readonly guestVisit?: string };
/** Belongs to one centre. */
type CentreDoc = Doc & { readonly centreId: string };
type OfAttempt = CentreDoc & { readonly attemptId: string };
type EndingKind = ScenarioContent['endings'][number]['kind'];
type Mode = 'guided' | 'independent' | 'free';
type Editable = { readonly rev: number; readonly changedBy: string; readonly changedAt: Date };

export type BatchDoc = CentreDoc &
  Editable & {
    name: string;
    frameworkId: string;
    trainerIds: string[];
    memberIds: string[];
    status: 'active' | 'archived';
    /** Another value with each visit that is opened for it, so that opening one and archiving it never pass each other. */
    openedVisit?: string;
  };
/**
 * One scenario, with what its list shows. Only `studio` writes it, in the same step as the version it is about, so that
 * two people never change the life of one scenario at once.
 */
export type ScenarioDoc = CentreDoc & {
  /** Of the newest version, like `status`, `safetyCritical` and `criterionIds`. */
  title: { en: string } & Record<string, string>;
  authorId: string;
  status: Version['status'];
  safetyCritical: boolean;
  criterionIds: string[];
  versions: { n: number; status: Version['status']; updated: Date }[];
  /** A version about safety was sent to review once, here or in the scenario this was copied from. It stays so. */
  wasCritical: boolean;
  /** The highest number ever given, also to a draft that was thrown away. */
  lastNumber: number;
  copyFrom?: string;
  /** As in a batch: opening a visit and retiring the scenario never pass each other. */
  openedVisit?: string;
};
/** `languages`: those a trainee may use are the approved ones. */
export type VersionDoc = CentreDoc &
  Editable & {
    scenarioId: string;
    n: number;
    status: Version['status'];
    content: ScenarioContent;
    languages: Version['languages'];
    /** Whoever made this version. */
    authorId: string;
    /** Everybody who wrote a part of it. None of them may approve it. */
    writerIds: string[];
    /** Of the last look, and whether that was the whole walk. */
    findings: Version['findings'];
    findingsAre?: Version['findingsAre'];
    decisions: { by: string; at: Date; decision: 'approve' | 'return'; reason: string; languages: string[] }[];
    /** Of the contents, when it was published (INV-04). */
    fingerprint?: string;
    /** What the author told the reviewer, and why it was paused. */
    note?: string;
    pausedBecause?: string;
    restoredBecause?: string;
    /** The centre's own goals in it, as they were worded when it was published (API 4.3). */
    goalWording?: Record<string, Goal['text']>;
    /** Another value with each preview of a draft, so that starting one and saving the draft never pass each other. */
    openedPreview?: string;
  };
/** People are named by the IDs of their logins, as in a batch. */
export type AssignmentDoc = CentreDoc &
  Editable &
  Pick<
    AssignmentSettings,
    'batchId' | 'mode' | 'languages' | 'inputs' | 'limit' | 'camera' | 'supervised' | 'hints' | 'due'
  > & {
    scenarioId: string;
    version: number;
    /** Of that version, in every language it has. */
    title: Record<string, string>;
    /** Missing: everybody in the batch. */
    recipients?: string[];
    exceptions?: AssignmentSettings['exceptions'];
    status: 'draft' | 'open' | 'closed';
  };
/** The one device that may act on an attempt (SDD 9.3). */
export type DeviceDoc = {
  /** Goes up by one at each move. */
  no: number;
  /** Of the key. The key itself is only in the browser. */
  hash: string;
  /** What makes the key impossible to guess. Without the server's own key it says nothing about it. */
  chance: string;
  /** The sign-in that got the key: a tab that was closed by accident is told apart from another phone by it. */
  signInId: string;
  /** Since when it is the active one, and after which turn. */
  since: Date;
  turn: number;
};
/** A fact about a visit, never a score (SDD 11.4). S5-05 adds the others. */
export type SignalDoc = OfAttempt & Pick<Signal, 'kind' | 'count' | 'turn'> & { at: Date; reason?: MoveReason };
export type MoveReason = MoveAttempt['reason'];
/** Who works on a turn now, and until when nobody else may (SDD 9.1). */
/** `device`: the number of the key it was claimed with. The same browser may have a newer one meanwhile (SDD 9.3). */
export type ClaimDoc = { token: string; turnId: string; until: Date; device: number };
/** How trust moved in one turn, or a knot where something unsafe happened (SDD 12.7). */
export type Flower = AttemptSummary['garland'][number];
/**
 * One turn of the history. It is only ever added, and never changed (INV-05). It holds all that is needed to show it
 * again without an AI, and to play it again by the rules (INV-16).
 */
export type TurnDoc = OfAttempt &
  Pick<TurnInput, 'text' | 'heard' | 'input' | 'body' | 'voice'> & {
    /** Counted from 1, without gaps (INV-06). */
    n: number;
    /** Chosen by the browser, so that the same turn sent twice is one. */
    turnId: string;
    at: Date;
    /** The version of the rules engine. */
    engine: string;
    events: readonly PlayedEvent[];
    ran: readonly RuleRun[];
    /** After the turn. */
    state: State;
    flower: Flower;
    /** The visit was over with this turn. */
    closes: boolean;
    /** The visit stopped by itself (SDD 18). After "emergency" there is no `text`: what was said is not kept. */
    stop?: 'emergency' | 'abuse';
    cue: string;
    /** `prepared`: one of the scenario's own lines, because no AI could answer. Missing for a turn without words. */
    reply?: { text: string; language: string; prepared: boolean; by?: string };
  };
export type AttemptDoc = CentreDoc & {
  traineeId: string;
  batchId?: string;
  kind: 'assigned' | 'free' | 'branch' | 'preview' | 'demo';
  mode: Mode;
  assignmentId?: string;
  scenarioId: string;
  versionId: string;
  /** Of the scenario, in every language it has. */
  title: Record<string, string>;
  language: string;
  startedAt: Date;
  /** The number of the last saved turn. */
  n: number;
  /** Turns with words. Only these count towards 30, and make an attempt count for its assignment (SDD 5.3, 9.4). */
  spokenTurns: number;
  /** One flower for each saved turn. */
  garland: Flower[];
  /** What the trainer asked for. */
  camera: AssignmentSettings['camera'];
  /** The visit was set with a start photo, so no turn is taken before there is one. */
  needsPhoto?: boolean;
  state: State;
  /** How it ended, once an ending of the scenario was reached. */
  endedAs?: EndingKind;
  device: DeviceDoc;
  claim?: ClaimDoc;
  /** Free practice is the trainee's own, until they share it. */
  shared: boolean;
  /** One in ten, drawn by the server: the trainer scores it before they see what the AI thinks. No trainee is told. */
  scoresFirst?: 'waiting' | 'given';
  /** Another value with each step of a review and each disagreement, so that two of them never pass each other. */
  reviewChange?: string;
  status: 'active' | 'paused' | 'completed' | 'debriefed' | 'reviewed' | 'abandoned' | 'stopped';
  /** The last turn, or the start before the first. Idle time is counted from here (SDD 5.3), in time.ts. */
  lastTurnAt: Date;
  resumedAt?: Date;
  /** The last turn with a movement in it, such as sitting down. */
  lastMovedAt?: Date;
  updatedAt: Date;
  /** Only while it is open (SDD 16.2). So the database itself allows one, and a closed one blocks nobody. */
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
/** One request to the Copilot. Names stand in it as marks, and no text of any page is kept (SDD 18). */
export type CopilotRunDoc = Doc & {
  userId: string;
  createdAt: Date;
  /** From the first save on, so that a run that broke off goes too (SDD 16.3). */
  deleteBy: Date;
  request: string;
  /** What marks such as "[person 1]" stand for: words that this person typed. */
  hidden: Record<string, string>;
  status: 'working' | 'asking' | 'waiting_for_person' | 'done' | 'stopped';
  steps: {
    n: number;
    did: string;
    result: string;
    /** What it was, as something still to do. */
    to: string;
    /** By the risk of its control. */
    changes: boolean;
    /** The browser said so. Neither of the two while it is not known, or when the person was quicker. */
    worked: boolean;
    failed: boolean;
    /** The log has an entry that came with it. */
    confirmed: boolean;
  }[];
  /** The centre the person was in when it began: the log of another one is not theirs to read from here. */
  begunIn?: string;
  /** Entries that the Copilot has made in the log during this run. */
  saved: number;
  /** What was meant to be done since the last save and was not, in words. */
  left: string[];
  answers: { question: string; answer: string }[];
  /** What it has asked and not heard yet. */
  asked?: string;
  summary?: string;
  /** Steps that went out, calls of the model, and steps in a row that did not work. */
  n: number;
  calls: number;
  fails: number;
  /** The steps that the model has named and that wait, and the page they are for. */
  kept: { action: 'click' | 'type' | 'choose'; controlId: string; value?: string; to?: string }[];
  page: string;
  /** While a model thinks, no second answer is worked out. */
  claim?: { token: string; until: Date };
  /** The last question of the browser and what it was told, for when the same is sent again. */
  last?: { key: string; event: string; data: Record<string, unknown> };
};
/** One thing that happened on a visit. Its sentence is made when it is read, from what the author wrote about its rules. */
export type Happened = {
  turn: number;
  event: string;
  /** Exact words of the trainee. Missing for what was done without words. */
  quote?: string;
  rules: readonly string[];
  /** For a mistake: what would have been better, the best first. */
  better?: readonly string[];
};
/** What the rules alone say about a visit (SDD 11.1, steps 1 and 3). */
export type RulesPart = {
  engine: string;
  goals: readonly RuleResult[];
  /**
   * The same without what would tell a fact that they never heard, such as an event called "said that he fell". Only where
   * there is such an event. The first is the true one, and for the trainer's evidence.
   */
  goalsToTell?: readonly RuleResult[];
  wentWell: readonly Happened[];
  points: readonly (Happened & { id: string; quote: string })[];
  safety: readonly Happened[];
  /** Unsafe, and heard only uncertainly. For the trainer alone, and never lost (INV-13). */
  perhapsUnsafe?: readonly Happened[];
  missedSomething: boolean;
  /** Missing if nothing true can be said about it. */
  path?: { moments: readonly Moment[] } | { nothingBetter: true };
};
/**
 * Feedback on one visit. The two parts are saved one after the other, each of them once: neither the other part, nor the
 * trainee, nor a trainer ever changes one (INV-12). It holds IDs and quotes, and sentences only where an AI wrote them.
 */
export type DebriefDoc = OfAttempt & {
  version: number;
  byRules?: RulesPart;
  byAi?: AiPart;
  /** How many calls the AI part has taken so far, counted anew when somebody asks for it an hour later. */
  aiCalls?: number;
  selfRating?: { answer: number; note?: string };
  disagreements: readonly { id: string; about: { criterionId: string } | { pointId: string }; note: string }[];
};
/** What an AI has added (SDD 11.1, step 2). */
export type AiPart = {
  /** Of the prompt, and who answered. Nothing if no AI was needed. */
  prompt?: string;
  model?: string;
  goals: readonly (Omit<RuleResult, 'evidence'> & { evidence: readonly { turn: number; quote: string }[] })[];
  /** `better`: the event that was missing. Its words are ours, and only `why` is the AI's. */
  points: readonly { id: string; turn: number; quote: string; why: string; better: string }[];
  /** Lines that are proven to work, by the ID of the point. */
  lines: Readonly<Record<string, string>>;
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
  /**
   * Since a reset. The old secret no longer works, and only the code of that reset sets a new one. The hash stays, so
   * that an invitation from another centre is not mistaken for this person's first one (INV-09).
   */
  secretEndedAt?: Date;
  /** The centre that ended it. Its next invitation may set a new secret, and no other centre's (INV-09). */
  secretEndedBy?: string;
  /**
   * The secret was set with a code that a trainer made, so that trainer may know it. It opens no staff role, in any
   * centre. Changing the secret does not end this: whoever knows it could do that too. Only another code does.
   */
  trainerMayKnowSecret?: boolean;
  adultConfirmedAt?: Date;
  /** Only what the person has changed. The rest is in settings.ts of `identity`. */
  settings?: Partial<Settings>;
  /** Keyed hashes of the browsers that signed in to this login (API 2.1). The newest is last. */
  devices?: string[];
  /** Another value with each change of a consent, so that giving and taking back never pass each other. */
  consentChange?: string;
  /** Belongs to the platform, not to a centre. */
  operator?: boolean;
  /** One of the made-up people whom guests look around as. Nobody can ever sign in as them (SDD 17.1). */
  madeUp?: true;
  /**
   * A one-time code from "pnpm operator", for people whom no centre can help. Only its Argon2id hash, because the script
   * does not know the keys of the server. While it waits, nothing else sets a secret.
   */
  recovery?: { hash: string; until: Date };
};
/** Whom a guest can be (SDD 17.1). */
export type GuestRole = Extract<CentreRole, 'trainee' | 'trainer' | 'reviewer' | 'manager'>;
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
  /** Somebody who only looks around. The ID of this sign-in is their visit's ID (INV-22). `userId`: whom they are now. */
  guest?: {
    role: GuestRole;
    /** Theirs alone. The person whom they are for now keeps their own. */
    settings?: Partial<Settings>;
    /** What there is to look at was made for them. */
    hasOwnThings?: boolean;
    /** Visits begun so far, also those that somebody tries as a trainer. */
    visits?: number;
    /** As in a user. */
    consentChange?: string;
  };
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
/**
 * A one-time code from a centre: only its keyed hash. `resets`: it sets a new secret, and does not only accept.
 * `byTrainer`: made by somebody who is a trainer and no manager. `madeBy`: the login of whoever made it.
 */
export type SignInCode = { hash: string; until: Date; resets: boolean; byTrainer?: boolean; madeBy?: string };
/** One person in one centre. Its ID is the person's ID for that centre, so two centres never see the same one. */
export type MembershipDoc = CentreDoc &
  Editable & {
    userId: string;
    /** As this centre wrote it. What the person is called elsewhere, nobody here learns (INV-09). */
    name: string;
    /** The name in one spelling for every script, for searching. */
    nameKey: string;
    /** As in `users`. It never changes. */
    login: string;
    roles: CentreRole[];
    status: 'invited' | 'active' | 'removed';
    /** The batch named in the invitation. */
    invitedTo?: string;
    /** Opens this membership, and no other. */
    code?: SignInCode | null;
    /** A day in India, such as 2026-12-24. Only while working in this centre. */
    lastSeenOn?: string;
  };
/** A message to one person. Its words are made when it is read, in the language they read then. */
export type NotificationDoc = Doc & {
  userId: string;
  kind: MessageKind;
  /** What goes into the words, such as the trainer's name. Never what was said on a visit. */
  values: Record<string, string>;
  /** Whose visit or what it is about, by language. */
  about?: Goal['text'];
  /** The page it opens. */
  link: string;
  read: boolean;
  createdAt: Date;
};
/** One time that a person agreed. Agreeing again after taking it back makes another, so the history stays. */
export type ConsentDoc = Doc & {
  userId: string;
  purpose: Purpose;
  wordingVersion: number;
  /** The language the words were read in. */
  language: string;
  given: Date;
  withdrawn?: Date;
};
export type CentreSettings = {
  name: string;
  /** Such as SHAKTI. People's IDs start with it. */
  code: string;
  languages: string[];
  keepMonths: number;
  trainersPublishDirectly: boolean;
  independentLimit: number;
};

type Result = Debrief['criteria'][number]['result'];
/**
 * One thing that a trainer did in the review of a visit. It is only ever added, and never changed (INV-12). So the first
 * result, every changed one and whoever changed it can always be read. After "complete" nothing is added.
 */
export type ReviewDoc = OfAttempt & { by: string; createdAt: Date; did: ReviewStep };
export type ReviewStep =
  | {
      kind: 'opened';
      /** How much of the results was there: `revOf` in modules/review. */
      read: number;
    }
  | { kind: 'scores'; results: { criterionId: string; result: Result }[] }
  | {
      kind: 'override';
      /** Counted from 1 in each visit, so that the last one is known for certain. */
      no: number;
      criterionId: string;
      /** The first result, of the rules or an AI. Missing: nobody had judged this goal. */
      first?: Result;
      result: Result;
      reason: string;
      evidence: number[];
    }
  | { kind: 'comment'; text: string; turn?: number }
  | { kind: 'complete'; strengths: string[]; read: number };

/** What is reached with a scope. */
export type ScopedDocs = {
  memberships: MembershipDoc;
  batches: BatchDoc;
  goals: CentreDoc & Editable & Pick<Goal, 'text' | 'criterionIds' | 'active'>;
  scenarios: ScenarioDoc;
  scenarioVersions: VersionDoc;
  assignments: AssignmentDoc;
  attempts: AttemptDoc;
  turns: TurnDoc;
  debriefs: DebriefDoc;
  reviews: ReviewDoc;
  signals: SignalDoc;
  photos: OfAttempt & { deleteBy: Date };
  grants: GrantDoc;
  audit: AuditDoc;
  consents: ConsentDoc;
  notifications: NotificationDoc;
  copilotRuns: CopilotRunDoc;
  centres: Doc &
    Editable &
    CentreSettings & {
      /** The number in the last ID that was given out. */
      lastNumber?: number;
      /** Another value with each change of who is who, so that two such changes never pass each other. */
      peopleChange?: string;
    };
  frameworks: Doc & Omit<Framework, 'id'>;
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
  // The whole centre only to ask whether a scenario is still in use.
  assignments: { ofCentre: true, reach: { batch: 'batchId', centre: 'all' } },
  // A whole batch only to see where everybody is with a visit that was set for it. Who reads what was said is decided
  // by the scope "attempt". The numbers of a batch take only the goals from there.
  attempts: { ofCentre: true, reach: { self: 'traineeId', attempt: '_id', batch: 'batchId' } },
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
