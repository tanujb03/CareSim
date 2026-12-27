import type { ScenarioContent } from '@caresim/contracts';
import { wordsOf } from './quotes.ts';

type Fact = Pick<ScenarioContent['facts'][number], 'guardTerms' | 'namedBy'>;

/**
 * The words that count as naming a hidden fact, when a trainee says one of them in this language. An author who gave no
 * list of their own for it means the words that nobody in the scene may say too early.
 */
export function namingTerms({ guardTerms, namedBy }: Fact, language: string): readonly string[] {
  const of = (terms: Fact['namedBy']) => (terms && Object.hasOwn(terms, language) ? terms[language] : undefined);
  return of(namedBy) ?? of(guardTerms) ?? [];
}

/** Words of a text from here up to, but without, there. */
type Piece = { readonly from: number; readonly to: number };
function piecesIn(said: readonly string[], wanted: readonly string[]): Piece[] {
  if (wanted.length === 0) return [];
  return said.flatMap((_, from) =>
    wanted.every((word, i) => said[from + i] === word) ? [{ from, to: from + wanted.length }] : [],
  );
}

/** Hindi is typed in two ways, and a trainee may use both. */
const writingsOf = (language: string): readonly string[] =>
  language.startsWith('hi') ? ['hi', 'hi-Latn'] : [language];

/**
 * The hidden facts that a trainee names with these words, each once, with the word where the first naming begins. Found
 * by code and not by an AI (design, section 6). Whether the fact is still locked is for whoever asks.
 *
 * `imagined`: pieces of the trainee's words that only suppose something they themselves might do, as an AI claims, such
 * as "If I gave her the tablet". What is named inside such a piece only does not count. So a claim can take a naming
 * away and never make one (INV-02), and only if its words were really said (INV-03).
 */
export function findNamed(
  { facts }: Pick<ScenarioContent, 'facts'>,
  text: string,
  language: string,
  imagined: readonly string[] = [],
): { readonly fact: string; readonly at: number }[] {
  const said = wordsOf(text);
  const supposed = imagined.flatMap((quote) => piecesIn(said, wordsOf(quote)));
  return facts.flatMap((fact) => {
    if (fact.visibility !== 'hidden') return [];
    const terms = writingsOf(language).flatMap((writing) => namingTerms(fact, writing));
    const found = terms
      .flatMap((term) => piecesIn(said, wordsOf(term)))
      .filter((one) => !supposed.some(({ from, to }) => from <= one.from && one.to <= to));
    return found.length > 0 ? [{ fact: fact.id, at: Math.min(...found.map(({ from }) => from)) }] : [];
  });
}
