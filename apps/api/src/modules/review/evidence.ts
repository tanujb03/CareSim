import type { Evidence } from '@caresim/contracts';
import { ENGINE_VERSION, startState } from '@caresim/engine';
import type { FeedbackWords } from '@caresim/lang';
import type { AttemptDoc, DebriefDoc, TurnDoc, VersionDoc } from '../../data/collections.ts';
import { debriefOf } from '../debrief/view.ts';
import { createSentences } from '../debrief/words.ts';
import { lineIn, stateSeenBy, titleIn, turnsFor } from '../practice/view.ts';
import { maySee, maySeeLockedFacts, mustScoreFirst, type Viewer } from '../practice/who-sees.ts';
import { firstResults, type Reviewed, revOf, type Steps } from './steps.ts';

type Ref = { id: string; name: string };
type Shown = {
  readonly viewer: Extract<Viewer, 'trainer' | 'assessor'>;
  readonly attempt: AttemptDoc;
  readonly version: VersionDoc;
  readonly turns: readonly TurnDoc[];
  readonly doc: DebriefDoc | undefined;
  readonly steps: Steps;
  readonly review: Reviewed;
  readonly refOf: (userId: string, instead: string) => Ref;
  readonly signalCount: number;
  readonly words: FeedbackWords;
  readonly goalWords: ReadonlyMap<string, string>;
  /** For the trainer. */
  readonly tries: Partial<Pick<Evidence['visit'], 'nth' | 'tries' | 'freeTries'>>;
};

const trustIn = ({ vars }: AttemptDoc['state']): number => vars.trust ?? 0;

/**
 * All that a reviewer reads about one visit (API 6). The trainer gets the true results, and the facts that were never
 * told. An assessor gets what the trainee has read, and only once a trainer has reviewed it.
 */
export function evidenceOf(shown: Shown): Evidence {
  const { viewer, attempt, version, doc, steps, review, refOf, goalWords, words } = shown;
  const { content } = version;
  const { language, status } = attempt;
  const state = stateSeenBy(viewer, attempt, content, shown.turns);
  const isTrainer = viewer === 'trainer';
  const hasStopped = status === 'stopped' || status === 'abandoned';
  const scoresNeeded = mustScoreFirst(viewer, attempt);
  const isTold = isTrainer || status === 'reviewed';
  const turns = shown.turns.filter(({ stop }) => stop === undefined).toSorted((a, b) => a.n - b.n);

  const { disagreements, trainerNotes, contentSuspended, nothingSaid, reviewed, selfRating, ...results } = debriefOf({
    ...{ attempt, content, isPaused: version.status === 'suspended', words, goalWords, isForTrainer: isTrainer },
    doc: scoresNeeded ? withoutAi(doc) : doc,
    review,
  });
  const { missedSomething, safety, status: ready, version: number, ...judged } = results;
  const feedback = {
    ...{ status: ready, version: number, safety },
    ...(isTrainer ? { missedSomething } : {}),
    ...(scoresNeeded ? {} : withoutNumbers(viewer, judged)),
    ...(selfRating ? { selfRating } : {}),
    ...(nothingSaid ? { nothingSaid } : {}),
  };

  const secrets = content.facts.filter(({ id, visibility }) => visibility === 'hidden' && !state.facts.includes(id));
  const say = createSentences({ content, told: content.facts.map(({ id }) => id), language, words });
  // For an assessor a goal is what the trainee has read: without one whose words name a secret, and with their results.
  const forTrainee = createSentences({ content, told: state.facts, language, words });
  const goals = content.criteria.flatMap(({ id, kind }) => {
    const text = goalWords.get(id) ?? '';
    if (!isTrainer && forTrainee.tells(text)) return [];
    return [{ criterionId: id, text, official: kind === 'official' }];
  });
  const isSeen = ({ criterionId }: { criterionId: string }) => goals.some((goal) => goal.criterionId === criterionId);
  // Approved for something that names a secret, it would tell an assessor that there is another result.
  const isStrength = (id: string) =>
    isTrainer ||
    judged.criteria.some(({ criterionId, result }) => criterionId === id && /^(partly_)?shown$/.test(result));
  const { byRules } = doc ?? {};
  const firstSeen = firstResults(
    doc && byRules && !isTrainer
      ? { ...doc, byRules: { ...byRules, goals: byRules.goalsToTell ?? byRules.goals } }
      : doc,
  );
  const { scores, overrides, comments, complete } = steps;
  const [prompt, model] = [doc?.byAi?.prompt, doc?.byAi?.model];
  const isJudged = isTold && !scoresNeeded && !hasStopped;

  return {
    ...(isTold && !hasStopped ? feedback : {}),
    ...(contentSuspended ? { contentSuspended } : {}),
    ...(reviewed ? { reviewed } : {}),
    disagreements: isJudged ? disagreements : [],
    trainerNotes: isTold ? trainerNotes : [],
    rev: revOf(attempt, doc, steps),
    visit: {
      ...{ trainee: refOf(attempt.traineeId, attempt._id), title: titleIn(attempt.title, language), language, status },
      ...{ kind: attempt.kind, mode: attempt.mode, started: attempt.startedAt.toISOString() },
      ...(isTrainer ? shown.tries : {}),
    },
    goals,
    ...(scoresNeeded ? { scoresNeeded } : {}),
    ...(scores && isTold
      ? {
          scores: {
            ...{ results: scores.did.results.filter(isSeen), by: refOf(scores.by, scores._id) },
            at: scores.createdAt.toISOString(),
          },
        }
      : {}),
    ...(isTrainer && !hasStopped
      ? {
          perhapsUnsafe: (doc?.byRules?.perhapsUnsafe ?? []).map((one) => ({
            ...{ turn: one.turn, text: say.safety(one) },
            ...(one.quote === undefined ? {} : { quote: one.quote }),
          })),
        }
      : {}),
    ...(maySeeLockedFacts(viewer)
      ? {
          factsNeverFound: secrets
            .map(({ id }) => lineIn(content, language, (all) => all.facts?.[id]?.fact))
            .filter((fact) => fact !== ''),
        }
      : {}),
    ...(maySee(viewer, 'numbers') && !scoresNeeded
      ? {
          trust: turns.map(({ n, state: after }, i) => ({
            turn: n,
            before: trustIn(turns[i - 1]?.state ?? startState(content)),
            after: trustIn(after),
          })),
        }
      : {}),
    // The flowers come from the rules, and are there before the scores too (screen ReviewFirst).
    ...(status === 'stopped' ? {} : { garland: attempt.garland }),
    ...(complete ? { strengths: complete.did.strengths.filter(isStrength) } : {}),
    turns: turnsFor(viewer, attempt, content, turns),
    overrides: overridesFor(),
    comments: (isTold ? comments : []).map(({ _id, by, createdAt, did: { text, turn } }) => ({
      ...{ id: _id, text, by: refOf(by, _id), at: createdAt.toISOString() },
      ...(turn === undefined ? {} : { turn }),
    })),
    signalCount: maySee(viewer, 'signals') ? shown.signalCount : 0,
    versions: {
      ...{ scenario: version.n, engine: doc?.byRules?.engine ?? turns.at(-1)?.engine ?? ENGINE_VERSION },
      ...(isJudged && maySee(viewer, 'models') && prompt !== undefined ? { prompts: { feedback: prompt } } : {}),
      ...(isJudged && maySee(viewer, 'models') && model !== undefined ? { models: { feedback: model } } : {}),
    },
  };

  function overridesFor(): Evidence['overrides'] {
    return (isTold ? overrides : [])
      .filter(({ did }) => isSeen(did))
      .map(({ _id, by, createdAt, did }) => {
        // The AI may have come after the new result. Then what it said is there too.
        const first = (isTrainer ? did.first : undefined) ?? firstSeen.get(did.criterionId);
        return {
          ...{ id: _id, criterionId: did.criterionId, trainer: did.result, reason: did.reason, evidence: did.evidence },
          ...(first === undefined ? { notJudged: true as const } : { ai: first }),
          ...{ by: refOf(by, _id), at: createdAt.toISOString() },
        };
      });
  }
}

/** Nothing of the AI goes any further before the scores are in. */
function withoutAi(doc: DebriefDoc | undefined): DebriefDoc | undefined {
  if (!doc) return undefined;
  const { byAi: _, ...rest } = doc;
  return rest;
}

/** The path not taken says how much trust there was, which an assessor does not learn (API 6). */
function withoutNumbers<T extends { pathNotTaken?: unknown }>(viewer: Viewer, judged: T) {
  if (maySee(viewer, 'numbers')) return judged;
  const { pathNotTaken: _, ...rest } = judged;
  return rest;
}
