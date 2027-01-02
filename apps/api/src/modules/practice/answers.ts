import type { ScenarioContent } from '@caresim/contracts';
import { type State, wordsOf } from '@caresim/engine';
import { UNSAID } from './patient.ts';

// The answers that an author has written for a language that no model speaks well enough (SDD 6, 10.1). Our code says
// which of them fit now, and in what order. Nothing here asks a model, and nothing changes the state.

/** As many lines as the Picker is shown. */
const MOST = 20;
/** How much an event says about what was said. Nearly every sentence has one of the second list. */
const MIDDLE = ['acknowledged_feeling', 'gave_time', 'stated_role_limit', 'introduced_self'];
const WEAK = ['asked_open_question', 'asked_permission', 'used_respectful_address', 'greeted', 'explained_step'];
/** Words that only begin like a word with "*": pani puri is not water, and Sangita is not music. */
export const OTHER_WORDS = [
  ...['पाणीपुर', 'आधारकार्ड', 'पुण्याई', 'संगीता', 'विषयी'],
  ...['गोळीबार', 'जन्मठेप', 'जन्मभर', 'पेपरवेट', 'वाचनालय'],
];

type Answer = NonNullable<ScenarioContent['answers']>[number];
type Line = { readonly text: string; readonly meaning: string | undefined };
export type Ready = { readonly id: string; readonly about: string; readonly lines: readonly Line[] };
type Now = {
  readonly language: string;
  /** After the rules have run. */
  readonly state: State;
  /** The events of this turn that counted. */
  readonly seen: readonly string[];
  /** What the trainee has just said. */
  readonly text: string;
  /** What was said to the trainee on this visit. None of it is said twice. */
  readonly saidBefore: readonly string[];
  /** Whether a line may be said at all. */
  readonly passes: (line: string) => boolean;
};

/** The scenario switches them on, by having a line in this language. */
export const hasAnswers = ({ text }: ScenarioContent, language: string): boolean =>
  Object.values(text[language]?.answers ?? {}).some(({ say }) => say !== undefined);

/** Where a word or a phrase was said last, or -1. "बायको*" also matches with an ending on it. */
export function lastPlaceOf(heard: readonly string[], wanted: string): number {
  const words = wordsOf(wanted);
  const isStem = wanted.endsWith('*');
  const fits = (said: string | undefined, i: number) => {
    const word = words[i];
    if (said === undefined || word === undefined) return false;
    if (said === word) return true;
    const mayEnd = isStem && i === words.length - 1;
    return mayEnd && said.startsWith(word) && !OTHER_WORDS.some((other) => said.startsWith(other));
  };
  return words.length === 0 ? -1 : heard.findLastIndex((_, start) => words.every((_, i) => fits(heard[start + i], i)));
}

/**
 * What the first person of a scenario can say now, the best first. An answer that waits for a secret is not among them while
 * the secret is locked, whatever was heard (INV-01).
 */
export function answersFor(content: ScenarioContent, now: Now): Ready[] {
  const { language, state, text, saidBefore, passes } = now;
  const isTold = (fact: string) =>
    state.facts.includes(fact) || content.facts.some(({ id, visibility }) => id === fact && visibility === 'known');
  const before = new Set(saidBefore);
  const [own, english] = [content.text[language]?.answers ?? {}, content.text.en?.answers ?? {}];
  const linesOf = ({ id }: Answer): Line[] =>
    (own[id]?.say ?? [])
      .map((line, i) => ({ text: line, meaning: english[id]?.meaning?.[i] }))
      .filter((line) => !before.has(line.text) && passes(line.text));
  const seen = now.seen.filter((event) => !UNSAID.includes(event));
  const hears = (events: readonly string[] | undefined, among: readonly string[]) =>
    events?.some((event) => among.includes(event)) ?? false;
  const open = (content.answers ?? []).flatMap((one) => {
    const fits =
      (one.stages?.includes(state.stage) ?? true) &&
      one.ending === state.ending &&
      (one.needs === undefined || isTold(one.needs)) &&
      (one.lacks === undefined || !isTold(one.lacks)) &&
      !hears(one.not, seen);
    const lines = fits ? linesOf(one) : [];
    return lines.length > 0 ? [{ ...one, about: english[one.id]?.about ?? '', lines }] : [];
  });

  const harmful = content.events.flatMap(({ id, group }) => (group === 'poor' || group === 'unsafe' ? [id] : []));
  const harm = seen.filter((event) => harmful.includes(event));
  const middle = seen.filter((event) => MIDDLE.includes(event));
  const strong = seen.filter((event) => !MIDDLE.includes(event) && !WEAK.includes(event));
  const heard = wordsOf(text);
  const kind = /[?？]/.test(text) ? 'question' : 'statement';
  /** 0 is best. Nothing: it does not fit at all. */
  const rankOf = ({ to, broad, general }: Answer, isNamed: boolean): number | undefined => {
    if (state.ending !== undefined) return 0;
    if (harm.length > 0) return hears(to, harm) ? (isNamed ? 0 : 1) : undefined;
    // Nothing harsh was done, so no harsh answer, unless it is about what was named, such as a tablet.
    if (hears(to, harmful) && !isNamed) return undefined;
    if (isNamed && hears(to, seen)) return 0;
    if (hears(to, strong)) return 1;
    if (isNamed && !broad) return 2;
    if (hears(to, middle)) return 3;
    if (hears(to, seen)) return 4;
    if (isNamed) return 5;
    return general && (general === kind ? 6 : 7);
  };
  const ranked = open.flatMap((one) => {
    const place = Math.max(-1, ...(own[one.id]?.words ?? []).map((word) => lastPlaceOf(heard, word)));
    const rank = rankOf(one, place >= 0);
    return rank === undefined ? [] : [{ one, place, rank }];
  });
  // Beside an answer to exactly what was done, broad and general ones would only lead away from it.
  const isSure = ranked.some(({ rank }) => rank <= 1);
  let left = MOST;
  return (
    ranked
      .filter(({ rank }) => !isSure || rank < 5)
      // Of two subjects, the one that was named last. Otherwise in the order of the scenario.
      .toSorted((a, b) => a.rank - b.rank || (a.rank === 2 ? b.place - a.place : 0))
      .flatMap(({ one: { id, about, lines } }) => {
        const some = lines.slice(0, left);
        left -= some.length;
        return some.length > 0 ? [{ id, about, lines: some }] : [];
      })
  );
}
