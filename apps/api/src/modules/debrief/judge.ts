import {
  type Ai,
  type Budget,
  DEBRIEF_PROMPT,
  type Judging,
  judge,
  listen,
  listeningWords,
  NOT_HEARD,
  rewrite,
  SAFETY,
} from '@caresim/ai';
import type { ScenarioContent } from '@caresim/contracts';
import { findQuote, groupOf, lookBack, startState } from '@caresim/engine';
import type { AiPart, AttemptDoc, RulesPart, TurnDoc } from '../../data/collections.ts';
import { known, listeningAt, mayAiSpeak } from '../practice/ai-minds.ts';
import type { Neutral } from '../practice/neutral.ts';
import { linesOf } from '../practice/said.ts';
import { isOfLibrary, isTellingEvent, tellsUntold } from '../practice/untold.ts';
import { lineIn } from '../practice/view.ts';
import { checkJudged, isGoodLine } from './check-judged.ts';

// The part of the feedback that only an AI can add (SDD 11.1, step 2): the goals that need judgement, and for each
// point of the rules a line that would have been better. It finds no points of its own. Nothing it says is believed: see
// check-judged.ts, and below for the lines. It changes nothing that the rules have found (INV-02, INV-12).

/** "About 4 calls for the debrief, at most 6", with every second try. */
export const MOST_CALLS = 6;

export type Visit = {
  readonly content: ScenarioContent;
  readonly attempt: Pick<AttemptDoc, 'language' | 'state'>;
  /** In their order. */
  readonly turns: readonly TurnDoc[];
  readonly byRules: RulesPart;
  readonly goalWords: ReadonlyMap<string, string>;
  readonly neutral: Neutral;
};
type Wanted = { readonly id: string; readonly turn: number; readonly quote: string; readonly better: string };

/**
 * Throws if no AI has judged. Then it is tried again later, and the part of the rules stands. `budget`: what earlier tries
 * have left of the calls. It is counted down here.
 */
export async function judgeVisit(ai: Ai, visit: Visit, budget: Budget = { left: MOST_CALLS }): Promise<AiPart> {
  const { content, attempt, turns, byRules, goalWords, neutral } = visit;
  const language = known(attempt.language);
  const { facts } = attempt.state;
  // A goal whose wording tells a fact is not shown either.
  const goals = content.rubric.filter(
    ({ judgedBy, criterionId }) =>
      judgedBy === 'judgement' && !tellsUntold(content, facts, goalWords.get(criterionId) ?? ''),
  );
  // Without words there is no line that would have been better: nobody is told what to say while holding somebody.
  // No AI hears of an author's own event whose name or meaning tells a fact that the trainee never heard, nor writes a line
  // for it (INV-01): what it writes about it, in other words, no check would find.
  const authorsMeaning = (id: string) => {
    const text = content.text.en?.events?.[id]?.meaning;
    return text !== undefined && tellsUntold(content, facts, text) ? undefined : text;
  };
  const isTelling = (event: string) =>
    isTellingEvent(content, facts, event) ||
    (!isOfLibrary(event) && content.text.en?.events?.[event]?.meaning !== authorsMeaning(event));
  const wanted: Wanted[] = byRules.points.flatMap(({ id, turn, quote, better: [better] = [] }) =>
    !mayAiSpeak(language) || better === undefined || NOT_HEARD.includes(better) || isTelling(better)
      ? []
      : [{ id, turn, quote, better }],
  );
  if (goals.length === 0 && wanted.length === 0) return { goals: [], lines: {} };

  const options = { words: 'of a person', budget } as const;
  const lines = linesOf(content, attempt.language, turns);
  const hidden = lines.map(({ by, turn, text }) => ({
    ...(turn === undefined ? {} : { turn }),
    text: neutral.hide(text, by ? 'scene' : 'trainee'),
  }));
  const usual = await listeningWords(language);
  /** Written by the centre, so its own name may stand in it. */
  const hide = (text: string) => neutral.hide(text, 'centre');
  const meaning = (id: string) => ({
    id,
    means: hide(authorsMeaning(id) ?? usual[id]?.means ?? id.replaceAll('_', ' ')),
  });
  const avoid = content.events.flatMap(({ id }) =>
    ['poor', 'unsafe'].includes(groupOf(content, id) ?? '') && !NOT_HEARD.includes(id) && !isTelling(id)
      ? [meaning(id)]
      : [],
  );
  const seen = lookBack(content, turns).filter(({ certainty, from }) => certainty === 'clear' && from !== 'system');

  const sent = goals.map(({ criterionId, shownBy }) => ({
    ...{ id: criterionId, text: hide(goalWords.get(criterionId) ?? '') },
    shownBy: shownBy.filter((event) => !NOT_HEARD.includes(event) && !isTelling(event)),
  }));
  const named = [...sent.flatMap(({ shownBy }) => shownBy), ...wanted.map(({ better }) => better)];
  const asked: Judging = {
    ...{ language, lines: hidden, goals: sent, good: [...new Set(named)].map(meaning), avoid },
    scene: hide(lineIn(content, 'en', (words) => words.briefing)),
    found: seen.flatMap(({ turn, event, quote }) =>
      isTelling(event) ? [] : [{ turn, event, quote: quote && neutral.hide(quote) }],
    ),
    points: wanted.map(({ id, turn, quote, better }) => ({ id, turn, quote: neutral.hide(quote), instead: better })),
  };
  const first = await judge(ai, asked, options);
  if (!first.ok) throw new Error(`Nobody could judge: ${first.why}`);
  const about = { ...visit, seen };
  const { goals: judged, again } = checkJudged(first.data.goals, about);
  // Once more, and only for what could not be right (SDD 10.3). What is still wrong then is "not enough evidence".
  const second =
    again.length > 0
      ? await judge(
          ai,
          { ...asked, goals: sent.filter(({ id }) => again.includes(id)), points: [], isSecondTry: true },
          options,
        )
      : undefined;
  const mended = second?.ok ? checkJudged(second.data.goals, about).goals : [];
  return {
    ...{ prompt: DEBRIEF_PROMPT, model: `${first.by.provider}:${first.by.model}` },
    goals: judged.map((one) =>
      again.includes(one.criterionId)
        ? (mended.find(({ criterionId }) => criterionId === one.criterionId) ?? one)
        : one,
    ),
    lines: await provenLines(wanted.map((one) => ({ ...one, line: first.data.lines[one.id] ?? '' }))),
  };

  /** Each line is said to the Listener, as if the trainee had said it then. Only what does what it should is shown. */
  async function provenLines(points: readonly (Wanted & { line: string })[]): Promise<Record<string, string>> {
    // Near the end of the day's calls a visit that somebody is on needs them more (SDD 10.2).
    const isLow =
      (await ai.isNearlyUsedUp('listener', 'of a person')) || (await ai.isNearlyUsedUp('debrief', 'of a person'));
    if (isLow || points.length === 0) return {};
    const works = async (one: Wanted & { line: string }) => ({ ...one, isProven: await isProven(one) });
    const tried = await Promise.all(points.map(works));
    const failed = tried.filter((one) => !one.isProven);
    let again: Awaited<ReturnType<typeof works>>[] = [];
    // A line that nobody could check any more would be written for nothing.
    if (failed.length > 0 && budget.left > 1) {
      const moments = failed.slice(0, budget.left - 1).map((one) => ({
        ...{ id: one.id, failed: one.line, instead: meaning(one.better) },
        before: hidden[lines.findIndex(({ turn }) => turn === one.turn) - 1]?.text ?? '',
        said: neutral.hide(one.quote),
      }));
      const anew = await rewrite(ai, { language, avoid, moments }, options);
      if (anew.ok)
        again = await Promise.all(
          failed.flatMap((one) => (anew.data[one.id] ? [works({ ...one, line: anew.data[one.id] ?? '' })] : [])),
        );
    }
    return Object.fromEntries(
      [...tried, ...again].flatMap(({ id, line, isProven: works }) => (works ? [[id, neutral.show(line).trim()]] : [])),
    );
  }

  async function isProven({ turn, better, line }: Wanted & { line: string }): Promise<boolean> {
    if (!isGoodLine(neutral.show(line), visit)) return false;
    const before = turns.filter(({ n }) => n < turn).at(-1)?.state ?? startState(content);
    const earlier = lines.slice(
      0,
      lines.findIndex((one) => one.turn === turn),
    );
    const moment = { content, before, lines: earlier, neutral };
    const { events: all, ...rest } = listeningAt(moment, line, attempt.language);
    const events = all.flatMap((one) => {
      const means = authorsMeaning(one.id);
      return isTelling(one.id) ? [] : [{ ...one, means: means === undefined ? undefined : hide(means) }];
    });
    const answer = await listen(ai, { ...rest, events }, options);
    if (!answer.ok) return false;
    const heard = answer.data.events;
    const isBad = (event: string) =>
      SAFETY.some((one) => one === event) || ['poor', 'unsafe'].includes(groupOf(content, event) ?? '');
    return (
      heard.some(
        ({ event, certainty, quote }) =>
          event === better && certainty === 'clear' && findQuote(line, quote) !== undefined,
      ) &&
      // Also what is only possible: a line that we recommend must leave no doubt.
      !heard.some(({ event }) => isBad(event))
    );
  }
}
