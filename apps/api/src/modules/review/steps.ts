import type { AttemptDoc, DebriefDoc, ReviewDoc, ReviewStep } from '../../data/collections.ts';

// What the steps of a review say when they are read together. The steps themselves never change (INV-12), so all of this
// is worked out anew each time.

type Kind = ReviewStep['kind'];
export type Step<K extends Kind> = Omit<ReviewDoc, 'did'> & { readonly did: Extract<ReviewStep, { kind: K }> };
export type Result = Step<'override'>['did']['result'];

const isKind =
  <K extends Kind>(kind: K) =>
  (doc: ReviewDoc): doc is ReviewDoc & Step<K> =>
    doc.did.kind === kind;

/** The steps of one visit, each kind on its own and in its order. */
export function stepsOf(docs: readonly ReviewDoc[]) {
  const inOrder = docs.toSorted((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a._id < b._id ? -1 : 1));
  return {
    opened: inOrder.filter(isKind('opened')),
    scores: inOrder.find(isKind('scores')),
    overrides: inOrder.filter(isKind('override')).toSorted((a, b) => a.did.no - b.did.no),
    comments: inOrder.filter(isKind('comment')),
    complete: inOrder.find(isKind('complete')),
  };
}
export type Steps = ReturnType<typeof stepsOf>;

/** What others see of it. */
export type Reviewed = {
  /** The last changed result of each goal. */
  readonly changed: ReadonlyMap<string, { result: Result; reason: string; evidence: readonly number[] }>;
  readonly notes: readonly { id: string; text: string; turn?: number }[];
  readonly reviewed?: { by: { id: string; name: string }; at: string };
};

export const lastChanges = ({ overrides }: Steps): Reviewed['changed'] =>
  // In their order, so the last one stays.
  new Map(overrides.map(({ did }) => [did.criterionId, did]));

export const notesOf = ({ comments }: Steps): Reviewed['notes'] =>
  comments.map(({ _id, did: { text, turn } }) => ({ id: _id, text, ...(turn === undefined ? {} : { turn }) }));

type Feedback = Pick<DebriefDoc, 'byRules' | 'byAi' | 'disagreements'>;
type Visit = Pick<AttemptDoc, 'scoresFirst'>;
export const isWaitingForScores = ({ scoresFirst }: Visit): boolean => scoresFirst === 'waiting';

/** The true first result of each goal, of the rules or an AI. */
export const firstResults = (doc: Feedback | undefined): ReadonlyMap<string, Result> =>
  new Map([...(doc?.byRules?.goals ?? []), ...(doc?.byAi?.goals ?? [])].map((one) => [one.criterionId, one.result]));

/**
 * How much of the results there is. Every part is only ever added, so this only goes up, and whoever read a smaller one
 * has not seen everything. Until the scores are in, it does not tell that the AI has answered.
 */
export function revOf(visit: Visit, doc: Feedback | undefined, { scores, overrides }: Steps): number {
  const rules = doc?.byRules ? 1 : 0;
  if (isWaitingForScores(visit)) return rules;
  return rules + (doc?.byAi ? 1 : 0) + (doc?.disagreements.length ?? 0) + (scores ? 1 : 0) + overrides.length;
}

export type Flag = 'safety' | 'disagreement' | 'uncertain';

/**
 * Why a trainer should look at a visit (SDD 11.4). No later result takes one away (INV-13). A goal that nobody has judged
 * makes it uncertain, be it that no AI came or that this goal could not be asked. Until the scores are in, only what is
 * unsafe is told, because anything else would say what the AI thinks. `goals`: all that should have a result.
 */
export function flagsOf(visit: Visit, doc: Feedback | undefined, goals: readonly string[]): Flag[] {
  const { byRules, byAi, disagreements = [] } = doc ?? {};
  const isUnsafe = (byRules?.safety.length ?? 0) > 0;
  // Feedback from before this was kept does not say, and that is no all-clear.
  const mayBeUnsafe = byRules !== undefined && byRules.perhapsUnsafe?.length !== 0;
  const results = firstResults(doc);
  const isUnjudged = !byRules || !byAi || goals.some((goal) => !results.has(goal));
  const isUnsure = [...(byRules?.goals ?? []), ...(byAi?.goals ?? [])].some(
    ({ certainty, result }) => certainty === 'uncertain' || result === 'not_enough_evidence',
  );
  const isOpen = !isWaitingForScores(visit);
  return [
    ...(isUnsafe ? ['safety' as const] : []),
    ...(isOpen && disagreements.length > 0 ? ['disagreement' as const] : []),
    ...(mayBeUnsafe || (isOpen && (isUnsure || isUnjudged)) ? ['uncertain' as const] : []),
  ];
}

/** The results as they are now: the last changed one of each goal, or else the first. */
export const resultsNow = (doc: Feedback | undefined, steps: Steps): ReadonlyMap<string, string> =>
  new Map([...firstResults(doc), ...[...lastChanges(steps)].map(([goal, { result }]) => [goal, result] as const)]);

/** What was scored before anybody saw the results is not what they say now. */
export function scoresDiffer(doc: Feedback | undefined, steps: Steps): boolean {
  const results = resultsNow(doc, steps);
  return steps.scores?.did.results.some(({ criterionId, result }) => results.get(criterionId) !== result) ?? false;
}

/** When this trainer opened it. Undefined also when something was added since: they have not seen that (INV-13). */
export const openedBy = (userId: string, { opened }: Steps, rev: number): Date | undefined =>
  opened.find(({ by, did }) => by === userId && did.read === rev)?.createdAt;
