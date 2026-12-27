import { nameKey, type ScenarioContent } from '@caresim/contracts';

// "AI providers receive no names, IDs or centre details" (SDD 18), and "Names are replaced by neutral labels before
// sending" (SDD 10.4). A trainee may well say "I am Asha". A service reads "I am NameA", and what it answers is turned
// back here, so that a quote is still found in the trainee's own words (INV-03).

const WORD = /[\p{L}\p{M}\p{N}]+/gu;
const LABEL = /\bName([A-Z]+)\b/g;
/** Surnames and first names that are also English words. Only a capital letter inside a sentence makes them a name. */
const ORDINARY = new Set([
  'more',
  'kale',
  'gore',
  'mane',
  'kate',
  'may',
  'grace',
  'joy',
  'sunny',
  'lucky',
  'rose',
  'om',
]);

const isLatin = (word: string) => /^\p{Script=Latin}/u.test(word);
/** Aasha is Asha, and Pooja is Puja. */
const spelled = (word: string) =>
  word
    .normalize('NFKC')
    .toLowerCase()
    .replaceAll('aa', 'a')
    .replaceAll('ee', 'i')
    .replaceAll('oo', 'u')
    .replaceAll('w', 'v');
/** A, B … Z, AA. */
const letters = (n: number): string =>
  (n < 26 ? '' : letters(Math.floor(n / 26) - 1)) + String.fromCharCode(65 + (n % 26));
const wordsIn = (text: string): string[] => text.match(WORD) ?? [];

type Known = {
  /** Of the trainee and of those who teach there. Each word of them counts. */
  readonly names: readonly string[];
  /** Replaced only as a whole: the login ID and the name of the centre are made of ordinary words. */
  readonly whole: readonly string[];
  readonly content: Pick<ScenarioContent, 'text' | 'facts'>;
  /** The hidden facts that are told already. */
  readonly told: readonly string[];
};

/** One for each turn. The same word gets the same label in everything that is sent for it. */
export function neutralFor({ names, whole, content, told }: Known) {
  // A trainee may have the name of somebody in the scene. That name is ours, and says nothing about them.
  const inScene = new Set(
    Object.values(content.text).flatMap(({ characters = {} }) =>
      Object.values(characters).flatMap((one) => wordsIn(one.name ?? '').map(spelled)),
    ),
  );
  // Or that of somebody in a secret, such as his wife. Once he has told of her, he means her and not the trainee.
  const inTold = new Set(
    content.facts
      .filter(({ id }) => told.includes(id))
      .flatMap(({ guardTerms = {} }) => Object.values(guardTerms).flatMap((terms) => terms.map(spelled))),
  );
  const own = names.flatMap(wordsIn).filter((word) => word.length > 1 && !inScene.has(spelled(word)));
  const phrases = whole.map((one) => wordsIn(one).map(spelled)).filter((one) => one.length > 0);
  const labels = new Map<string, string>();
  const labelFor = (given: string): string => {
    const label = labels.get(given) ?? `Name${letters(labels.size)}`;
    labels.set(given, label);
    return label;
  };
  const isOwn = (word: string, isFirst: boolean): boolean =>
    own.some((one) => {
      if (isLatin(one) !== isLatin(word)) return word.length > 2 && nameKey(one) === nameKey(word);
      if (spelled(one) !== spelled(word)) return false;
      return !ORDINARY.has(word.toLowerCase()) || (/^\p{Lu}/u.test(word) && !isFirst);
    });

  return {
    /** The text as a service may read it. `of`: who said it. */
    hide(text: string, of: 'trainee' | 'scene' = 'trainee'): string {
      const found = [...text.matchAll(WORD)].map((one) => ({
        word: one[0],
        from: one.index,
        to: one.index + one[0].length,
      }));
      let hidden = '';
      let done = 0;
      for (let i = 0; i < found.length; i++) {
        const { word = '', from = 0 } = found[i] ?? {};
        const phrase = phrases.find((one) => one.every((part, j) => spelled(found[i + j]?.word ?? '') === part));
        const isFirst = i === 0 || /[.!?।\n]/u.test(text.slice(found[i - 1]?.to, from));
        const isHers = of === 'scene' && inTold.has(spelled(word));
        if (!phrase && (isHers || !isOwn(word, isFirst))) continue;
        i += (phrase?.length ?? 1) - 1;
        const to = found[i]?.to ?? text.length;
        hidden += text.slice(done, from) + labelFor(text.slice(from, to));
        done = to;
      }
      return hidden + text.slice(done);
    },
    /** What a service has answered, with the trainee's own words again. */
    show(text: string): string {
      const given = new Map([...labels].map(([word, label]) => [label, word]));
      return text.replace(LABEL, (label) => given.get(label) ?? label);
    },
  };
}
export type Neutral = ReturnType<typeof neutralFor>;
