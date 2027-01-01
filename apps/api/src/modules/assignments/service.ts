import {
  type Assignment,
  type CreateAssignment,
  counts,
  dayInIndia,
  type ListAssignments,
  type UpdateAssignment,
} from '@caresim/contracts';
import { type Language, recordedText } from '@caresim/lang';
import type { ClientSession, Db, Filter, MongoClient } from 'mongodb';
import type { z } from 'zod';
import { aheadOf, createTrainersOf } from '../../ahead.ts';
import { now } from '../../clock.ts';
import type { AssignmentDoc, AttemptDoc, BatchDoc, MembershipDoc, VersionDoc } from '../../data/collections.ts';
import { createMessages } from '../../data/messages.ts';
import { scoped, together } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import { ApiError, wrongField } from '../../http/errors.ts';
import type { AuditOfCall } from '../../http/router.ts';
import type { Session } from '../../http/session.ts';
import { newId } from '../../ids.ts';
import { readableIn } from '../../readable.ts';
import { type Act, LIFE } from './life.ts';
import { progressOf } from './progress.ts';
import { mustFitTheKind, ownSettings, type Settings, settle } from './settle.ts';

type Parts = { readonly client: MongoClient; readonly db: Db };
type Changes = z.infer<typeof UpdateAssignment>;

/**
 * What a trainer may still change once trainees can see it (API 4.5). For everybody only for the better. What one person
 * has beside that can also be taken back, or a mistake would stay.
 */
const WHILE_OPEN: readonly (keyof Changes)[] = ['rev', 'due', 'limit', 'exceptions'];
const today = (): string => dayInIndia(now());

function mustNotHavePassed(day: string, field = 'due'): void {
  if (day < today()) throw wrongField(field, 'passed');
}

function mustNotBeArchived({ status }: BatchDoc): void {
  if (status === 'archived') throw new ApiError('INVALID_STATE', { details: { status } });
}

/** Visits that a trainer sets for a batch, or for some of it (SDD 5.2). They keep the exact version of the scenario. */
export function createAssignments({ client, db }: Parts) {
  const scopes = createScopes(db);
  const assignments = scoped(db, 'assignments');
  const [batches, memberships, centres] = [scoped(db, 'batches'), scoped(db, 'memberships'), scoped(db, 'centres')];
  const [versions, scenarios, attempts] = [
    scoped(db, 'scenarioVersions'),
    scoped(db, 'scenarios'),
    scoped(db, 'attempts'),
  ];
  const messages = createMessages(db);
  const trainersOf = createTrainersOf(db);
  const inside = (session?: ClientSession) => (session ? { session } : {});

  /**
   * What somebody sees: all of a batch they train, and as a trainee what was opened for them. Somebody who was moved to
   * another batch after they began still sees that visit, until it is over. A manager sees all.
   */
  async function visible(caller: Session, session?: ClientSession): Promise<Filter<AssignmentDoc>> {
    if (caller.roles.includes('manager')) return {};
    const { userId } = caller;
    const ask = { $or: [{ trainerIds: userId }, { memberIds: userId }] };
    const mine = await batches.list(await scopes.batch(caller), ask, inside(session));
    const idsOf = (field: 'trainerIds' | 'memberIds') =>
      mine.filter((batch) => batch[field].includes(userId)).map(({ _id }) => _id);
    const forMe = { $or: [{ recipients: { $exists: false } }, { recipients: userId }] };
    const begun = (await attempts.list(scopes.self(caller), { kind: 'assigned' }, inside(session)))
      .filter(({ status }) => status === 'active' || status === 'paused')
      .flatMap(({ assignmentId }) => assignmentId ?? []);
    return {
      $or: [
        { batchId: { $in: caller.roles.includes('trainer') ? idsOf('trainerIds') : [] } },
        { batchId: { $in: idsOf('memberIds') }, status: { $ne: 'draft' }, ...forMe },
        { _id: { $in: begun } },
      ],
    };
  }

  /** Found in the whole centre, because "visible" says what of it this person may see. */
  async function reached(caller: Session, id: string, session?: ClientSession): Promise<AssignmentDoc> {
    const ask = { $and: [{ _id: id }, await visible(caller, session)] };
    const found = await assignments.find(scopes.centre(caller), ask, inside(session));
    if (!found) throw new ApiError('NOT_FOUND');
    return found;
  }

  /** The batch, if the caller trains it. A manager reads every batch, and sets no visit in one they do not train. */
  async function trained(caller: Session, batchId: string, session: ClientSession): Promise<BatchDoc> {
    const ask = { _id: batchId, trainerIds: caller.userId };
    const batch = await batches.find(await scopes.batch(caller), ask, { session });
    if (!batch) throw new ApiError('NOT_FOUND');
    return batch;
  }

  /** The version that is set. It must be open to trainees now, in every language that is offered. */
  async function published(
    caller: Session,
    { scenarioId, version: n, languages }: Pick<AssignmentDoc, 'scenarioId' | 'version' | 'languages'>,
    session: ClientSession,
  ): Promise<VersionDoc> {
    const scope = scopes.centre(caller);
    const version = await versions.find(scope, { scenarioId, n }, { session });
    if (!version) throw new ApiError('NOT_FOUND');
    if (version.status !== 'published') throw new ApiError('INVALID_STATE', { details: { status: version.status } });
    const centre = await centres.get(scope, scope.centreId ?? '', { session });
    const isReady = (language: string) =>
      centre.languages.includes(language) && version.languages.some((one) => one.language === language && one.approved);
    const missing = languages.filter((language) => !isReady(language));
    if (missing.length > 0) throw new ApiError('LANGUAGE_NOT_READY', { details: { languages: missing } });
    return version;
  }

  const centreLimit = async (caller: Session, session: ClientSession): Promise<number> => {
    const scope = scopes.centre(caller);
    return (await centres.get(scope, scope.centreId ?? '', { session })).independentLimit;
  };

  /** Everybody who is named in one, by their logins' IDs. */
  const peopleOf = ({ recipients = [], exceptions = [] }: AssignmentDoc): string[] => [
    ...recipients,
    ...exceptions.map(({ traineeId }) => traineeId),
  ];

  /** People are named by their IDs in this centre outside, and by their logins' IDs in the database. */
  async function peopleIn(
    caller: Session,
    ask: Filter<MembershipDoc>,
    session?: ClientSession,
  ): Promise<MembershipDoc[]> {
    return memberships.list(scopes.centre(caller), ask, inside(session));
  }
  /** The trainees of a batch who are named in a request, in the same order. `known`: those named before may have left. */
  async function traineesNamed(
    caller: Session,
    ids: readonly string[],
    { memberIds }: BatchDoc,
    known: readonly string[],
    fieldOf: (i: number) => string,
    session: ClientSession,
  ): Promise<string[]> {
    const found = await peopleIn(caller, { _id: { $in: [...ids] } }, session);
    const byId = new Map(found.map(({ _id, userId }) => [_id, userId]));
    if (ids.some((id) => !byId.has(id))) throw new ApiError('NOT_FOUND');
    return ids.map((id, i) => {
      const userId = byId.get(id) ?? '';
      if (!memberIds.includes(userId) && !known.includes(userId)) throw wrongField(fieldOf(i), 'not_in_batch');
      if (ids.indexOf(id) < i) throw wrongField(fieldOf(i), 'twice');
      return userId;
    });
  }

  async function namedIn(
    caller: Session,
    batch: BatchDoc,
    given: { recipientIds?: string[] | undefined; exceptions?: Changes['exceptions'] },
    known: readonly string[],
    session: ClientSession,
  ) {
    const { recipientIds, exceptions } = given;
    const recipients =
      recipientIds && (await traineesNamed(caller, recipientIds, batch, known, (i) => `recipientIds.${i}`, session));
    const ids = exceptions?.map(({ traineeId }) => traineeId) ?? [];
    const users = await traineesNamed(caller, ids, batch, known, (i) => `exceptions.${i}.traineeId`, session);
    const own = exceptions?.map(({ due, limit }, i) => ({
      traineeId: users[i] ?? '',
      ...(due === undefined ? {} : { due }),
      ...(limit === undefined ? {} : { limit }),
    }));
    return { ...(recipients ? { recipients } : {}), ...(own ? { exceptions: own } : {}) };
  }

  /**
   * An exception for somebody who does not get the visit, or that gives less than everybody has, is a mistake. So is a
   * day that has passed, unless it stood there before.
   */
  function mustBeMore(
    asked: Changes['exceptions'],
    named: Settings['exceptions'],
    settled: Settings,
    before: Settings['exceptions'] = [],
  ): void {
    for (const [i, own] of (asked ?? []).entries()) {
      const userId = named?.[i]?.traineeId ?? '';
      if (settled.recipients && !settled.recipients.includes(userId))
        throw wrongField(`exceptions.${i}.traineeId`, 'not_a_recipient');
      if (own.due !== undefined) {
        const was = before.find(({ traineeId }) => traineeId === userId)?.due;
        if (own.due !== was) mustNotHavePassed(own.due, `exceptions.${i}.due`);
        if (own.due < settled.due) throw wrongField(`exceptions.${i}.due`, 'less_than_all');
      }
      if (own.limit !== undefined && settled.limit !== undefined && own.limit < settled.limit)
        throw wrongField(`exceptions.${i}.limit`, 'less_than_all');
    }
  }

  /**
   * Opening looks at the scenario and the batch, and retiring one or archiving the other looks for open visits. So that
   * two such steps never pass each other, this one also writes on both. The prepared demo is nobody's to write on.
   */
  async function holdBoth(caller: Session, { scenarioId, batchId }: AssignmentDoc, session: ClientSession) {
    const mark = { openedVisit: newId() };
    await scenarios.noteIf(scopes.centre(caller), scenarioId, {}, mark, { session });
    await batches.noteIf(await scopes.batch(caller), batchId, {}, mark, { session });
  }

  const attemptsOf = async (caller: Session, ids: readonly string[], who: 'mine' | 'all') => {
    const ask: Filter<AttemptDoc> = { kind: 'assigned', assignmentId: { $in: [...ids] } };
    return who === 'mine' ? attempts.list(scopes.self(caller), ask) : attempts.list(await scopes.batch(caller), ask);
  };

  const plain = (doc: AssignmentDoc, language: string) => {
    const { _id, rev, status, version, title, batchId, mode, languages, inputs, camera, supervised, hints } = doc;
    return {
      ...{ id: _id, rev, status, version, title: title[language] ?? title.en ?? '', batchId, mode, languages, inputs },
      ...{ camera, supervised, hints },
    };
  };

  /**
   * For a trainer: every setting. For a trainee: what they have themselves, and nothing about anybody else. A manager
   * reads every visit like a trainer, but one that they do themselves as a trainee, so that they too are told before
   * they start what will be recorded.
   */
  async function shown(caller: Session, docs: readonly AssignmentDoc[], language: Language): Promise<Assignment[]> {
    const { userId, roles } = caller;
    const mine = await batches.list(await scopes.batch(caller), {
      $or: [{ trainerIds: userId }, { memberIds: userId }],
    });
    const trains = new Set(mine.flatMap(({ _id, trainerIds }) => (trainerIds.includes(userId) ? [_id] : [])));
    const belongs = new Set(mine.flatMap(({ _id, memberIds }) => (memberIds.includes(userId) ? [_id] : [])));
    const doesIt = ({ batchId, status, recipients }: AssignmentDoc) =>
      roles.includes('trainee') && status !== 'draft' && belongs.has(batchId) && (recipients?.includes(userId) ?? true);
    const readsAll = (doc: AssignmentDoc) => trains.has(doc.batchId) || (roles.includes('manager') && !doesIt(doc));
    const named = docs.flatMap(({ recipients = [], exceptions = [] }) => [
      ...recipients,
      ...exceptions.map(({ traineeId }) => traineeId),
    ]);
    const people = await peopleIn(caller, { userId: { $in: [...new Set(named)] } });
    const idOf = new Map(people.map(({ userId, _id }) => [userId, _id]));
    const forTrainee = docs.filter((doc) => !readsAll(doc));
    const tried = await attemptsOf(
      caller,
      forTrainee.map(({ _id }) => _id),
      'mine',
    );
    const trainers = await trainersOf(
      caller,
      forTrainee.map(({ batchId }) => batchId),
    );
    const setWith = forTrainee.map(({ scenarioId, version: n }) => ({ scenarioId, n }));
    const played = setWith.length === 0 ? [] : await versions.list(scopes.centre(caller), { $or: setWith });
    const about = docs.map(({ scenarioId, version: n }) => ({ scenarioId, n }));
    const paused =
      about.length === 0
        ? []
        : await versions.some(scopes.centre(caller), { $or: about, status: 'suspended' }, ['scenarioId', 'n']);
    const isPaused = (doc: AssignmentDoc) =>
      paused.some(({ scenarioId, n }) => scenarioId === doc.scenarioId && n === doc.version);
    return Promise.all(
      docs.map(async (doc): Promise<Assignment> => {
        const mark = isPaused(doc) ? { paused: true as const } : {};
        const { _id, due, limit, recipients, exceptions = [] } = doc;
        if (readsAll(doc)) {
          return {
            ...{ ...plain(doc, language), ...mark, scenarioId: doc.scenarioId, due },
            ...(limit === undefined ? {} : { limit }),
            ...(recipients ? { recipientIds: recipients.flatMap((userId) => idOf.get(userId) ?? []) } : {}),
            exceptions: exceptions.flatMap(({ traineeId, ...own }) => {
              const id = idOf.get(traineeId);
              return id === undefined ? [] : [{ traineeId: id, ...own }];
            }),
          };
        }
        const own = ownSettings(doc, caller.userId);
        const mine = tried.filter(({ assignmentId }) => assignmentId === _id);
        const left = own.limit === undefined ? undefined : Math.max(0, own.limit - mine.filter(counts).length);
        const reads = readableIn(language, doc.languages);
        const version = played.find(({ scenarioId, n }) => scenarioId === doc.scenarioId && n === doc.version);
        const begun = mine.find(({ status }) => status === 'active' || status === 'paused');
        return {
          ...{ ...plain(doc, reads), ...mark, ...own, myStatus: progressOf(mine, own.due) },
          ...(version ? aheadOf(version, reads) : {}),
          trainers: trainers.get(doc.batchId) ?? [],
          ...(begun ? { openAttemptId: begun._id } : {}),
          ...(left === undefined ? {} : { attemptsLeft: left }),
          recorded: await recordedText(doc, language),
        };
      }),
    );
  }
  async function one(caller: Session, doc: AssignmentDoc, language: Language): Promise<Assignment> {
    const [found] = await shown(caller, [doc], language);
    if (!found) throw new ApiError('NOT_FOUND');
    return found;
  }

  /** What the log says: no names, and the people by their IDs in this centre. */
  async function logged(caller: Session, doc: AssignmentDoc, fields: readonly string[], session: ClientSession) {
    const { recipients, exceptions = [], limit, inputs, ...rest } = doc;
    const ids = [...(recipients ?? []), ...exceptions.map(({ traineeId }) => traineeId)];
    const people = await peopleIn(caller, { userId: { $in: ids } }, session);
    const idOf = (userId: string) => people.find((one) => one.userId === userId)?._id ?? '';
    const own = exceptions.map(({ traineeId, due = '', limit: tries = '' }) =>
      `${idOf(traineeId)} ${due} ${tries}`.trim(),
    );
    const all: Readonly<Record<string, string | number | boolean | null | readonly string[]>> = {
      ...{ batchId: rest.batchId, mode: rest.mode, languages: rest.languages, due: rest.due, camera: rest.camera },
      ...{ supervised: rest.supervised, hints: rest.hints, inputs, limit: limit ?? null },
      ...{ recipientIds: recipients?.map(idOf) ?? null, exceptions: own },
    };
    return Object.fromEntries(Object.entries(all).filter(([name]) => fields.includes(name)));
  }
  const ALL_FIELDS = [
    ...['batchId', 'mode', 'languages', 'due', 'camera', 'supervised', 'hints', 'inputs', 'limit'],
    ...['recipientIds', 'exceptions'],
  ];

  /** One step of the table in SDD 5.2. */
  async function step(
    caller: Session,
    id: string,
    act: Act,
    language: Language,
    audit: AuditOfCall,
    more: (doc: AssignmentDoc, batch: BatchDoc, session: ClientSession) => Promise<Partial<Settings>>,
  ): Promise<Assignment> {
    const saved = await together(client, async (session) => {
      const before = await reached(caller, id, session);
      const batch = await trained(caller, before.batchId, session);
      const { from, to } = LIFE[act];
      if (before.status !== from) throw new ApiError('INVALID_STATE', { details: { status: before.status } });
      const changes = { ...(await more(before, batch, session)), status: to };
      const doc = await assignments.edit(await scopes.batch(caller), id, before.rev, changes, { session });
      const fields = before.due === doc.due ? [] : ['due'];
      await audit.record(
        {
          target: { kind: 'assignment', id },
          before: { status: from, ...(await logged(caller, before, fields, session)) },
          after: { status: to, ...(await logged(caller, doc, fields, session)) },
        },
        { session },
      );
      return doc;
    });
    return one(caller, saved, language);
  }

  /** Everything that must be true at the moment when trainees can go in. */
  async function mustBeAbleToOpen(caller: Session, doc: AssignmentDoc, batch: BatchDoc, session: ClientSession) {
    mustNotBeArchived(batch);
    await published(caller, doc, session);
    await holdBoth(caller, doc, session);
  }

  return {
    async list(
      caller: Session,
      { status, batchId, limit, cursor }: z.infer<typeof ListAssignments>,
      language: Language,
    ) {
      const ask = { $and: [await visible(caller), status ? { status } : {}, batchId ? { batchId } : {}] };
      const page = { limit, ...(cursor === undefined ? {} : { cursor }) };
      const { items, next } = await assignments.page(scopes.centre(caller), ask, page);
      return { items: await shown(caller, items, language), ...(next === undefined ? {} : { next }) };
    },

    /** For a trainee also what they read before they go in. */
    async get(caller: Session, id: string, language: Language): Promise<Assignment> {
      const doc = await reached(caller, id);
      const assignment = await one(caller, doc, language);
      if (assignment.myStatus === undefined) return assignment;
      const { scenarioId, version: n } = doc;
      const version = await versions.find(scopes.centre(caller), { scenarioId, n });
      const words = version?.content.text;
      const { briefing, contentNote } = { ...words?.en, ...words?.[readableIn(language, doc.languages)] };
      return {
        ...assignment,
        ...(briefing === undefined ? {} : { briefing }),
        ...(contentNote === undefined ? {} : { contentNote }),
      };
    },

    async create(caller: Session, asked: z.infer<typeof CreateAssignment>, language: Language, audit: AuditOfCall) {
      const { id, recipientIds, exceptions, limit, languages, ...rest } = asked;
      mustFitTheKind(asked.mode, asked);
      const saved = await together(client, async (session) => {
        const scope = await scopes.batch(caller);
        const batch = await trained(caller, rest.batchId, session);
        // The same request again: whoever was named the first time may have left the batch since.
        const first = await assignments.find(scope, { _id: id }, { session });
        const known = first ? peopleOf(first) : [];
        const named = await namedIn(caller, batch, { recipientIds, exceptions }, known, session);
        const given = {
          ...{ ...rest, ...named, languages: [...new Set(languages)] },
          ...(limit === undefined ? {} : { limit }),
        };
        const settings = settle(given, await centreLimit(caller, session));
        const extra = { ...settings, status: 'draft' as const, title: {} };
        const { doc, isNew } = await assignments.create(scope, { _id: id, ...given }, extra, { session });
        if (!isNew) {
          audit.nothingChanged();
          return doc;
        }
        mustNotBeArchived(batch);
        mustNotHavePassed(settings.due);
        mustBeMore(exceptions, named.exceptions, settings);
        const { content } = await published(caller, doc, session);
        const titles = Object.entries(content.text).flatMap(([tag, { title }]) => (title ? [[tag, title]] : []));
        const after = {
          ...{ scenarioId: doc.scenarioId, version: doc.version, status: 'draft' },
          ...(await logged(caller, doc, ALL_FIELDS, session)),
        };
        await audit.record({ target: { kind: 'assignment', id }, after }, { session });
        return assignments.note(scope, id, { title: Object.fromEntries(titles) }, { session });
      });
      return one(caller, saved, language);
    },

    async update(caller: Session, id: string, { rev, ...asked }: Changes, language: Language, audit: AuditOfCall) {
      const saved = await together(client, async (session) => {
        const before = await reached(caller, id, session);
        const own = await trained(caller, before.batchId, session);
        const given = Object.entries(asked).flatMap(([name, value]) =>
          value !== undefined ? [name as keyof Changes] : [],
        );
        const isOpen = before.status === 'open';
        if (before.status === 'closed' || (isOpen && given.some((name) => !WHILE_OPEN.includes(name))))
          throw new ApiError('INVALID_STATE', { details: { status: before.status } });

        const batch = asked.batchId === undefined ? own : await trained(caller, asked.batchId, session);
        const { recipientIds, exceptions, limit, ...rest } = asked;
        const known = batch._id === before.batchId ? peopleOf(before) : [];
        const people = { recipientIds: recipientIds ?? undefined, exceptions };
        const named = await namedIn(caller, batch, people, known, session);
        const mode = asked.mode ?? before.mode;
        mustFitTheKind(mode, asked);
        const { recipients: _, limit: __, ...kept } = settingsOf(before);
        const recipients = recipientIds === null ? undefined : (named.recipients ?? before.recipients);
        const tries = limit === null ? undefined : (limit ?? before.limit);
        const merged = {
          ...kept,
          ...Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined)),
          // Whoever a draft no longer goes to has no more than others either.
          exceptions:
            named.exceptions ??
            (kept.exceptions ?? []).filter(
              ({ traineeId }) => isOpen || (recipients ?? batch.memberIds).includes(traineeId),
            ),
          ...(recipients ? { recipients } : {}),
          ...(tries === undefined ? {} : { limit: tries }),
        };
        if (asked.languages) merged.languages = [...new Set(asked.languages)];
        const settings = settle(merged, await centreLimit(caller, session));

        const { limit: newLimit, recipients: newRecipients, ...others } = settings;
        const without = [
          ...(newLimit === undefined ? (['limit'] as const) : []),
          ...(newRecipients === undefined ? (['recipients'] as const) : []),
        ];
        const scope = await scopes.batch(caller);
        // First, so that an old page hears "someone else saved first" and nothing else.
        const changes = {
          ...others,
          ...(newLimit === undefined ? {} : { limit: newLimit }),
          ...(newRecipients ? { recipients: newRecipients } : {}),
        };
        const edited = await assignments.edit(scope, id, rev, changes, { session });
        const doc =
          without.length === 0
            ? edited
            : ((await assignments.noteIf(scope, id, {}, {}, { session, without })) ?? edited);

        if (isOpen && settings.due < before.due) throw wrongField('due', 'not_later');
        if (isOpen && (settings.limit ?? 0) < (before.limit ?? 0)) throw wrongField('limit', 'not_more');
        if (settings.due !== before.due) mustNotHavePassed(settings.due);
        mustBeMore(exceptions, named.exceptions, settings, before.exceptions);
        // In a draft these may all have changed. Whoever is named must still be in the batch.
        if (!isOpen) {
          mustNotBeArchived(batch);
          const gone = settings.recipients?.findIndex((userId) => !batch.memberIds.includes(userId)) ?? -1;
          if (gone !== -1 && asked.batchId !== undefined) throw wrongField(`recipientIds.${gone}`, 'not_in_batch');
          if (asked.languages) await published(caller, doc, session);
        }
        const fields = [...given.map(String), ...(limit === null ? ['limit'] : [])];
        await audit.record(
          {
            target: { kind: 'assignment', id },
            before: await logged(caller, before, fields, session),
            after: await logged(caller, doc, fields, session),
          },
          { session },
        );
        return doc;
      });
      return one(caller, saved, language);
    },

    /** From here on the trainees see it. They are told so, once. */
    open: (caller: Session, id: string, language: Language, audit: AuditOfCall) =>
      step(caller, id, 'open', language, audit, async (doc, batch, session) => {
        mustNotHavePassed(doc.due);
        await mustBeAbleToOpen(caller, doc, batch, session);
        const to = batch.memberIds.filter((userId) => doc.recipients?.includes(userId) ?? true);
        const about = { en: '', ...doc.title };
        await messages.send(caller, to, { kind: 'visit_ready', values: {}, about, link: `/visits/${id}` }, { session });
        return {};
      }),

    /** Nobody can start it any more. Whoever is inside may finish. */
    close: (caller: Session, id: string, language: Language, audit: AuditOfCall) =>
      step(caller, id, 'close', language, audit, async () => ({})),

    reopen: (caller: Session, id: string, due: string, language: Language, audit: AuditOfCall) =>
      step(caller, id, 'reopen', language, audit, async (doc, batch, session) => {
        mustNotHavePassed(due);
        if (due < doc.due) throw wrongField('due', 'not_later'); // "Trainer extends" (SDD 5.2).
        await mustBeAbleToOpen(caller, doc, batch, session);
        const { exceptions = [], limit } = settle({ ...settingsOf(doc), due }, doc.limit ?? 0);
        return { due, exceptions, ...(limit === undefined ? {} : { limit }) };
      }),

    /** Where everybody is. No word of any visit. Whoever has left the batch after they began is still here (API 4.5). */
    async progress(caller: Session, id: string) {
      const doc = await reached(caller, id);
      if (!caller.roles.includes('manager')) {
        const isTheirs = await batches.find(await scopes.batch(caller), {
          _id: doc.batchId,
          trainerIds: caller.userId,
        });
        if (!isTheirs) throw new ApiError('NOT_FOUND');
      }
      const batch = await batches.get(await scopes.batch(caller), doc.batchId);
      const tried = await attemptsOf(caller, [id], 'all');
      const set = batch.memberIds.filter((userId) => doc.recipients?.includes(userId) ?? true);
      const everybody = [...new Set([...set, ...tried.map(({ traineeId }) => traineeId)])];
      const people = await peopleIn(caller, { userId: { $in: everybody } });
      const items = everybody.flatMap((userId) => {
        const person = people.find((one) => one.userId === userId);
        if (!person) return [];
        const theirs = tried.filter(({ traineeId }) => traineeId === userId);
        const { due } = ownSettings(doc, userId);
        return [
          {
            trainee: { id: person._id, name: person.name },
            status: progressOf(theirs, due),
            attemptIds: theirs.filter(counts).map(({ _id }) => _id),
          },
        ];
      });
      return { items };
    },
  };
}

/** The settings alone, without what else a document holds. */
function settingsOf(doc: AssignmentDoc): Settings {
  const { batchId, mode, languages, inputs, due, limit, camera, supervised, hints, recipients, exceptions } = doc;
  return {
    ...{ batchId, mode, languages, inputs, due, camera, supervised, hints },
    ...(limit === undefined ? {} : { limit }),
    ...(recipients ? { recipients } : {}),
    ...(exceptions ? { exceptions } : {}),
  };
}

export type Assignments = ReturnType<typeof createAssignments>;
