import { type ScenarioContent, soundsLike } from '@caresim/contracts';

// "AI providers receive no names, IDs or centre details" (SDD 18), and "Names are replaced by neutral labels before
// sending" (SDD 10.4). A trainee may well say "I am Asha". A service reads "I am NameA", and what it answers is turned
// back here, so that a quote is still found in the trainee's own words (INV-03).

const WORD = /[\p{L}\p{M}\p{N}]+/gu;
export const LABEL = /\bName([A-Z]+)\b/g;
/** Names that are also ordinary words. Only a capital letter inside a sentence makes them a name, or a word of `BEFORE`. */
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
  // Sai, Aai and Jha sound like "from", "mother" and "go".
  'से',
  'आई',
  'जा',
]);
/** What stands in front when people say who they are, or where they come from. */
const BEFORE = new Set(['am', 'm', 'myself', 'called', 'naam', 'naav', 'main', 'mi', 'from', 'at']);
for (const word of ['मैं', 'मी', 'नाम', 'नाव', 'माझं', 'मेरा']) BEFORE.add(word);
/** Words in the names of centres that say nothing about which one it is. */
const ANY_CENTRE = new Set([
  'care',
  'centre',
  'center',
  'home',
  'training',
  'institute',
  'academy',
  'school',
  'hospital',
]);
for (const word of [
  'nursing',
  'health',
  'trust',
  'foundation',
  'services',
  'and',
  'the',
  'of',
  'for',
  'elder',
  'senior',
])
  ANY_CENTRE.add(word);
/** What people write right behind a name: "Ashaji", "Ashatai", आशाला. */
const LATIN_ENDING =
  /^(.{3,}?)(?:chya|sathi|kade|bhai|didi|dada|tai|bai|ben|rao|jee|ji|cha|chi|che|la|na|ne|ni|shi|ko|ka|ki|ke|se){1,2}$/iu;
const INDIC_ENDING =
  /^(.{2,}?)(?:च्या|साठी|कडे|ताईं|ताई|बाईं|बाई|बेन|भाई|दीदी|दादा|जीं|जी|चा|ची|चे|ला|ना|ने|नी|शी|को|का|की|के|से){1,2}$/u;

const isLatin = (word: string) => /^\p{Script=Latin}/u.test(word);
/** The word itself, and the name in it if there is something behind. Before an ending आशा becomes आशे. */
function namesIn(word: string): string[] {
  const [, name] = (isLatin(word) ? LATIN_ENDING : INDIC_ENDING).exec(word) ?? [];
  return name ? [word, name, name.replace(/े$/u, 'ा').replace(/e$/iu, 'a')] : [word];
}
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
  /** Replaced only as a whole, such as a login ID. */
  readonly whole: readonly string[];
  /** Replaced as a whole. A word of it alone counts only where a name would stand: it may be made of ordinary words. */
  readonly centre?: string | undefined;
  readonly content: Pick<ScenarioContent, 'text' | 'facts'>;
  /** The hidden facts that are told already. */
  readonly told: readonly string[];
};

/** One for each turn. The same word gets the same label in everything that is sent for it. */
export function neutralFor({ names, whole, centre = '', content, told }: Known) {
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
  const isNobody = (word: string) => word.length < 2 || inScene.has(spelled(word));
  const own = [
    ...names.flatMap(wordsIn).map((word) => ({ word, isPlace: false })),
    ...wordsIn(centre).flatMap((word) => (ANY_CENTRE.has(word.toLowerCase()) ? [] : [{ word, isPlace: true }])),
  ].filter(({ word }) => !isNobody(word));
  const phrases = [...whole, centre].map((one) => wordsIn(one).map(spelled)).filter((one) => one.length > 0);
  const labels = new Map<string, string>();
  const labelFor = (given: string): string => {
    const label = labels.get(given) ?? `Name${letters(labels.size)}`;
    labels.set(given, label);
    return label;
  };
  const isOwn = (word: string, isFirst: boolean, before: string): boolean => {
    const isNamed = (/^\p{Lu}/u.test(word) && !isFirst) || BEFORE.has(before.toLowerCase());
    return namesIn(word).some((name) =>
      own.some(
        (one) =>
          (isLatin(one.word) === isLatin(name) ? spelled(one.word) === spelled(name) : soundsLike(one.word, name)) &&
          (isNamed || !(one.isPlace || ORDINARY.has(name.toLowerCase()))),
      ),
    );
  };

  return {
    /**
     * The text as a service may read it. `of`: who said or wrote it. In what a centre wrote itself, such as a goal, its
     * own name may well begin a sentence.
     */
    hide(text: string, of: 'trainee' | 'scene' | 'centre' = 'trainee'): string {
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
        const isFirst = of !== 'centre' && (i === 0 || /[.!?।\n]/u.test(text.slice(found[i - 1]?.to, from)));
        const isHers = of !== 'trainee' && inTold.has(spelled(word));
        if (!phrase && (isHers || !isOwn(word, isFirst, found[i - 1]?.word ?? ''))) continue;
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
