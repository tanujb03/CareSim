import { masked, soundsLike } from '@caresim/contracts';
import type { PrivateWords } from './private-words.ts';

/** Puts marks in place of names, IDs and addresses before anything leaves for an AI service, and takes them off again. */
export interface Cover {
  /** What stands in the fields for names now, line by line. Typed names are in no answer of the API. */
  typed(names: { people: readonly string[]; groups: readonly string[] }): void;
  /** "Move Asha to Night class" becomes "Move [name 1] to [group 1]". An ID becomes "id-1". */
  cover(text: string): string;
  /** Only the IDs, for the name of a control: "people.more" says nothing about somebody called More. */
  coverId(id: string): string;
  /** The same for what a person asks. Words that come close to one group only, such as "the night batch", get its mark. */
  coverRequest(text: string): string;
  /** The other way round, for what comes back: a control to press, words to type, or a question to show. */
  open(text: string): string;
}

type Kind = 'name' | 'group' | 'login' | 'email' | 'id';

const LETTER = String.raw`[\p{L}\p{M}\p{Nd}]`;
const NOT_BEFORE = `(?<!${LETTER})`;
const NOT_AFTER = `(?!${LETTER})`;
/** What people write right behind a name in Marathi and Hindi, also in Latin letters: "Ashala", "Joshiko", "Ashatai". */
const ENDINGS = {
  latin: 'chya|sathi|kade|saheb|bhai|didi|dada|tai|bai|ben|rao|jee|ji|cha|chi|che|la|na|ne|ni|shi|ko|ka|ki|ke|se',
  indic: 'च्या|साठी|कडे|ताई|बाई|बेन|भाई|जी|चा|ची|चे|ला|ना|ने|नी|शी|को|का|की|के|से',
};
/** Behind a name in Latin letters a letter of another script begins something new: "Joshiको". */
const AFTER_LATIN = String.raw`(?=(?:${ENDINGS.latin})?(?![\p{Script=Latin}\p{Nd}]))`;
const INDIC_ENDING = new RegExp(`^(.{2,}?)(${ENDINGS.indic})$`, 'u');
const LATIN_ENDING = new RegExp(`^(.{3,}?)(${ENDINGS.latin})$`, 'iu');
const isIndic = (word: string) => /[\u0900-\u0d7f]/.test(word);
const EMAIL = String.raw`[^\s@<>(),;:"“”]+@[^\s@<>(),;:"“”]+\.[^\s@<>(),;:"“”]*[^\s@<>(),;:"“”.]`;
const LOGIN = String.raw`${NOT_BEFORE}[a-z]{3,12}-\d{4}${NOT_AFTER}`;
const ID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const EVERY_ID = new RegExp(ID, 'gi');
const MARK = /\[(?:name|group|login|email) \d+\]|(?<![\p{L}\p{Nd}-])id-\d+(?![\p{L}\p{Nd}])/gu;
const MARK_OR_WORD = /\[(?:name|group|login|email) \d+\]|(?<![\p{L}\p{Nd}-])id-\d+(?![\p{L}\p{Nd}])|[\p{L}\p{M}]+/gu;

/** What a batch is called besides its own name. It says nothing about which one is meant. */
const GENERIC = ['batch', 'class', 'group', 'बैच', 'बॅच', 'वर्ग', 'कक्षा', 'क्लास', 'ग्रुप', 'गट'];
/** Words in the names of centres and batches that people also use for something else. */
const COMMON = [...GENERIC, 'the', 'and', 'of', 'for', 'care', 'training', 'centre', 'center', 'institute', 'trainees'];

const exact = (text: string) => text.replace(/[\\^$.*+?()[\]{}|]/g, String.raw`\$&`).replace(/\s+/g, String.raw`\s+`);
const key = (text: string) => text.normalize('NFC').toLowerCase().replace(/\s+/g, ' ');
/** Marks that nobody sees, from phones and spreadsheets. The two joiners stay: Marathi needs them. */
const UNSEEN = /[\u00ad\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g;
const seen = (text: string) => text.normalize('NFC').replace(UNSEEN, '');
const tidy = (name: string) => seen(name).trim();
const wordsOf = (name: string) =>
  tidy(name)
    .split(/[\s.,()"“”'’-]+/)
    .filter((word) => word.length > 1 && /\p{L}/u.test(word));
const longestFirst = (a: string, b: string) => b.length - a.length;

/** Before an ending the last vowel of many names changes: कविता, कवितेला. This is the name that such a form belongs to. */
const nameBefore = (found: string) => found.replace(/े$/u, 'ा').replace(/e$/iu, 'a');

/** In an Indian script a longer word that begins with a name counts too, such as आशाला. */
function asWord(word: string): string {
  if (word.length < 3 || !/[\p{L}\p{M}]$/u.test(word)) return NOT_BEFORE + exact(word) + NOT_AFTER;
  const [stem, last] = [exact(word.slice(0, -1)), word.slice(-1)];
  if (isIndic(word)) return `${NOT_BEFORE}${stem}${last === 'ा' ? '[ाे]' : exact(last)}`;
  const changed = last === 'a' && word.length > 3 ? `|e(?=(?:${ENDINGS.latin})${NOT_AFTER})` : '';
  return `${NOT_BEFORE}${stem}(?:${exact(last)}${AFTER_LATIN}${changed})`;
}

export function createCover(known: PrivateWords): Cover {
  const marks = new Map<string, string>();
  const meanings = new Map<string, string>();
  const counts = new Map<Kind, number>();
  let typed: { people: readonly string[]; groups: readonly string[] } = { people: [], groups: [] };
  let made: { changes: number; pattern: RegExp; people: Map<string, string>; groups: Map<string, string> } | undefined;

  let start = known.starts();
  /** After somebody has left, no mark may open to what it stood for, on a shared phone least of all. */
  function forgetOld() {
    if (start === known.starts()) return;
    start = known.starts();
    for (const memory of [marks, meanings, counts]) memory.clear();
    typed = { people: [], groups: [] };
    made = undefined;
  }

  function markOf(kind: Kind, found: string): string {
    const about = `${kind} ${key(found)}`;
    const before = marks.get(about);
    if (before !== undefined) return before;
    const n = (counts.get(kind) ?? 0) + 1;
    counts.set(kind, n);
    const mark = kind === 'id' ? `id-${n}` : `[${kind} ${n}]`;
    marks.set(about, mark);
    meanings.set(mark, found);
    return mark;
  }

  /** Everything in one pass, so that a mark is never taken for a name. */
  function now() {
    forgetOld();
    const changes = known.changes();
    if (made?.changes === changes) return made;
    const people = new Map([...known.people, ...typed.people].flatMap(wordsOf).map((word) => [key(word), word]));
    const groups = new Map(
      [...known.groups, ...typed.groups]
        .map(tidy)
        .filter((name) => name.length > 1)
        .map((name) => [key(name), name]),
    );
    const some = (all: Map<string, string>) => [...all.values()].sort(longestFirst).map(asWord).join('|') || '(?!)';
    // "SHAKTI 0417", for a centre whose code is known. Without the code, "December 2026" would be one too.
    const codes = [...groups.values()].filter((name) => /^[A-Z]{3,12}$/.test(name));
    const login = [LOGIN, ...codes.map((code) => String.raw`${NOT_BEFORE}${code}\s?\d{4}${NOT_AFTER}`)].join('|');
    const pattern = new RegExp(`(${EMAIL})|(${ID})|(${login})|(${some(groups)})|(${some(people)})`, 'giu');
    made = { changes, pattern, people, groups };
    return made;
  }

  function cover(text: string): string {
    const { pattern, people, groups } = now();
    const covered = seen(text).replace(pattern, (found, email, id, login, group) => {
      if (email !== undefined) return markOf('email', found);
      if (id !== undefined) return markOf('id', found);
      if (login !== undefined) return markOf('login', found);
      if (group !== undefined) return markOf('group', groups.get(key(found)) ?? found);
      const word = people.get(key(found)) ?? people.get(key(nameBefore(found))) ?? found;
      // "Om" is a name, and "om" may be any word.
      return word.length === 2 && word !== found ? found : markOf('name', word);
    });
    // Phone numbers and the numbers of identity cards. They have no mark, because nobody needs them back.
    return masked(covered);
  }

  /** The page says "Asha", and somebody asks about आशा or Aasha. */
  function bySound(text: string, people: readonly string[]): string {
    return text.replace(MARK_OR_WORD, (found) => {
      if (!/^[\p{L}\p{M}]{2,}$/u.test(found)) return found;
      const script = isIndic(found);
      const [, name = found, ending = ''] = (script ? INDIC_ENDING : LATIN_ENDING).exec(found) ?? [];
      // In the same script short words sound alike too easily.
      const least = (word: string) => (isIndic(word) === script ? 4 : 3);
      const others = people.filter((word) => Math.min(word.length, found.length) >= least(word));
      const whole = others.find((word) => soundsLike(word, found));
      if (whole !== undefined) return markOf('name', whole);
      const part = ending && others.find((word) => soundsLike(word, name));
      return part ? markOf('name', part) + ending : found;
    });
  }

  function coverRequest(text: string): string {
    const { groups, people } = now();
    const owners = new Map<string, string[]>();
    for (const name of groups.values())
      for (const word of new Set(name.split(/[\s.,()"“”-]+/).map(key)))
        if (word && !COMMON.includes(word)) owners.set(word, [...(owners.get(word) ?? []), name]);
    let near = bySound(cover(text), [...people.values()]);
    const generic = GENERIC.map(exact).join('|');
    for (const [word, names] of owners) {
      const [only, other] = names;
      // Two fit: the words stay, and the model asks.
      if (only === undefined || other !== undefined) continue;
      // A number alone says too little: "3 people" is not Batch 3. Nor does a short word.
      const alone = /\p{L}/u.test(word) && word.length > 3;
      const about = `(?:${generic})`;
      const close = alone
        ? `(?:${about}\\s+)?${exact(word)}(?:\\s+${about})?`
        : `(?:${about}\\s+${exact(word)}|${exact(word)}\\s+${about})`;
      near = near.replace(new RegExp(`${NOT_BEFORE}(?<!\\[)${close}${NOT_AFTER}(?! \\d+\\])`, 'giu'), () =>
        markOf('group', only),
      );
    }
    return near;
  }

  function open(text: string): string {
    forgetOld();
    return text.replace(MARK, (mark) => meanings.get(mark) ?? mark);
  }
  return {
    typed: (names) => {
      forgetOld();
      typed = names;
      made = undefined;
    },
    cover,
    coverId: (id) => {
      forgetOld();
      return id.replace(EVERY_ID, (found) => markOf('id', found));
    },
    coverRequest,
    open,
  };
}
