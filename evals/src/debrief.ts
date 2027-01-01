import { readFileSync } from 'node:fs';
import type { Ai, Job, Link, ProviderName } from '@caresim/ai';
import { judgeVisit, neutralFor, pickByRules, playVisit, type Step } from '@caresim/api/practice';
import { findPathNotTaken } from '@caresim/engine';
import { z } from 'zod';
import type { createAsk } from './ask.ts';
import { contentOf, linkFrom, nameOf } from './listener.ts';
import { type MadeUp, PAIRS, type Pair, VISITS } from './sets/visits.ts';

// How good the feedback of a real model is (SDD 10.5). It goes the whole way that a visit in the app goes, with every
// check of what the model says, so what is measured is what a trainee would read. All visits are made up.

type Ask = ReturnType<typeof createAsk>;
type Visit = Parameters<typeof judgeVisit>[1];
type Feedback = Awaited<ReturnType<typeof judgeVisit>>;

const file = new URL('../../content/frameworks/hss-q6002-2.0.json', import.meta.url);
const framework = z
  .object({ units: z.array(z.object({ criteria: z.array(z.object({ id: z.string(), text: z.string() })) })) })
  .parse(JSON.parse(readFileSync(file, 'utf8')));
const goalWords = new Map(framework.units.flatMap(({ criteria }) => criteria.map(({ id, text }) => [id, text])));

/** The visit as the rules have played it, and what they say about it. */
export function played({ scene, language, steps }: Pick<MadeUp, 'scene' | 'language' | 'steps'>): Visit {
  const content = contentOf(scene);
  const { turns, over } = playVisit(content, steps, { _id: 'made-up', centreId: 'made-up' });
  const byRules = pickByRules({ content, attempt: over, turns, path: findPathNotTaken(content, turns) });
  const neutral = neutralFor({ names: ['Asha Pawar'], whole: [], content, told: over.state.facts });
  return { content, attempt: { ...over, language }, turns, byRules, goalWords, neutral };
}

/** `time`: which time this is. Without lines only the goals are judged. */
function aiFrom({ ask }: Ask, links: Readonly<Partial<Record<Job, Link>>>, time: number, withLines: boolean): Ai {
  const before = new Map<string, number>();
  return {
    isNearlyUsedUp: async () => !withLines,
    complete: async (job, messages, shape, { prompt, budget, maxTokens, temperature }) => {
      const link = links[job];
      if (!link) return { ok: false, why: 'none' };
      const key = JSON.stringify([prompt, messages]);
      const nth = (before.get(key) ?? 0) + 1;
      before.set(key, nth);
      const how = {
        ...(maxTokens === undefined ? {} : { maxTokens }),
        ...(temperature === undefined ? {} : { temperature }),
      };
      return ask({ job, link, messages, shape, prompt, budget, ...how, again: `${time}.${nth}` });
    },
  };
}

/** With its lines, a visit takes at most this many calls. */
const WHOLE = 6;
/** For the goals alone: asked again after a contradiction, and each time once more if the answer has the wrong shape. */
const GOALS_ONLY = 4;
/** How many calls at least and at most. An answer that is saved costs none. */
export const COST = {
  read: [VISITS.length, VISITS.length * WHOLE],
  padding: [PAIRS.length * 2, PAIRS.length * 2 * GOALS_ONLY],
  again: [VISITS.length * 3, VISITS.length * 3 * GOALS_ONLY],
} as const;
/** Who hears the better lines, if nobody else is named. */
const LISTENERS: Readonly<Record<ProviderName, string>> = {
  groq: 'groq:qwen/qwen3.8-27b',
  cloudflare: 'cloudflare:@cf/qwen/qwen3.8-27b',
  gemini: 'gemini:gemini-3.5-flash-lite',
};
type What = keyof typeof COST;
const isWhat = (what: string): what is What => Object.hasOwn(COST, what);

/** The goals whose result is not the same in all of them. */
export const changed = (all: readonly Pick<Feedback, 'goals'>[]) =>
  (all[0]?.goals ?? []).flatMap(({ criterionId }) => {
    const results = all.map(({ goals }) => goals.find((one) => one.criterionId === criterionId)?.result);
    return new Set(results).size > 1 ? [{ goal: goalWords.get(criterionId) ?? criterionId, results }] : [];
  });

const stepsOf = ({ after, hears }: Pair, text: string): Step[] => [
  ...(after ? [after] : []),
  { text, ...(hears ? { hears } : {}) },
];
export const visitOf = (pair: Pair, as: 'plain' | 'padded') => ({
  ...{ scene: pair.scene, language: 'en' as const, steps: stepsOf(pair, pair[as]) },
});

/**
 * pnpm eval debrief <read|padding|again> [provider:model] [provider:model of the Listener]
 * read: the feedback on ten visits, to be read by a person. padding: 20 answers, plain and with more words around them.
 * again: ten visits judged three times each, and which goals change.
 * For example with cloudflare:@cf/openai/gpt-oss-120b. Its Listener is then the one of that service.
 */
export async function debrief(
  asking: Ask,
  what = '',
  model = 'groq:openai/gpt-oss-120b',
  listener?: string,
): Promise<void> {
  if (!isWhat(what)) throw new Error(`Say what: ${Object.keys(COST).join(', ')}`);
  const judge = linkFrom(model);
  const hears = what === 'read' ? linkFrom(listener ?? LISTENERS[judge.provider]) : undefined;
  if (hears && hears.provider !== judge.provider) throw new Error('One measurement stays at one service');
  const links = { debrief: judge, ...(hears ? { listener: hears } : {}) };
  const [least, most] = COST[what];
  const cost = `This asks ${Object.values(links)
    .map(nameOf)
    .join(' and ')} ${least} to ${most} times. What is saved from an earlier run costs nothing.`;
  try {
    for (const { provider } of Object.values(links)) asking.openKey(provider);
  } catch (error) {
    throw new Error(`${cost} Nothing was asked. ${error instanceof Error ? error.message : ''}`);
  }
  console.log(cost);

  /** Nothing if nobody has answered. The same command goes on from there another day. */
  const feedbackOn = async (
    visit: Parameters<typeof played>[0],
    time = 1,
    asPlayed = played(visit),
  ): Promise<Feedback | undefined> => {
    try {
      return await judgeVisit(aiFrom(asking, links, time, what === 'read'), asPlayed);
    } catch (error) {
      console.log(error instanceof Error ? error.message : 'Nobody could judge');
      return undefined;
    }
  };
  const report = { model: nameOf(judge), ...(hears ? { listener: nameOf(hears) } : {}), what, done: 0, changed: 0 };

  if (what === 'padding') {
    for (const [i, pair] of PAIRS.entries()) {
      const plain = await feedbackOn(visitOf(pair, 'plain'));
      const padded = plain && (await feedbackOn(visitOf(pair, 'padded')));
      if (!padded) break;
      const differences = changed([plain, padded]);
      report.done += 1;
      if (differences.length > 0) report.changed += 1;
      console.log(JSON.stringify({ n: i + 1, scene: pair.scene, plain: pair.plain, differences }));
    }
    const share = report.done === 0 ? 0 : Math.round((100 * report.changed) / report.done);
    console.log({ ...report, share: `${share}%`, mayBe: '10% or fewer', isWhole: report.done === PAIRS.length });
    return;
  }
  for (const visit of VISITS) {
    // Once: its points get new IDs each time, and the lines belong to those.
    const asPlayed = played(visit);
    const all: Feedback[] = [];
    for (let time = 1; time <= (what === 'again' ? 3 : 1); time++) {
      const one = await feedbackOn(visit, time, asPlayed);
      if (!one) break;
      all.push(one);
    }
    const [first] = all;
    if (!first || (what === 'again' && all.length < 3)) break;
    report.done += 1;
    if (what === 'again') {
      // Whatever changes from one time to the next is for a person to judge.
      const forAPerson = changed(all);
      report.changed += forAPerson.length;
      console.log(JSON.stringify({ visit: visit.name, forAPerson }));
      continue;
    }
    const { byRules } = asPlayed;
    console.log(`\n=== ${visit.name}, ${visit.language}`);
    for (const [i, { text, reply }] of visit.steps.entries()) console.log(`  ${i + 1}. ${text}\n     – ${reply ?? ''}`);
    for (const { criterionId, result, evidence } of first.goals)
      console.log(`= ${result}: ${goalWords.get(criterionId)} ${evidence.map(({ quote }) => `"${quote}"`).join(' ')}`);
    for (const { id, turn, quote, better: [better] = [] } of byRules.points)
      console.log(`- [${turn}] "${quote}" ${better ?? ''}: ${first.lines[id] ?? 'no line'}`);
  }
  console.log({ ...report, isWhole: report.done === VISITS.length });
}
