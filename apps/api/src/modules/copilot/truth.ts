import { copilotText, type Language, loadMessages } from '@caresim/lang';
import type { Db } from 'mongodb';
import type { AuditDoc, CopilotRunDoc } from '../../data/collections.ts';
import { scoped } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import type { Session } from '../../http/session.ts';

// "The result reported is what the server confirmed, not what the model believes" (SDD 14.3). The log of changes knows
// what was really saved, and which of it came from the Copilot. What a step says of itself is only what was seen.

const CANNOT = ['cannot', 'notOnPage', 'onlyYou', 'notUnderstood', 'notInCareSim', 'health'] as const;
/** "replaced": the person has started another run. The others say why it cannot go on. */
export type Ending = 'finished' | 'stopped' | 'replaced' | (typeof CANNOT)[number];
const isCannot = (end: Ending) => CANNOT.some((one) => one === end);
export type StepDone = CopilotRunDoc['steps'][number];

/**
 * Steps that changed something on a page, or may have when the run was stopped in the middle of one, and that no entry of the log
 * stands behind. A save confirms the form before it.
 */
export function onlySeen(steps: readonly StepDone[]): StepDone[] {
  const lastSaved = steps.findLastIndex(({ confirmed }) => confirmed);
  // Typing into a field changes nothing by itself.
  return steps.slice(lastSaved + 1).filter(({ changes, failed }) => changes && !failed);
}

/** Steps that failed and were not made up for. A save after them does not mean that they were in it. */
export function neverWorked(steps: readonly StepDone[]): string[] {
  return steps.flatMap((step, at) =>
    step.failed && !steps.slice(at + 1).some(({ to, worked }) => worked && to === step.to) ? [step.to] : [],
  );
}

export function createTruth(db: Db) {
  const scopes = createScopes(db);
  const [audit, batches, memberships] = [scoped(db, 'audit'), scoped(db, 'batches'), scoped(db, 'memberships')];

  /** What this person's Copilot has saved since the run began. Not what they did by hand meanwhile. */
  async function savedIn(caller: Session, run: Pick<CopilotRunDoc, 'createdAt' | 'begunIn'>): Promise<AuditDoc[]> {
    if (caller.centreId === undefined || caller.centreId !== run.begunIn) return [];
    const ask = { actorId: caller.userId, byCopilot: true, createdAt: { $gte: run.createdAt } };
    return audit.list(scopes.centre(caller), ask);
  }

  /** "Made Dawn", in the words that the page Activity has for it. */
  async function sayEach(caller: Session, entries: readonly AuditDoc[], language: Language): Promise<string[]> {
    if (entries.length === 0) return [];
    const { activity } = await loadMessages(language);
    const scope = scopes.centre(caller);
    const nameOf = async ({ kind, id }: AuditDoc['target']): Promise<string> => {
      if (kind === 'batch') return (await batches.find(scope, { _id: id }))?.name ?? activity.aBatch;
      return (await memberships.find(scope, { userId: id }))?.name ?? activity.aPerson;
    };
    const said = entries.map(async ({ action, target }) => {
      const words: unknown = action
        .split('.')
        .reduce<unknown>((at, name) => Reflect.get(Object(at), name), activity.did);
      const sentence = typeof words === 'string' ? words : activity.did.other;
      return sentence.includes('{target}') ? sentence.replace('{target}', await nameOf(target)) : sentence;
    });
    // The same twice, such as two saves of one batch, is said once.
    return [...new Set(await Promise.all(said))];
  }

  /**
   * The last sentence. First how it ended, then what was saved, then what was only seen on the page, and if it was not
   * finished, what is missing.
   */
  async function summary(
    caller: Session,
    run: Pick<CopilotRunDoc, 'createdAt' | 'begunIn' | 'steps' | 'left'>,
    end: Ending,
    language: Language,
  ): Promise<string> {
    const done = await sayEach(caller, await savedIn(caller, run), language);
    // Ended from another centre, the log cannot be asked, so nothing counts as confirmed.
    const isHere = caller.centreId === run.begunIn;
    const seen = onlySeen(isHere ? run.steps : run.steps.map((one) => ({ ...one, confirmed: false }))).map(
      ({ did }) => did,
    );
    const say = (word: 'saved' | 'seen' | 'left', all: readonly string[]) =>
      all.length > 0 ? [copilotText(word, language, { list: all.join('; ') })] : [];
    const left = [
      ...new Set([...neverWorked(run.steps), ...(end === 'stopped' || end === 'replaced' ? run.left : [])]),
    ];
    const parts = [
      ...(end === 'finished' ? [] : [copilotText(end, language)]),
      ...say('saved', done),
      ...say('seen', seen),
      ...(!isCannot(end) && done.length + seen.length === 0 ? [copilotText('nothing', language)] : []),
      ...say('left', left),
    ];
    return parts.join(' ');
  }
  return { savedIn, summary };
}
