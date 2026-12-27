import type { ScenarioContent } from '@caresim/contracts';

type Fact = Pick<ScenarioContent['facts'][number], 'guardTerms' | 'namedBy'>;

/**
 * The words that count as naming a hidden fact, when a trainee says one of them in this language. An author who gave no
 * list of their own for it means the words that nobody in the scene may say too early.
 */
export function namingTerms({ guardTerms, namedBy }: Fact, language: string): readonly string[] {
  const of = (terms: Fact['namedBy']) => (terms && Object.hasOwn(terms, language) ? terms[language] : undefined);
  return of(namedBy) ?? of(guardTerms) ?? [];
}
