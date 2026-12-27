import type { Coverage, CreateGoal, Framework, Goal, UpdateGoal } from '@caresim/contracts';
import { type ClientSession, type Db, type MongoClient, MongoServerError } from 'mongodb';
import type { z } from 'zod';
import type { ScopedDocs } from '../../data/collections.ts';
import { scoped, together } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import { ApiError, wrongField } from '../../http/errors.ts';
import type { AuditOfCall } from '../../http/router.ts';
import type { Session } from '../../http/session.ts';
import type { Studio } from '../studio/service.ts';

type Parts = {
  readonly client: MongoClient;
  readonly db: Db;
  /** The scenarios open to trainees that name one of these criteria. `studio` owns them. */
  readonly published: Studio['versions']['published'];
};
export type CourseFramework = ReturnType<typeof createFramework>;

const shownCourse = ({ _id, code, version, sourceUrl, checkedOn, units }: ScopedDocs['frameworks']): Framework => ({
  ...{ id: _id, code, version, sourceUrl, checkedOn, units },
});
/** A goal is never official, whatever it is linked to. */
const shownGoal = ({ _id, rev, text, criterionIds, active }: ScopedDocs['goals']): Goal => ({
  ...{ id: _id, rev, text, criterionIds, active, addedByCentre: true },
});

function twice(ids: readonly string[]): string | undefined {
  const seen = new Set<string>();
  return ids.find((id) => seen.size === seen.add(id).size);
}

/** The official course, which nobody edits, and beside it the goals that each centre writes (SDD 4.2). */
export function createFramework({ client, db, published }: Parts) {
  const scopes = createScopes(db);
  const frameworks = scoped(db, 'frameworks');
  const goals = scoped(db, 'goals');

  async function mustBeCriteria(caller: Session, ids: readonly string[], session: ClientSession): Promise<void> {
    if (ids.length === 0) return;
    const found = await frameworks.list(
      scopes.platform(caller),
      { 'units.criteria.id': { $in: [...ids] } },
      { session },
    );
    const known = new Set(found.flatMap(({ units }) => units.flatMap(({ criteria }) => criteria.map(({ id }) => id))));
    if (ids.some((id) => !known.has(id))) throw new ApiError('NOT_FOUND');
  }

  return {
    courses: {
      async list(caller: Session) {
        const found = await frameworks.list(scopes.platform(caller), {});
        return { items: found.reverse().map((doc) => (({ units: _, ...course }) => course)(shownCourse(doc))) };
      },

      get: async (caller: Session, id: string): Promise<Framework> =>
        shownCourse(await frameworks.get(scopes.platform(caller), id)),

      /** A version stands beside the older ones, and none is ever changed (problem map B11). */
      create: (caller: Session, { id, ...course }: Framework, audit: AuditOfCall): Promise<Framework> =>
        together(client, async (session) => {
          const scope = scopes.platform(caller);
          const { doc, isNew } = await frameworks.create(scope, { _id: id, ...course }, {}, { session });
          if (!isNew) {
            audit.nothingChanged();
            return shownCourse(doc);
          }
          // A scenario names a criterion by its ID alone, which must lead to one version (spec 4B).
          const ids = course.units.flatMap((unit) => [unit.id, ...unit.criteria.map((one) => one.id)]);
          const taken = { $or: [{ 'units.id': { $in: ids } }, { 'units.criteria.id': { $in: ids } }] };
          const others = await frameworks.list(scope, { $and: [{ _id: { $ne: id } }, taken] }, { session });
          if (twice(ids) !== undefined || others.length > 0) throw wrongField('units', 'id_in_use');
          const { code, version } = course;
          await audit.record({ target: { kind: 'course', id }, after: { course: code, version } }, { session });
          return shownCourse(doc);
        }).catch((error: unknown) => {
          // The index on code and version: the same version under another ID.
          if (error instanceof MongoServerError && error.code === 11000 && error.keyPattern?.version)
            throw wrongField('version', 'in_use');
          throw error;
        }),
    },

    /** Every criterion of a course, in its own words, with the scenarios that can show it (design 4.2). */
    async coverage(caller: Session, frameworkId: string, reader: string): Promise<z.infer<typeof Coverage>> {
      const { units } = await frameworks.get(scopes.platform(caller), frameworkId);
      const criteria = units.flatMap((unit) => unit.criteria);
      const open = await published(
        caller,
        criteria.map(({ id }) => id),
      );
      const canShow = (id: string) =>
        open.filter(({ content }) => content.rubric.some((row) => row.criterionId === id && row.shownBy.length > 0));
      const items = criteria.map(({ id, text }) => ({
        ...{ criterionId: id, text },
        scenarios: canShow(id).map(({ scenarioId, content: { text: words } }) => ({
          ...{ id: scenarioId, name: words[reader]?.title ?? words.en?.title ?? '' },
        })),
      }));
      return { items };
    },

    goals: {
      /** Those that are not active too: published scenarios may still name them. */
      async list(caller: Session) {
        return { items: (await goals.list(scopes.centre(caller), {})).reverse().map(shownGoal) };
      },

      create: (caller: Session, { id, text, criterionIds }: z.infer<typeof CreateGoal>, audit: AuditOfCall) =>
        together(client, async (session): Promise<Goal> => {
          const given = { _id: id, text, criterionIds: [...new Set(criterionIds)] };
          await mustBeCriteria(caller, given.criterionIds, session);
          const { doc, isNew } = await goals.create(scopes.centre(caller), given, { active: true }, { session });
          if (isNew) {
            const after = { wording: text, criterionIds: given.criterionIds, active: true };
            await audit.record({ target: { kind: 'goal', id }, after }, { session });
          } else audit.nothingChanged();
          return shownGoal(doc);
        }),

      update: (caller: Session, id: string, { rev, ...given }: z.infer<typeof UpdateGoal>, audit: AuditOfCall) =>
        together(client, async (session): Promise<Goal> => {
          const scope = scopes.centre(caller);
          const before = await goals.get(scope, id, { session });
          const { text, active } = given;
          const criterionIds = given.criterionIds && [...new Set(given.criterionIds)];
          const changes = {
            ...(text === undefined ? {} : { text }),
            ...(criterionIds === undefined ? {} : { criterionIds }),
            ...(active === undefined ? {} : { active }),
          };
          // First, so that an old page hears "someone else saved first" and nothing else.
          const saved = await goals.edit(scope, id, rev, changes, { session });
          await mustBeCriteria(caller, criterionIds ?? [], session);
          const changed = (goal: typeof saved) => ({
            ...(text === undefined ? {} : { wording: goal.text }),
            ...(criterionIds === undefined ? {} : { criterionIds: goal.criterionIds }),
            ...(active === undefined ? {} : { active: goal.active }),
          });
          const entry = { target: { kind: 'goal', id }, before: changed(before), after: changed(saved) };
          await audit.record(entry, { session });
          return shownGoal(saved);
        }),
    },
  };
}
