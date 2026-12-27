import { nameKey, soundsLike } from '@caresim/contracts';
import { loadMessages } from '@caresim/lang';
import type { Db } from 'mongodb';
import { scoped } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import type { Session } from '../../http/session.ts';

// "AI providers receive no names" (SDD 18). The browser puts marks in place of every name it has seen. Somebody may also
// ask about a person who is on no page yet: only the server can know that this is a name.

/** What stands for what the person typed. It goes back to nobody but them. */
export type Hidden = Readonly<Record<string, string>>;

const WORD = /\[[^\]]*\]|[\p{L}\p{M}]+/gu;
const OWN_MARK = /\[person \d+\]/g;
/** Written right behind a name in Marathi and Hindi. */
const ENDING =
  /^(.{2,}?)(च्या|साठी|कडे|ताई|बाई|जी|चा|ची|चे|ला|ना|ने|नी|शी|को|का|की|के|से|la|ne|ko|ka|ki|ke|cha|chi|che|tai|bai|ji)$/iu;

let ordinary: Promise<ReadonlySet<string>> | undefined;
/** Words of the app itself, such as "more", which is also a name. In small letters they are taken for the word. */
function ordinaryWords(): Promise<ReadonlySet<string>> {
  ordinary ??= loadMessages('en').then((messages) => new Set(JSON.stringify(messages).match(/[a-z]{2,}/g) ?? []));
  return ordinary;
}

export function createNames(db: Db) {
  const scopes = createScopes(db);
  const memberships = scoped(db, 'memberships');

  /** Puts "[person 1]" in place of each word that is a name of somebody in the caller's centre (INV-09). */
  async function hide(caller: Session, text: string, before: Hidden = {}): Promise<{ text: string; hidden: Hidden }> {
    if (caller.centreId === undefined) return { text, hidden: before };
    const common = await ordinaryWords();
    // With and without an ending: आशाला is about आशा.
    const forms = (word: string) => [word, ENDING.exec(word)?.[1]].filter((one) => one !== undefined);
    const words = [...new Set(text.normalize('NFC').match(WORD) ?? [])].filter(
      (word) => word.length > 1 && !word.startsWith('[') && !common.has(word),
    );
    const keys = [...new Set(words.flatMap(forms).map(nameKey))].filter(Boolean);
    if (keys.length === 0) return { text, hidden: before };
    const isKey = new RegExp(`(^| )(${keys.map((key) => key.replace(/[^\p{L}\p{N}]/gu, '')).join('|')})( |$)`);
    const found = await memberships.list(scopes.centre(caller), { nameKey: isKey });
    const names = [...new Set(found.flatMap(({ name }) => name.split(/[\s.,'’-]+/)))].filter((one) => one.length > 1);

    const hidden: Record<string, string> = { ...before };
    const markOf = (word: string) => {
      const known = Object.entries(hidden).find(([, one]) => soundsLike(one, word))?.[0];
      const mark = known ?? `[person ${Object.keys(hidden).length + 1}]`;
      hidden[mark] ??= word;
      return mark;
    };
    const covered = text.normalize('NFC').replace(WORD, (word) => {
      if (!words.includes(word)) return word;
      const name = forms(word).find((form) => names.some((one) => soundsLike(one, form)));
      return name === undefined ? word : markOf(name) + word.slice(name.length);
    });
    return { text: covered, hidden };
  }
  return { hide };
}

export const open = (text: string, hidden: Hidden): string => text.replace(OWN_MARK, (mark) => hidden[mark] ?? mark);
/** The same for every text in an answer. */
export function openAll<T>(value: T, hidden: Hidden): T {
  if (typeof value === 'string') return open(value, hidden) as T;
  if (Array.isArray(value)) return value.map((one) => openAll(one, hidden)) as T;
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, openAll(one, hidden)])) as T;
}
