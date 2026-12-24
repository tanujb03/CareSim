/**
 * Finding a name in any spelling: "Joshi" also finds जोशी (problem map, E10). Each word becomes a short key that is the
 * same for all its usual spellings. It is only for searching, and sometimes finds a similar name as well.
 */

// The scripts of India share one order of letters in Unicode, so Gujarati, Bengali and the others are read as Devanagari.
const [INDIC_START, INDIC_END, BLOCK, DEVANAGARI] = [0x0900, 0x0d80, 0x80, 0x0900];
const VOWELS: Readonly<Record<string, string>> = {
  ...{ अ: 'a', आ: 'aa', इ: 'i', ई: 'ii', उ: 'u', ऊ: 'uu', ऋ: 'ri', ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au', ऑ: 'o', ऍ: 'e' },
  ...{ 'ा': 'aa', 'ि': 'i', 'ी': 'ii', 'ु': 'u', 'ू': 'uu', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au' },
  ...{ 'ॉ': 'o', 'ॅ': 'e', ऎ: 'e', ऒ: 'o', 'ॆ': 'e', 'ॊ': 'o' },
};
const CONSONANTS: Readonly<Record<string, string>> = {
  ...{ क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'n', च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'n' },
  ...{ ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n', त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n', ऩ: 'n' },
  ...{ प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm', य: 'y', र: 'r', ऱ: 'r', ल: 'l', ळ: 'l', ऴ: 'l', व: 'v' },
  ...{ श: 'sh', ष: 'sh', स: 's', ह: 'h' },
};
const VIRAMA = '्';
const LIPS = /^[पफबभम]/;

const asDevanagari = (letter: string): string => {
  const code = letter.codePointAt(0) ?? 0;
  if (code < INDIC_START || code >= INDIC_END) return letter;
  return String.fromCodePoint(DEVANAGARI + ((code - INDIC_START) % BLOCK));
};

/** In Latin letters, roughly as it is said. A name in Latin letters stays as it is. */
function inLatin(word: string): string {
  const letters = [...word].map(asDevanagari).join('').replaceAll('ज्ञ', 'ग्य');
  let said = '';
  for (let i = 0; i < letters.length; i++) {
    const [letter = '', next = ''] = [letters[i], letters[i + 1]];
    const consonant = CONSONANTS[letter];
    if (consonant) {
      // A consonant carries an "a", unless another vowel or a joining mark follows. At the end of a word it is
      // said only after another consonant: पवार is Pawar, but आदित्य is Aditya.
      const isBare =
        next === '' ? letters[i - 1] !== VIRAMA : next === VIRAMA || (next in VOWELS && !/[अ-औ]/.test(next));
      said += isBare ? consonant : `${consonant}a`;
    } else if (letter === 'ं') said += LIPS.test(next) ? 'm' : 'n';
    else if (letter in VOWELS) said += VOWELS[letter];
    else if (!/\p{M}/u.test(letter)) said += letter;
  }
  return said;
}

/** Spellings that stand for one sound, in this order. */
const SAME: readonly (readonly [RegExp, string])[] = [
  [/x/g, 'ks'],
  [/ngh$/, 'nh'], // Singh and सिंह
  [/dny|gny|jn/g, 'gy'], // Dnyaneshwar, Gyaneshwar
  [/chh?/g, 'C'],
  [/[cq]/g, 'k'],
  [/C/g, 'c'],
  [/z/g, 'j'],
  [/f/g, 'p'],
  [/w/g, 'v'],
  [/([bdgjkpst])h/g, '$1'],
  [/ee/g, 'i'],
  [/oo/g, 'u'],
  [/([a-z])\1+/g, '$1'],
  [/ao/g, 'av'], // Rao and राव
  [/a[iy](?![aeiou])|ei/g, 'e'], // Shaikh, Sheikh
  [/[ao]u/g, 'o'],
  [/([^aeiou])y(?![aeiou])/g, '$1i'], // Chaudhary
  [/([^aeiou])ru/g, '$1ri'], // Krushna and Krishna
  [/(?!^)a/g, ''], // Often not written, or not said
];

function keyOfWord(word: string): string {
  const said = inLatin(
    word
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase(),
  );
  return SAME.reduce((key, [from, to]) => key.replace(from, to), said);
}

/** The words of a name as keys, with one space between them. */
export const nameKey = (name: string): string =>
  name
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .map(keyOfWord)
    .filter(Boolean)
    .join(' ');

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** What a person typed in the search box: the beginning of each word of a name, or a part of an ID or email. */
export function searchFor(given: string) {
  const typed = given.replaceAll('\0', '\uFFFD'); // The database takes no null character in a search.
  const words = nameKey(typed).split(' ').filter(Boolean);
  const part = { $regex: literal(typed.trim()), $options: 'i' };
  return {
    $or: [
      ...(words.length > 0 ? [{ $and: words.map((word) => ({ nameKey: { $regex: `(^| )${literal(word)}` } })) }] : []),
      { login: part },
      { name: part },
    ],
  };
}
