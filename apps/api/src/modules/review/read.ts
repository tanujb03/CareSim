import type { Db } from 'mongodb';
import type { AttemptDoc } from '../../data/collections.ts';
import { type InTransaction, scoped } from '../../data/repository.ts';
import { createScopes, type Scope } from '../../data/scope.ts';
import type { Session } from '../../http/session.ts';
import { lastChanges, notesOf, type Reviewed, stepsOf } from './steps.ts';

/** People by the ID and the name that this centre has for them (INV-09), from the IDs of their logins. */
export function createPeople(db: Db) {
  const scopes = createScopes(db);
  const memberships = scoped(db, 'memberships');
  return async function people(caller: Session, userIds: readonly string[]) {
    const found = await memberships.list(scopes.centre(caller), { userId: { $in: [...new Set(userIds)] } });
    const byUser = new Map(found.map(({ _id, userId, name }) => [userId, { id: _id, name }]));
    /** Somebody this centre has no entry for, such as a guest. `instead`: an ID that says nothing about them. */
    return (userId: string, instead: string) => byUser.get(userId) ?? { id: instead, name: '' };
  };
}

/** The goals that somebody should have judged, for each version of a scenario. */
export function createJudgedGoals(db: Db) {
  const scopes = createScopes(db);
  const versions = scoped(db, 'scenarioVersions');
  return async function judgedGoals(caller: Session, visits: readonly Pick<AttemptDoc, 'versionId'>[]) {
    const ids = [...new Set(visits.map(({ versionId }) => versionId))];
    const found = await versions.some(scopes.centre(caller), { _id: { $in: ids } }, ['_id', 'content']);
    const goals = new Map(found.map(({ _id, content }) => [_id, content.rubric.map(({ criterionId }) => criterionId)]));
    return ({ versionId }: Pick<AttemptDoc, 'versionId'>): readonly string[] => goals.get(versionId) ?? [];
  };
}

/** The steps of one review, and what the trainee and others see of them. */
export function createReadReview(db: Db) {
  const reviews = scoped(db, 'reviews');
  const people = createPeople(db);
  return async function read(caller: Session, scope: Scope<'attempt'>, attemptId: string, options: InTransaction = {}) {
    const steps = stepsOf(await reviews.list(scope, { attemptId }, options));
    const { scores, overrides, comments, complete } = steps;
    const by = [...overrides, ...comments, ...(scores ? [scores] : []), ...(complete ? [complete] : [])];
    const refOf = await people(
      caller,
      by.map((one) => one.by),
    );
    const shown: Reviewed = {
      ...{ changed: lastChanges(steps), notes: notesOf(steps) },
      ...(complete ? { reviewed: { by: refOf(complete.by, attemptId), at: complete.createdAt.toISOString() } } : {}),
    };
    return { steps, shown, refOf };
  };
}
