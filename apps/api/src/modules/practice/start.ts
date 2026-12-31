import { type AttemptStart, CompleteContent, type ScenarioContent, type StartAttempt } from '@caresim/contracts';
import { brokenRules, startState } from '@caresim/engine';
import type { ClientSession } from 'mongodb';
import type { z } from 'zod';
import { now } from '../../clock.ts';
import type { AssignmentDoc, AttemptDoc, VersionDoc } from '../../data/collections.ts';
import { scoped, together } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import { attemptsThatAre } from '../../data/time.ts';
import { ApiError, wrongField } from '../../http/errors.ts';
import type { Session, SignIn } from '../../http/session.ts';
import { newId } from '../../ids.ts';
import { newToken } from '../../keyed.ts';
import { CLOSING, hashOfKey, isOpen } from './attempts.ts';
import { createForTrainee } from './for-trainee.ts';
import { isDrawn } from './sample.ts';
import type { PracticeParts } from './service.ts';
import { startView, titlesOf } from './view.ts';

type Asked = z.infer<typeof StartAttempt>;
type Kind = Asked['kind'];
/** What the contract calls the thing that is started, for each kind. */
const NAMED_BY = {
  assigned: 'assignmentId',
  free: 'scenarioId',
  preview: 'versionId',
  demo: 'scenarioId',
} as const satisfies Record<Kind, keyof Asked>;

/** What was open to trainees once. The newest of these decides, so taking it back opens no older one. */
export const WERE_OPEN = ['published', 'suspended', 'retired'] as const;
/** A closed tab never blocks anyone: a new one of these ends the one before (SDD 5.3). */
const REPLACES: readonly Kind[] = ['preview', 'demo'];
/** A trainer reviews these, so one in ten of them is scored first (SDD 11.4). */
const REVIEWED: readonly Kind[] = ['assigned', 'free'];
/** So long the same request, sent again, gets the same key. Later it takes the PIN, as every other device does. */
export const SAME_REQUEST = 2 * 60_000;

type Plan = Pick<AttemptDoc, 'mode'> & {
  readonly version: VersionDoc;
  readonly openKey: string;
  readonly assignment?: AssignmentDoc;
  /** How many attempts that count they may have. Missing: any number. */
  readonly limit?: number | undefined;
};

/** Everything that a visit needs to be shown and played. A published version has it; a draft may not. */
const canBePlayed = (content: ScenarioContent): boolean =>
  CompleteContent.safeParse(content).success &&
  content.meta.setting !== undefined &&
  content.stages.length > 0 &&
  content.stages.every(({ cue }) => cue !== undefined) &&
  content.characters.every(({ figure }) => figure !== undefined) &&
  brokenRules(content).length === 0;

/** What the trainer asked for has to be agreed to: at the start, and again before another device (API 4.6). */
export async function mustAllowCamera(
  { consents }: Pick<PracticeParts['identity'], 'consents'>,
  caller: Session,
  camera: AttemptDoc['camera'],
): Promise<void> {
  if (camera !== 'off') await consents.mustHave(caller, 'presence_check');
  if (camera === 'presence_photo') await consents.mustHave(caller, 'start_photo');
}

/** Visits with Mr. Joshi that one guest may begin. Nobody needs more in two hours. */
const MOST_DEMOS = 10;

/** One open visit of free practice for each scenario and person. */
export const freeKey = ({ userId }: Session, scenarioId: string): string => `f:${scenarioId}:${userId}`;

export function createStart({ client, db, identity }: PracticeParts) {
  const scopes = createScopes(db);
  const attempts = scoped(db, 'attempts');
  const versions = scoped(db, 'scenarioVersions');
  const assignments = scoped(db, 'assignments');
  const forTrainee = createForTrainee(db);
  const batches = scoped(db, 'batches');
  const centres = scoped(db, 'centres');

  /** Which kinds somebody may start (API 4.6). */
  function mayStart({ roles, guestVisit }: Session, kind: Kind): boolean {
    if (kind === 'preview') return roles.includes('trainer') || roles.includes('reviewer');
    return roles.includes('trainee') && (kind === 'demo') === (guestVisit !== undefined);
  }

  /** The open visits set for this person as a trainee, and not those that they set for others. */
  async function setFor(caller: Session, ask: { _id?: string; scenarioId?: string }): Promise<AssignmentDoc[]> {
    const scope = await scopes.batch(caller);
    const found = await assignments.list(scope, { ...ask, status: { $ne: 'draft' } });
    const inBatches = { _id: { $in: found.map(({ batchId }) => batchId) }, memberIds: caller.userId };
    const theirs = new Set((await batches.list(scope, inBatches)).map(({ _id }) => _id));
    return found.filter(
      ({ batchId, recipients }) => theirs.has(batchId) && (recipients?.includes(caller.userId) ?? true),
    );
  }

  function mustOffer(languages: readonly string[], { language }: Asked): void {
    if (!languages.includes(language)) throw wrongField('language', 'not_offered');
  }

  /** Nobody new comes in while a scenario is paused. Whoever is inside already is led back to their visit (SDD 5.1). */
  async function pausedFor(caller: Session, openKey: string): Promise<ApiError> {
    const inside = await attempts.find(scopes.self(caller), { openKey });
    if (!inside || !isOpen(inside)) return new ApiError('SCENARIO_SUSPENDED');
    return new ApiError('ATTEMPT_OPEN', { details: { attemptId: inside._id } });
  }

  async function planAssigned(caller: Session, asked: Asked): Promise<Plan> {
    const { assignmentId: id = '' } = asked;
    const [assignment] = await setFor(caller, { _id: id });
    if (!assignment) throw new ApiError('NOT_FOUND');
    if (assignment.status === 'closed') throw new ApiError('ASSIGNMENT_CLOSED');
    const { scenarioId, version: n, mode, camera } = assignment;
    const version = await versions.find(scopes.centre(caller), { scenarioId, n });
    if (!version) throw new Error('A visit was set with a version that is not there');
    const openKey = `a:${id}:${caller.userId}`;
    if (version.status === 'suspended') throw await pausedFor(caller, openKey);
    mustOffer(assignment.languages, asked);
    // Nobody can have a code yet: S5-05 makes them.
    if (assignment.supervised) throw new ApiError('CLASS_CODE_INVALID');
    await mustAllowCamera(identity, caller, camera);
    const own = assignment.exceptions?.find(({ traineeId }) => traineeId === caller.userId);
    const limit = mode === 'independent' ? (own?.limit ?? assignment.limit) : undefined; // SDD 5.4
    return { version, mode, assignment, limit, openKey };
  }

  /** The newest version that was ever open to trainees decides, so pausing it does not open an older one. */
  const liveOf = (versionsOfOne: readonly VersionDoc[]): VersionDoc | undefined =>
    versionsOfOne.toSorted((a, b) => b.n - a.n)[0];

  /** The languages somebody may use in a version: approved in it, and taught in this centre. */
  async function offered(caller: Session): Promise<(version: Pick<VersionDoc, 'languages'>) => string[]> {
    const centre = await centres.get(scopes.centre(caller), caller.centreId ?? '');
    return ({ languages }) =>
      languages.flatMap((one) => (one.approved && centre.languages.includes(one.language) ? [one.language] : []));
  }

  /** Free practice of a scenario is closed while an independent visit with it is open (SDD 5.4). */
  const isClosedFor = async (caller: Session, scenarioId: string): Promise<boolean> =>
    (await setFor(caller, { scenarioId })).some(({ mode, status }) => mode === 'independent' && status === 'open');

  async function liveVersion(caller: Session, scenarioId: string): Promise<VersionDoc> {
    const live = liveOf(await versions.list(scopes.centre(caller), { scenarioId, status: { $in: [...WERE_OPEN] } }));
    if (!live || live.status === 'retired') throw new ApiError('NOT_FOUND');
    if (live.status === 'suspended') throw await pausedFor(caller, freeKey(caller, scenarioId));
    return live;
  }

  async function planOpen(caller: Session, asked: Asked): Promise<Plan> {
    const { scenarioId = '', kind } = asked;
    const version = await liveVersion(caller, scenarioId);
    mustOffer((await offered(caller))(version), asked);
    if (kind === 'demo') return { version, mode: 'free', openKey: `d:${caller.guestVisit}` };
    if (await isClosedFor(caller, scenarioId)) throw new ApiError('PRACTICE_CLOSED');
    return { version, mode: 'free', openKey: freeKey(caller, scenarioId) };
  }

  async function planPreview(caller: Session, asked: Asked, session?: ClientSession): Promise<Plan> {
    const version = await versions.get(scopes.centre(caller), asked.versionId ?? '', session ? { session } : {});
    if (!canBePlayed(version.content)) throw wrongField('versionId', 'not_complete');
    mustOffer(Object.keys(version.content.text), asked);
    // Every guest is the same trainer, and each has a visit of their own (INV-22).
    const own = caller.guestVisit === undefined ? '' : `:${caller.guestVisit}`;
    return { version, mode: 'free', openKey: `p:${version._id}:${caller.userId}${own}` };
  }

  /**
   * Saving a draft ends the previews it can see. So that one that begins in the same moment never passes it by, this
   * writes on the version too: the later of the two looks again. What was once open is never written on (INV-04).
   */
  async function holdDraft(caller: Session, versionId: string, session: ClientSession): Promise<void> {
    const canStillChange = { status: { $nin: [...WERE_OPEN] } };
    await versions.noteIf(scopes.centre(caller), versionId, canStillChange, { openedPreview: newId() }, { session });
  }

  /** The first result again, if it is the same request from the same browser and nothing has happened since. */
  async function again(caller: Session, signIn: SignIn, asked: Asked, doc: AttemptDoc): Promise<AttemptStart> {
    const field = NAMED_BY[asked.kind];
    const isSame = doc.kind === asked.kind && doc.language === asked.language && doc[field] === asked[field];
    if (!isSame || !isOpen(doc)) throw new ApiError('ID_IN_USE');
    const isNew = doc.n === 0 && doc.status === 'active' && now().getTime() - doc.startedAt.getTime() < SAME_REQUEST;
    // Otherwise whoever knows the ID would get the key without the PIN (SDD 9.3).
    if (!isNew || doc.device.no !== 1 || doc.device.signInId !== signIn.id)
      throw new ApiError('ATTEMPT_OPEN', { details: { attemptId: doc._id } });
    const { content } = await versions.get(scopes.centre(caller), doc.versionId);
    return startView(
      doc,
      content,
      identity.attemptKey(doc._id, 1, doc.device.chance),
      [],
      await forTrainee(caller, doc, content, []),
    );
  }

  /** Nothing else may be open. What only time has closed is tidied here, so that it does not block anybody (INV-21). */
  async function makeRoom(caller: Session, kind: Kind, openKey: string, session: ClientSession): Promise<void> {
    const mine = scopes.self(caller);
    const closed = { status: 'abandoned', updatedAt: now() } as const;
    if (REPLACES.includes(kind)) {
      await attempts.noteAll(mine, { kind, openKey: { $exists: true } }, closed, { session, without: CLOSING });
      return;
    }
    const open = await attempts.find(mine, { openKey }, { session });
    if (!open) return;
    if (isOpen(open)) throw new ApiError('ATTEMPT_OPEN', { details: { attemptId: open._id } });
    await attempts.noteAll(mine, { _id: open._id }, closed, { session, without: CLOSING });
  }

  async function mustHaveTriesLeft(caller: Session, plan: Plan, session: ClientSession): Promise<void> {
    if (plan.limit === undefined || !plan.assignment) return;
    const counted = {
      ...{ kind: 'assigned' as const, assignmentId: plan.assignment._id, spokenTurns: { $gt: 0 } },
      $nor: [attemptsThatAre('stopped')], // A safety stop never costs the trainee anything (SDD 5.3).
    };
    if ((await attempts.count(scopes.self(caller), counted, { session })) >= plan.limit)
      throw new ApiError('ATTEMPT_LIMIT');
  }

  async function start(caller: Session, signIn: SignIn, asked: Asked): Promise<AttemptStart> {
    const { id, kind, language, classCode } = asked;
    if (!mayStart(caller, kind)) throw new ApiError('FORBIDDEN');
    if (asked[NAMED_BY[kind]] === undefined) throw wrongField(NAMED_BY[kind], 'needed');
    if (classCode !== undefined && kind !== 'assigned') throw wrongField('classCode', 'not_needed');
    const mine = scopes.self(caller);
    const before = await attempts.find(mine, { _id: id });
    if (before) return again(caller, signIn, asked, before);

    const plan = await (kind === 'assigned' ? planAssigned : kind === 'preview' ? planPreview : planOpen)(
      caller,
      asked,
    );
    // One visitor alone cannot use up the day for everybody.
    if (kind === 'demo') {
      if ((await attempts.count(mine, { kind })) >= MOST_DEMOS) throw new ApiError('DEMO_LIMIT');
      await identity.countDemo('visits');
    }
    const { mode, assignment, openKey } = plan;
    let { version } = plan;
    // Two at the same moment: the index of "openKey" lets one through. The other is run again, and then finds it.
    const { doc, isNew } = await together(client, async (session) => {
      const meanwhile = await attempts.find(mine, { _id: id }, { session });
      if (meanwhile) return { doc: meanwhile, isNew: false };
      // A draft may have been saved since: read again, so that the visit begins as the draft is now.
      if (kind === 'preview') {
        version = (await planPreview(caller, asked, session)).version;
        await holdDraft(caller, version._id, session);
      }
      const { content } = version;
      await makeRoom(caller, kind, openKey, session);
      await mustHaveTriesLeft(caller, plan, session);
      const [time, chance] = [now(), newToken()];
      const hash = hashOfKey(identity.attemptKey(id, 1, chance));
      const given = { _id: id, traineeId: caller.userId, kind, language, scenarioId: version.scenarioId };
      return attempts.create(
        mine,
        { ...given, versionId: version._id, ...(assignment ? { assignmentId: assignment._id } : {}) },
        {
          ...{ mode, title: titlesOf(content), state: startState(content), n: 0, spokenTurns: 0, garland: [], openKey },
          ...{ status: 'active', shared: kind === 'demo', startedAt: time, lastTurnAt: time, updatedAt: time },
          ...(assignment ? { batchId: assignment.batchId } : {}),
          ...(assignment?.camera === 'presence_photo' ? { needsPhoto: true } : {}),
          camera: assignment?.camera ?? 'off',
          ...(REVIEWED.includes(kind) && isDrawn() ? { scoresFirst: 'waiting' as const } : {}),
          device: { no: 1, hash, chance, signInId: signIn.id, since: time, turn: 0 },
        },
        { session },
      );
    });
    if (!isNew) return again(caller, signIn, asked, doc);
    const { content } = version;
    const key = identity.attemptKey(id, 1, doc.device.chance);
    return startView(doc, content, key, [], await forTrainee(caller, doc, content, []));
  }

  return { start, offered, liveOf, isClosedFor };
}
export type Start = ReturnType<typeof createStart>;
