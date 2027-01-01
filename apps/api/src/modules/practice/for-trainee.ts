import type { ScenarioContent } from '@caresim/contracts';
import type { Db } from 'mongodb';
import { createTrainersOf } from '../../ahead.ts';
import type { AttemptDoc, TurnDoc } from '../../data/collections.ts';
import type { Session } from '../../http/session.ts';
import { createHints } from './hint.ts';
import type { ForTrainee } from './view.ts';

/** What the page of a visit tells the person whose visit it is, beside what happens in it. */
export function createForTrainee(db: Db) {
  const [hintFor, trainersOf] = [createHints(db), createTrainersOf(db)];
  return async (
    caller: Session,
    doc: AttemptDoc,
    content: ScenarioContent,
    turns: readonly TurnDoc[],
  ): Promise<ForTrainee> => {
    const { kind, batchId, traineeId } = doc;
    const isSet = kind === 'assigned' && batchId !== undefined && traineeId === caller.userId;
    const [hint, trainers] = await Promise.all([
      hintFor(caller, doc, content, turns),
      isSet ? trainersOf(caller, [batchId]) : undefined,
    ]);
    return { hint, ...(trainers ? { trainers: trainers.get(batchId ?? '') ?? [] } : {}) };
  };
}
