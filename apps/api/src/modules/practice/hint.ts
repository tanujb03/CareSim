import type { ScenarioContent } from '@caresim/contracts';
import { startState } from '@caresim/engine';
import type { Db } from 'mongodb';
import type { AttemptDoc, TurnDoc } from '../../data/collections.ts';
import { scoped } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import type { Session } from '../../http/session.ts';
import { isOpen } from './attempts.ts';
import { lineIn } from './view.ts';

type Played = Pick<TurnDoc, 'n' | 'state'>;

/**
 * The hint of this moment. One at a time: those of the present stage in the author's order, a next one each turn, then
 * those without a stage, then none. None comes twice, and a stage that comes back goes on where it stopped. It follows
 * from the scenario and the saved turns, so nothing of it is saved.
 */
export function hintAt(content: ScenarioContent, turns: readonly Played[]): string | undefined {
  const given = new Set<string>();
  let now: string | undefined;
  const states = [startState(content), ...turns.toSorted((a, b) => a.n - b.n).map(({ state }) => state)];
  for (const { stage } of states) {
    const left = content.hints.filter(({ id }) => !given.has(id));
    now = (left.find((one) => one.stage === stage) ?? left.find((one) => one.stage === undefined))?.id;
    if (now !== undefined) given.add(now);
  }
  return now;
}

/** Whether this visit has hints, and which one is next (SDD 5.4). */
export function createHints(db: Db) {
  const scopes = createScopes(db);
  const assignments = scoped(db, 'assignments');

  async function hasHints(caller: Session, { mode, assignmentId }: AttemptDoc): Promise<boolean> {
    if (mode !== 'guided') return mode === 'free';
    return (await assignments.find(scopes.centre(caller), { _id: assignmentId ?? '' }))?.hints === true;
  }

  /** For the trainee alone, and only while the visit goes on. */
  return async function hintFor(
    caller: Session,
    doc: AttemptDoc,
    content: ScenarioContent,
    turns: readonly Played[],
  ): Promise<string | undefined> {
    if (doc.traineeId !== caller.userId || !isOpen(doc) || !(await hasHints(caller, doc))) return undefined;
    const id = hintAt(content, turns);
    return (id && lineIn(content, doc.language, (words) => words.hints?.[id])) || undefined;
  };
}
