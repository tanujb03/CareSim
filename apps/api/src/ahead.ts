import type { Ahead } from '@caresim/contracts';
import { findWords, wordsOf } from '@caresim/engine';
import type { Db } from 'mongodb';
import type { BatchDoc, VersionDoc } from './data/collections.ts';
import { scoped } from './data/repository.ts';
import { createScopes } from './data/scope.ts';
import type { Session } from './http/session.ts';

type Fact = VersionDoc['content']['facts'][number];
/** The words that give a fact away. A goal may be shown in English where it has no other language. */
const guardsOf = ({ guardTerms }: Fact, language: string) =>
  [...(guardTerms[language] ?? []), ...(guardTerms.en ?? [])].map(wordsOf);

/**
 * What a trainee knows of a visit before it starts, beside its title: whom they will meet, and what there is to practise,
 * in the words of the centre's own goals as they stood when the version was published. Nothing hidden is in it (INV-01):
 * a goal is written for every scenario, so one that happens to name what this patient hides is left out.
 */
export function aheadOf({ content, goalWording = {} }: VersionDoc, language: string): Ahead {
  const { characters, criteria, facts, text } = content;
  const hidden = facts.filter(({ visibility }) => visibility === 'hidden').flatMap((fact) => guardsOf(fact, language));
  const tells = (line: string) => hidden.some((term) => findWords(wordsOf(line), term) !== undefined);
  return {
    people: characters.flatMap(({ id, age }) => {
      const name = text[language]?.characters?.[id]?.name ?? text.en?.characters?.[id]?.name;
      return name === undefined ? [] : [{ name, age }];
    }),
    practise: criteria.flatMap(({ id, kind }) => {
      const words = goalWording[id];
      const line = words?.[language as keyof typeof words] ?? words?.en;
      return kind === 'centre' && line !== undefined && !tells(line) ? [line] : [];
    }),
  };
}

/** Who trains these batches now, by name: they can read what is said on a visit that was set for one (API 6). */
export function createTrainersOf(db: Db) {
  const scopes = createScopes(db);
  const [batches, memberships] = [scoped(db, 'batches'), scoped(db, 'memberships')];
  return async (caller: Session, batchIds: readonly string[]): Promise<ReadonlyMap<string, string[]>> => {
    if (batchIds.length === 0) return new Map();
    const scope = scopes.centre(caller);
    const found: BatchDoc[] = await batches.list(scope, { _id: { $in: [...new Set(batchIds)] } });
    const ask = {
      userId: { $in: [...new Set(found.flatMap(({ trainerIds }) => trainerIds))] },
      ...{ roles: 'trainer' as const, status: 'active' as const },
    };
    const names = new Map((await memberships.list(scope, ask)).map(({ userId, name }) => [userId, name]));
    return new Map(found.map(({ _id, trainerIds }) => [_id, trainerIds.flatMap((id) => names.get(id) ?? [])]));
  };
}
