import { findWords, keepProven, phrases, type TurnEvent, wordsOf } from '@caresim/engine';
import { IDIOMS, LEADS, NOT, NOT_IF, PHRASES, REPORTED, TAILS } from './phrases.ts';

// A listener without an AI, for the landing page alone (SDD 12.6). It knows fixed phrases and nothing else. Better deaf
// than wrong: with a "not" beside it nothing counts, and what it does not know changes nothing.

/** As many as the Listener may hear in one turn (SDD 10.3). */
const MOST_EVENTS = 5;
/** Whom somebody greets does not change with a "not" beside it. */
const EVEN_SO = ['greeted', 'used_respectful_address'];
const POOR = ['commanded', 'rushed'];
/** As a question it is something else: "Do we have time?", "Are you scared?" */
const NOT_ASKED = ['gave_time', 'acknowledged_feeling'];

/** The same word, however it is typed. One word stays one word, so that its place in the text stays the same. */
const SAME: Record<string, string> = {
  ...{ mein: 'me', main: 'me', mai: 'me', mei: 'me', nahin: 'nahi', nai: 'nahi', nhi: 'nahi', nahee: 'nahi' },
  ...{ hain: 'hai', h: 'hai', hu: 'hoon', hun: 'hoon', hoo: 'hoon', kyun: 'kyon', kyu: 'kyon', kyo: 'kyon' },
  ...{ ap: 'aap', apko: 'aapko', apke: 'aapke', apki: 'aapki', apka: 'aapka', sath: 'saath', thik: 'theek' },
  ...{ bohot: 'bahut', bahot: 'bahut', aram: 'aaram', araam: 'aaram', humare: 'hamare', jldi: 'jaldi', bad: 'baad' },
  ...{ aunga: 'aaunga', aungi: 'aaungi', kay: 'kaay', ahat: 'aahat', ahe: 'aahe', u: 'you', r: 'are', ur: 'your' },
  ...{ हैं: 'है', हु: 'हूं', हुं: 'हूं', हू: 'हूं', आंघोळ: 'अंघोळ', आंघोळीला: 'अंघोळीला', आत्ता: 'आता' },
};
const plain = (word: string): string => {
  const same = word.replaceAll('ँ', 'ं').replaceAll('़', '');
  return Object.hasOwn(SAME, same) ? (SAME[same] ?? same) : same;
};
const all = (patterns: readonly string[]) => phrases(...patterns).map((words) => words.map(plain));

/** "^": only an address or a small word may stand before it. "$": the same after it. */
type Phrase = { readonly words: readonly string[]; readonly isFirst: boolean; readonly isLast: boolean };
const KNOWN = Object.entries(PHRASES).map(([event, patterns]) => ({
  event,
  known: patterns.flatMap((pattern): Phrase[] =>
    all([pattern]).map((words) => ({ words, isFirst: pattern.startsWith('^'), isLast: pattern.endsWith('$') })),
  ),
  notIf: all(NOT_IF[event] ?? []),
}));
const LEAD = all(LEADS);
const TAIL = all(TAILS);
const IDIOM = all(IDIOMS);
const NOTS = all(NOT);
const SAYS = all(REPORTED);

const has = (words: readonly string[], some: readonly string[][]) =>
  some.some((phrase) => findWords(words, phrase) !== undefined);
/** Whether nothing but these stands there. */
function isOnly(words: readonly string[], some: readonly string[][]): boolean {
  if (words.length === 0) return true;
  return some.some((one) => one.every((word, i) => words[i] === word) && isOnly(words.slice(one.length), some));
}

/** An idiom is no "not": "no problem". Its words are taken out, and nothing is found across the gap. */
function withoutIdioms(words: readonly string[]): string[] {
  const left = [...words];
  for (const idiom of IDIOM)
    for (let at = findWords(left, idiom); at !== undefined; at = findWords(left, idiom))
      left.fill('', at, at + idiom.length);
  return left;
}

type Clause = { readonly words: readonly string[]; readonly typed: readonly string[]; readonly isAsked: boolean };
/** A sentence in its parts: at each comma, and at "but". */
function clausesOf(sentence: string): Clause[] {
  const isAsked = /[?？]\s*$/u.test(sentence);
  const parts = sentence.split(/[,،;:()–—]|(?<![\p{L}\p{M}])(?:but|lekin|magar|लेकिन|मगर|पण)(?![\p{L}\p{M}])/iu);
  const some = parts.map(wordsOf).filter((typed) => typed.length > 0);
  return some.map((typed, i) => ({
    typed,
    words: withoutIdioms(typed.map(plain)),
    isAsked: isAsked && i === some.length - 1,
  }));
}

/** The words of the event as they were typed, or undefined if it is not in this part of the sentence. */
function quoteOf({ words, typed }: Clause, { words: wanted, isFirst, isLast }: Phrase, isEver: boolean) {
  const at = findWords(words, wanted);
  if (at === undefined) return undefined;
  const [before, after] = [words.slice(0, at), words.slice(at + wanted.length)];
  if (isFirst && !isOnly(before.filter(Boolean), LEAD)) return undefined;
  if (isLast && !isOnly(after.filter(Boolean), TAIL)) return undefined;
  return !isEver && (has(before, NOTS) || has(after, NOTS)) ? undefined : typed.slice(at, at + wanted.length);
}

/** What fixed phrases can tell about words of one's own, each with its quote (INV-03). The engine does the rest. */
export function listen(text: string): TurnEvent[] {
  // "Mr." ends no sentence.
  const sentences = text.replace(/\b(mr|mrs|dr)\./gi, '$1 ').match(/[^.!?？।\n]+[.!?？।\n]*/gu) ?? [];
  const heard = sentences.flatMap((sentence) => {
    const clauses = clausesOf(sentence);
    const isReported = clauses.some(({ words }) => has(words, SAYS));
    return clauses.flatMap((clause) =>
      KNOWN.flatMap(({ event, known, notIf }) => {
        const isPoor = POOR.includes(event);
        // An order or a hurry counts only if nothing in the whole sentence softens it.
        const around = isPoor ? clauses : [clause];
        const isUnsure = around.some(({ words }) => has(words, notIf)) || (clause.isAsked && NOT_ASKED.includes(event));
        if (isReported || isUnsure || (isPoor && sentence.includes('?'))) return [];
        for (const phrase of known) {
          const quote = quoteOf(clause, phrase, EVEN_SO.includes(event));
          const isDenied = isPoor && clauses.some((one) => one !== clause && has(one.words, NOTS));
          if (quote && !isDenied) return [{ event, quote: quote.join(' '), certainty: 'clear' as const }];
        }
        return [];
      }),
    );
  });
  const once = heard.filter(({ event }, i) => heard.findIndex((one) => one.event === event) === i);
  return keepProven(text, once).slice(0, MOST_EVENTS);
}
