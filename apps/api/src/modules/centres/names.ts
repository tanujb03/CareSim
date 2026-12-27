import { nameKey } from '@caresim/contracts';

// It is also used in the browser, so it lives in packages/contracts.
export { nameKey };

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
