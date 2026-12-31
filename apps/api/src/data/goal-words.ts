import type { Db } from 'mongodb';
import type { Session } from '../http/session.ts';
import type { VersionDoc } from './collections.ts';
import { scoped } from './repository.ts';
import { createScopes } from './scope.ts';

/**
 * The goals of some versions in words, by their ID. The words of a course are the official ones. A centre's own goal
 * keeps the words that the last of these versions was published with (API 4.3), and before that those of today.
 */
export function createGoalWords(db: Db) {
  const scopes = createScopes(db);
  const goals = scoped(db, 'goals');
  const frameworks = scoped(db, 'frameworks');
  return async function goalWords(
    caller: Session,
    versions: readonly Pick<VersionDoc, 'content' | 'goalWording'>[],
    language = 'en',
  ): Promise<Map<string, string>> {
    const ids = versions.flatMap(({ content }) => content.criteria.map(({ id }) => id));
    const own = await goals.list(scopes.centre(caller), { _id: { $in: ids } });
    const courses = await frameworks.list(scopes.platform(caller), { 'units.criteria.id': { $in: ids } });
    const official = courses.flatMap(({ units }) => units.flatMap(({ criteria }) => criteria));
    const inWords = (text: { en: string } & Record<string, string>) => text[language] ?? text.en;
    return new Map([
      ...official.map(({ id, text }) => [id, text] as const),
      ...own.map(({ _id, text }) => [_id, inWords(text)] as const),
      ...versions.flatMap(({ goalWording = {} }) =>
        Object.entries(goalWording).map(([id, text]) => [id, inWords(text)] as const),
      ),
    ]);
  };
}
