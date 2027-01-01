import type { ScenarioContent } from '@caresim/contracts';
import type { Db } from 'mongodb';
import type { AttemptDoc, TurnDoc } from '../../data/collections.ts';
import { scoped } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import type { Session } from '../../http/session.ts';
import { neutralFor } from './neutral.ts';
import { speakerOf } from './patient.ts';
import { openingOf } from './view.ts';

// What was said on a visit, as an AI may read it.

/** Every line so far, the opening one first. Without `by` it is the trainee's, and `turn` is its number. */
export function linesOf(
  content: ScenarioContent,
  language: string,
  turns: readonly TurnDoc[],
): { by?: string; text: string; turn?: number }[] {
  const first = speakerOf(content, []);
  return [
    { by: first, text: openingOf(content, language) },
    ...turns
      .toSorted((a, b) => a.n - b.n)
      .flatMap(({ n, text, reply }) => [
        ...(text === undefined ? [] : [{ text, turn: n }]),
        ...(reply ? [{ by: reply.by ?? first, text: reply.text }] : []),
      ]),
  ];
}

/** Which names no service may read: the trainee's, those of who teaches there, and the centre's (SDD 18). */
export function createNeutral(db: Db) {
  const scopes = createScopes(db);
  const memberships = scoped(db, 'memberships');
  const centres = scoped(db, 'centres');
  return async (
    caller: Session,
    visit: Pick<AttemptDoc, 'traineeId' | 'centreId' | 'state'>,
    content: ScenarioContent,
  ) => {
    const scope = scopes.centre(caller);
    const [people, centre] = await Promise.all([
      memberships.list(scope, { $or: [{ userId: visit.traineeId }, { roles: { $in: ['trainer', 'manager'] } }] }),
      centres.find(scope, { _id: visit.centreId }),
    ]);
    return neutralFor({
      ...{ names: people.map(({ name }) => name), whole: people.map(({ login }) => login), centre: centre?.name },
      ...{ content, told: visit.state.facts },
    });
  };
}
