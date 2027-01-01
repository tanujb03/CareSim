import type { Scenario, ScenarioContent, Version } from '@caresim/contracts';
import type { Db } from 'mongodb';
import type { ScopedDocs, VersionDoc } from '../../data/collections.ts';
import { scoped } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import type { Session } from '../../http/session.ts';
import { createAuthors, hasWritten } from './authors.ts';
import { withoutHiddenFacts } from './hide.ts';

type ScenarioDoc = ScopedDocs['scenarios'];

/** Those who write or judge scenarios see hidden facts. A manager who does neither does not (API 4.4). */
export const seesHiddenFacts = ({ roles }: Session): boolean => roles.includes('trainer') || roles.includes('reviewer');

/** The title in every language it has. In a draft the English one may be missing, and then the last one stays. */
export function titleOf({ text }: ScenarioContent, last: ScenarioDoc['title']): ScenarioDoc['title'] {
  const titles = Object.entries(text).flatMap(([language, { title }]) => (title ? [[language, title]] : []));
  return { en: last.en, ...Object.fromEntries(titles) };
}

/** The newest version that was ever open to trainees decides, as it does when they start (B-166). */
export function liveOf(versions: ScenarioDoc['versions']): number | undefined {
  const [newest] = versions
    .filter(({ status }) => status === 'published' || status === 'suspended')
    .sort((a, b) => b.n - a.n);
  return newest?.status === 'published' ? newest.n : undefined;
}

export function createViews(db: Db) {
  const [scopes, memberships, stored] = [createScopes(db), scoped(db, 'memberships'), scoped(db, 'scenarioVersions')];
  const authorOf = createAuthors(db);

  /** People as this centre knows them. Somebody it has no entry for, such as a guest, has no name. */
  async function refs(caller: Session, userIds: readonly string[], instead: string) {
    const found = await memberships.list(scopes.centre(caller), { userId: { $in: [...new Set(userIds)] } });
    const byUser = new Map(found.map(({ _id, userId, name }) => [userId, { id: _id, name }]));
    return (userId: string) => byUser.get(userId) ?? { id: instead, name: '' };
  }

  return {
    async scenarios(caller: Session, docs: readonly ScenarioDoc[]): Promise<Scenario[]> {
      const authors = docs.map(({ authorId }) => authorId);
      const ref = await refs(caller, authors, docs[0]?._id ?? '');
      // The scenario knows the numbers of its versions, but not who made each. Only a trainer can be an author.
      const ask = { scenarioId: { $in: docs.map(({ _id }) => _id) } };
      const written = caller.roles.includes('trainer')
        ? await stored.some(scopes.centre(caller), ask, ['scenarioId', 'n', 'authorId', 'status', 'guestVisit'])
        : [];
      const isMine = await authorOf(caller, written);
      const mine = new Set(written.filter(isMine).map(({ scenarioId, n }) => `${scenarioId} ${n}`));
      return docs.map(({ _id, title, authorId, safetyCritical, versions }) => {
        const live = liveOf(versions);
        return {
          ...{ id: _id, title, author: ref(authorId), safetyCritical },
          versions: versions.map(({ n, status, updated }) => ({
            ...{ n, status, updated: updated.toISOString() },
            mine: mine.has(`${_id} ${n}`),
          })),
          ...(live === undefined ? {} : { live }),
        };
      });
    },

    async version(caller: Session, doc: VersionDoc): Promise<Version> {
      const { _id, scenarioId, n, rev, status, content, fingerprint, findings, decisions, languages } = doc;
      const { findingsAre, note, pausedBecause, authorId } = doc;
      const ref = await refs(caller, [authorId, ...decisions.map(({ by }) => by)], _id);
      const version = {
        ...{ id: _id, scenarioId, n, rev, status, content, findings, languages },
        author: ref(authorId),
        ...(hasWritten(caller, doc) ? { wrote: true as const } : {}),
        ...(fingerprint === undefined ? {} : { fingerprint }),
        ...(findingsAre ? { findingsAre } : {}),
        ...(note ? { note } : {}),
        // Only while it is paused: afterwards it would be read as today's.
        ...(pausedBecause && status === 'suspended' ? { pausedBecause } : {}),
        decisions: decisions.map(({ by, at, ...one }) => ({ ...one, by: ref(by), at: at.toISOString() })),
      };
      return seesHiddenFacts(caller) ? version : withoutHiddenFacts(version);
    },
  };
}
