import type { CheckReport, DecideVersion, SaveVersion, ScenarioContent, Version } from '@caresim/contracts';
import { quickFindings } from '@caresim/engine';
import type { Language } from '@caresim/lang';
import type { ClientSession } from 'mongodb';
import type { z } from 'zod';
import { now } from '../../clock.ts';
import type { ScenarioDoc, VersionDoc } from '../../data/collections.ts';
import { fingerprint, scoped, together } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import { ApiError, wrongField } from '../../http/errors.ts';
import type { AuditOfCall } from '../../http/router.ts';
import type { Session } from '../../http/session.ts';
import { newId } from '../../ids.ts';
import { changesBetween } from './compare.ts';
import { contentsWithoutHiddenFacts, givesAway } from './hide.ts';
import { type Act, LIFE, UNFINISHED, whyNot } from './life.ts';
import { mustBeComplete, readyLanguages } from './ready.ts';
import type { StudioParts } from './service.ts';
import { createViews, liveOf, seesHiddenFacts, titleOf } from './view.ts';

type Found = { readonly scenario: ScenarioDoc; readonly version: VersionDoc };
type Changes = Partial<
  Pick<VersionDoc, 'status' | 'content' | 'languages' | 'writerIds' | 'findings' | 'findingsAre' | 'decisions'>
> &
  Partial<Pick<VersionDoc, 'fingerprint' | 'note' | 'pausedBecause' | 'restoredBecause' | 'goalWording'>>;
/** Each time, somebody saved between the check and the change. More than this cannot happen by chance. */
const MOST_TRIES = 3;

const noneApproved = ({ text }: ScenarioContent): VersionDoc['languages'] =>
  Object.keys(text).map((language) => ({ language, approved: false }));

export const newVersion = (
  { userId }: Session,
  { writerIds, ...given }: Pick<VersionDoc, 'scenarioId' | 'n' | 'content' | 'writerIds'>,
) => ({
  ...{ ...given, _id: newId(), status: 'draft' as const, languages: noneApproved(given.content) },
  ...{ authorId: userId, writerIds: [...new Set([...writerIds, userId])], findings: [], decisions: [] },
});

/** What the scenario itself says about its versions, after one of them has changed. */
export function summaryOf(
  versions: ScenarioDoc['versions'],
  changed: Pick<VersionDoc, 'n' | 'status' | 'content' | 'changedAt'>,
  title: ScenarioDoc['title'],
) {
  const { n, status, content, changedAt } = changed;
  const all = [...versions.filter((one) => one.n !== n), { n, status, updated: changedAt }].sort((a, b) => a.n - b.n);
  if (all.at(-1)?.n !== n) return { versions: all };
  return {
    ...{ versions: all, status, title: titleOf(content, title), safetyCritical: content.meta.safetyCritical },
    criterionIds: content.criteria.map(({ id }) => id),
  };
}

export function createVersions({ client, db, check, endPreviews }: StudioParts) {
  const scopes = createScopes(db);
  const [scenarios, versions] = [scoped(db, 'scenarios'), scoped(db, 'scenarioVersions')];
  const [memberships, centres] = [scoped(db, 'memberships'), scoped(db, 'centres')];
  const [assignments, goals, frameworks] = [scoped(db, 'assignments'), scoped(db, 'goals'), scoped(db, 'frameworks')];
  const views = createViews(db);

  async function find(caller: Session, scenarioId: string, n: number, session?: ClientSession): Promise<Found> {
    const [scope, options] = [scopes.centre(caller), session ? { session } : {}];
    const scenario = await scenarios.get(scope, scenarioId, options);
    const version = await versions.find(scope, { scenarioId, n }, options);
    if (!version) throw new ApiError('NOT_FOUND');
    return { scenario, version };
  }

  /** Refuses whatever the table of SDD 5.1 does not have. */
  async function mustBeAllowed(caller: Session, act: Act, { scenario, version }: Found, session?: ClientSession) {
    // The prepared demo is read-only for a guest (SDD 17.1).
    if (scenario.guestVisit !== caller.guestVisit) throw new ApiError('FORBIDDEN');
    const { status, authorId, writerIds } = version;
    // The draft of somebody who has left would otherwise stay for ever, and block every new one. Nothing else of theirs
    // needs anybody: a reviewer or a manager can pause it, and a manager can retire it.
    const works = { userId: authorId, status: 'active', roles: 'trainer' } as const;
    const isLeft = async () =>
      status === 'draft' &&
      !(await memberships.find(scopes.centre(caller), works, session ? { session } : {})) &&
      !caller.guestVisit;
    const isAuthor = authorId === caller.userId || (await isLeft());
    // One guest plays every role in turn. Only there may they judge their own (SDD 17.1).
    const hasWritten = caller.guestVisit === undefined && writerIds.includes(caller.userId);
    const why = whyNot(act, status, { roles: caller.roles, isAuthor, hasWritten });
    if (why) throw new ApiError(why, why === 'INVALID_STATE' ? { details: { status } } : {});
  }

  /** The version and what the scenario says about it, always together. */
  async function change(
    caller: Session,
    { scenario, version }: Found,
    changes: Changes,
    session: ClientSession,
    rev = version.rev,
  ): Promise<VersionDoc> {
    const scope = scopes.centre(caller);
    const saved = await versions.edit(scope, version._id, rev, changes, { session });
    const { versions: all, title, _id } = scenario;
    await scenarios.note(scope, _id, summaryOf(all, saved, title), { session });
    return saved;
  }

  /** One step of the table that needs no check, with its line in the log. */
  async function step(
    caller: Session,
    [scenarioId, n]: readonly [string, number],
    act: Exclude<Act, 'save' | 'discard'>,
    audit: AuditOfCall,
    more: (found: Found, session: ClientSession) => Changes | Promise<Changes> = () => ({}),
    log: Readonly<Record<string, string | readonly string[] | boolean>> = {},
  ): Promise<Version> {
    const saved = await together(client, async (session) => {
      const found = await find(caller, scenarioId, n, session);
      await mustBeAllowed(caller, act, found, session);
      const changes = { status: LIFE[act].to as VersionDoc['status'], ...(await more(found, session)) };
      const doc = await change(caller, found, changes, session);
      const before = { status: found.version.status };
      // Managers read the log, and no hidden facts. The reason itself is saved with the version.
      const { reason, ...others } = log;
      const isSecret = typeof reason === 'string' && givesAway(found.version.content, reason);
      const why = reason === undefined ? {} : isSecret ? { reasonHidden: true } : { reason };
      const after = { version: n, status: doc.status, ...others, ...why };
      await audit.record({ target: { kind: 'scenario', id: scenarioId }, before, after }, { session });
      return doc;
    });
    return views.version(caller, saved);
  }

  /**
   * A step that depends on what is in the version. The check takes long, so it runs before the step, and again if
   * somebody saved in between: what was checked is what goes on (SDD 8).
   */
  async function checked<T>(
    caller: Session,
    [scenarioId, n]: readonly [string, number],
    act: Act,
    look: (found: Found) => Promise<T>,
    then: (looked: T, stillSo: (found: Found) => void) => Promise<Version>,
  ): Promise<Version> {
    const again = new Error('Somebody saved in between');
    for (let tries = 0; tries < MOST_TRIES; tries++) {
      const found = await find(caller, scenarioId, n);
      await mustBeAllowed(caller, act, found);
      const looked = await look(found);
      try {
        return await then(looked, ({ version }) => {
          if (version.rev !== found.version.rev) throw again;
        });
      } catch (error) {
        if (error !== again) throw error;
      }
    }
    throw new Error('A version was saved again and again while it was checked');
  }

  function mustBeSound({ ok, findings }: CheckReport): void {
    if (!ok)
      throw new ApiError('CHECKER_FAILED', {
        details: { findings: findings.map(({ path, ...one }) => ({ ...one, ...(path ? { path } : {}) })) },
      });
  }

  /** A goal of another centre is as unknown as one that does not exist (INV-09). */
  async function mustKnowCriteria(caller: Session, { criteria }: ScenarioContent, session: ClientSession) {
    const idsOf = (kind: 'official' | 'centre') => criteria.filter((one) => one.kind === kind).map(({ id }) => id);
    const [official, own] = [idsOf('official'), idsOf('centre')];
    const courses =
      official.length === 0
        ? []
        : await frameworks.list(scopes.platform(caller), { 'units.criteria.id': { $in: official } }, { session });
    const found = own.length === 0 ? [] : await goals.list(scopes.centre(caller), { _id: { $in: own } }, { session });
    const known = new Set([
      ...courses.flatMap(({ units }) => units.flatMap((unit) => unit.criteria.map(({ id }) => `official ${id}`))),
      ...found.map(({ _id }) => `centre ${_id}`),
    ]);
    const lost = criteria.findIndex(({ id, kind }) => !known.has(`${kind} ${id}`));
    if (lost !== -1) throw wrongField(`content.criteria.${lost}.id`, 'unknown');
  }

  /** As the newer version words them. A published one keeps the words it was published with (API 4.3). */
  async function wordingOfGoals(caller: Session, both: readonly VersionDoc[]): Promise<Map<string, string>> {
    const ids = both.flatMap(({ content }) => content.criteria.map(({ id }) => id));
    const own = await goals.list(scopes.centre(caller), { _id: { $in: ids } });
    const courses = await frameworks.list(scopes.platform(caller), { 'units.criteria.id': { $in: ids } });
    const official = courses.flatMap(({ units }) => units.flatMap(({ criteria }) => criteria));
    return new Map([
      ...official.map(({ id, text }) => [id, text] as const),
      ...own.map(({ _id, text }) => [_id, text.en] as const),
      ...both.flatMap(({ goalWording = {} }) =>
        Object.entries(goalWording).map(([id, text]) => [id, text.en] as const),
      ),
    ]);
  }

  return {
    get: async (caller: Session, id: string, n: number): Promise<Version> =>
      views.version(caller, (await find(caller, id, n)).version),

    /** In plain sentences, in the language of the reader. A manager reads nothing about hidden facts here either. */
    async compare(caller: Session, id: string, n: number, since: number, reader: Language) {
      const [older, newer] = [(await find(caller, id, since)).version, (await find(caller, id, n)).version];
      const [before, after] = seesHiddenFacts(caller)
        ? [older.content, newer.content]
        : contentsWithoutHiddenFacts([older.content, newer.content]);
      if (!before || !after) throw new ApiError('NOT_FOUND');
      return { items: changesBetween(before, after, await wordingOfGoals(caller, [older, newer]), reader) };
    },

    /** Those that are open to trainees now, and name one of these goals. */
    async published(caller: Session, criterionIds: readonly string[]): Promise<VersionDoc[]> {
      const scope = scopes.centre(caller);
      const ask = { status: 'published' as const, 'content.criteria.id': { $in: [...criterionIds] } };
      const found = await versions.list(scope, ask);
      const about = await scenarios.list(scope, { _id: { $in: found.map(({ scenarioId }) => scenarioId) } });
      const live = new Map(about.map(({ _id, versions: all }) => [_id, liveOf(all)]));
      return found.filter(({ scenarioId, n }) => live.get(scenarioId) === n);
    },

    /** A new draft with the contents of an older version. Those who wrote that one stay among its writers. */
    create: async (caller: Session, id: string, from: number, audit: AuditOfCall): Promise<Version> => {
      const made = await together(client, async (session) => {
        const { scenario, version } = await find(caller, id, from, session);
        if (scenario.guestVisit !== caller.guestVisit) throw new ApiError('FORBIDDEN');
        const open = scenario.versions.find(({ status }) => UNFINISHED.includes(status));
        if (open) throw new ApiError('INVALID_STATE', { details: { status: open.status, version: open.n } });
        const scope = scopes.centre(caller);
        const n = scenario.lastNumber + 1;
        const { content, writerIds } = version;
        const { doc } = await versions.create(
          scope,
          newVersion(caller, { scenarioId: id, n, content, writerIds }),
          {},
          { session },
        );
        const summary = summaryOf(scenario.versions, doc, scenario.title);
        await scenarios.note(scope, id, { ...summary, lastNumber: n }, { session });
        const after = { version: n, status: 'draft', from };
        await audit.record({ target: { kind: 'scenario', id }, after }, { session });
        return doc;
      });
      return views.version(caller, made);
    },

    async save(caller: Session, id: string, n: number, { rev, content }: z.infer<typeof SaveVersion>) {
      const saved = await together(client, async (session) => {
        const found = await find(caller, id, n, session);
        await mustBeAllowed(caller, 'save', found, session);
        const { writerIds, _id } = found.version;
        const changes = {
          ...{
            content,
            languages: noneApproved(content),
            findings: quickFindings(content),
            findingsAre: 'quick' as const,
          },
          writerIds: [...new Set([...writerIds, caller.userId])],
        };
        // First, so that an old page hears "someone else saved first" and nothing else.
        const doc = await change(caller, found, changes, session, rev);
        await mustKnowCriteria(caller, content, session);
        await endPreviews(caller, _id, session); // The rules underneath have changed (SDD 5.3).
        return doc;
      });
      return views.version(caller, saved);
    },

    /** The whole walk, in the languages that are switched on. Nothing is saved. */
    async check(caller: Session, id: string, n: number): Promise<CheckReport> {
      const { content, languages } = (await find(caller, id, n)).version;
      return check(
        content,
        languages.flatMap(({ language, approved }) => (approved ? [language] : [])),
      );
    },

    /** To a reviewer. Or past one, if the centre allows it and the scenario is an ordinary one (SDD 5.1). */
    submit: (caller: Session, id: string, n: number, note: string | undefined, audit: AuditOfCall) =>
      checked(
        caller,
        [id, n],
        'submit',
        async ({ scenario, version: { content } }) => {
          mustBeComplete(content);
          const report = await check(content, []);
          mustBeSound(report);
          const scope = scopes.centre(caller);
          const { trainersPublishDirectly } = await centres.get(scope, scope.centreId ?? '');
          // Taking the mark off must not take the reviewer away from a scenario that was about safety before.
          const isDirect = trainersPublishDirectly && !content.meta.safetyCritical && !scenario.wasCritical;
          return { findings: report.findings, ready: isDirect ? await readyLanguages(content, check) : undefined };
        },
        ({ findings, ready }, stillSo) =>
          step(
            caller,
            [id, n],
            'submit',
            audit,
            async (found, session) => {
              stillSo(found);
              if (found.version.content.meta.safetyCritical)
                await scenarios.note(scopes.centre(caller), id, { wasCritical: true }, { session });
              // An empty one takes the place of what was said the last time.
              if (!ready) return { findings, findingsAre: 'full', note: note ?? '' };
              const languages = found.version.languages.map(({ language }) => ({
                ...{ language, approved: ready.includes(language) },
              }));
              return { status: 'approved', findings, findingsAre: 'full', languages, note: note ?? '' };
            },
            ready ? { withoutReviewer: true, languages: ready } : {},
          ),
      ),

    /** Only a language that they have read is switched on, and only if nothing in it is missing. */
    decide: (caller: Session, id: string, n: number, given: z.infer<typeof DecideVersion>, audit: AuditOfCall) => {
      const { decision, reason } = given;
      const act = decision === 'approve' ? 'approve' : 'return';
      const read = act === 'approve' ? [...new Set(given.languages)] : [];
      return checked(
        caller,
        [id, n],
        act,
        async ({ version: { content } }) => {
          if (act === 'return') return;
          if (read.length === 0) throw wrongField('languages', 'needed');
          const ready = await readyLanguages(content, check);
          const not = read.findIndex((language) => !ready.includes(language));
          if (not !== -1) throw wrongField(`languages.${not}`, 'not_ready');
        },
        (_, stillSo) =>
          step(
            caller,
            [id, n],
            act,
            audit,
            (found) => {
              stillSo(found);
              const { decisions, languages } = found.version;
              return {
                decisions: [...decisions, { by: caller.userId, at: now(), decision, reason, languages: read }],
                languages: languages.map(({ language }) => ({ language, approved: read.includes(language) })),
              };
            },
            { reason, ...(act === 'approve' ? { languages: read } : {}) },
          ),
      );
    },

    /** From here on nothing in it changes, and its fingerprint shows that (INV-04). */
    publish: (caller: Session, id: string, n: number, audit: AuditOfCall) =>
      checked(
        caller,
        [id, n],
        'publish',
        async ({ version: { content, languages } }) => {
          const on = languages.flatMap(({ language, approved }) => (approved ? [language] : []));
          const report = await check(content, on);
          mustBeSound(report);
          return report.findings;
        },
        (findings, stillSo) =>
          step(caller, [id, n], 'publish', audit, async (found, session) => {
            stillSo(found);
            const { content } = found.version;
            const ids = content.criteria.map(({ id }) => id);
            const own = await goals.list(scopes.centre(caller), { _id: { $in: ids } }, { session });
            const goalWording = Object.fromEntries(own.map(({ _id, text }) => [_id, text]));
            return { findings, findingsAre: 'full', fingerprint: fingerprint(content), goalWording };
          }),
      ),

    suspend: (caller: Session, id: string, n: number, reason: string, audit: AuditOfCall) =>
      step(caller, [id, n], 'suspend', audit, () => ({ pausedBecause: reason }), { reason }),

    restore: (caller: Session, id: string, n: number, reason: string, audit: AuditOfCall) =>
      step(caller, [id, n], 'restore', audit, () => ({ restoredBecause: reason }), { reason }),

    retire: (caller: Session, id: string, n: number, audit: AuditOfCall) =>
      step(caller, [id, n], 'retire', audit, async ({ scenario }, session) => {
        const ask = { scenarioId: scenario._id, version: n, status: 'open' as const };
        const open = await assignments.list(scopes.centre(caller), ask, { session });
        if (open.length === 0) return {};
        // A trainer hears which of their own are open, and of the others only how many (API 2.5).
        const reached = await assignments.list(await scopes.batch(caller), ask, { session });
        const others = open.length - reached.length;
        const details = {
          assignments: reached.map(({ _id, batchId }) => ({ id: _id, batchId })),
          ...(others > 0 ? { others } : {}),
        };
        throw new ApiError('HAS_OPEN_WORK', { details });
      }),

    /** It is really gone, and so is a scenario that had nothing else. The log keeps that it was there. */
    discard: (caller: Session, id: string, n: number, audit: AuditOfCall): Promise<undefined> =>
      together(client, async (session) => {
        const found = await find(caller, id, n, session);
        await mustBeAllowed(caller, 'discard', found, session);
        const { scenario, version } = found;
        if (version.decisions.some(({ decision }) => decision === 'approve'))
          throw new ApiError('INVALID_STATE', { details: { status: version.status } });
        const scope = scopes.centre(caller);
        await endPreviews(caller, version._id, session);
        await versions.replaced(scope, version._id, { session });
        const left = scenario.versions.filter((one) => one.n !== n);
        const newest = left.at(-1);
        if (!newest) await scenarios.replaced(scope, id, { session });
        else {
          const { version: last } = await find(caller, id, newest.n, session);
          await scenarios.note(scope, id, summaryOf(left, { ...last, changedAt: newest.updated }, scenario.title), {
            session,
          });
        }
        const after = { version: n, status: 'removed' };
        await audit.record(
          { target: { kind: 'scenario', id }, before: { status: version.status }, after },
          { session },
        );
        return undefined;
      }),
  };
}
