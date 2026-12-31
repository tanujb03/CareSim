import type { ScenarioContent } from '@caresim/contracts';

/** Where something stands. In a list of things with IDs, a step is the ID and not the number, so it stays true. */
export type Path = readonly string[];
/** One thing that two people changed, each to something else. Nothing: it is not there any more. */
export type Clash = { readonly path: Path; readonly theirs: unknown; readonly yours: unknown };

type Fields = Readonly<Record<string, unknown>>;
const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
/**
 * The order in which the fields of a thing were written down says nothing, and the API may give them in another one. Nor
 * does it in a list of words, such as languages.
 */
const plain = (value: unknown): string | undefined =>
  JSON.stringify(value, (_, one: unknown) => {
    if (isFields(one)) return Object.fromEntries(Object.entries(one).sort(([a], [b]) => (a < b ? -1 : 1)));
    return Array.isArray(one) && one.every((it) => typeof it === 'string') ? [...one].sort() : one;
  });
export const same = (a: unknown, b: unknown): boolean => a === b || plain(a) === plain(b);
/** What names a thing in the lists of a scenario. */
const nameOf = (value: unknown): string | undefined => {
  if (!isFields(value)) return undefined;
  const name = value.id ?? value.criterionId ?? value.event;
  return typeof name === 'string' ? name : undefined;
};

/** A list of named things as fields, and how to make it a list again. Any other list is one value. */
function asFields(value: unknown): Fields | undefined {
  if (isFields(value)) return value;
  if (!Array.isArray(value)) return undefined;
  const names = value.map(nameOf);
  if (names.includes(undefined) || new Set(names).size < names.length) return undefined;
  return Object.fromEntries(value.map((one, i) => [names[i], one]));
}
const like = (example: unknown, fields: Fields): unknown => (Array.isArray(example) ? Object.values(fields) : fields);
const without = (fields: Fields, step: string): Fields =>
  Object.fromEntries(Object.entries(fields).filter(([name]) => name !== step));

/** The same with one thing changed. Nothing takes it away. Whatever is not on the way there stays the same object. */
export function put<T>(whole: T, [step, ...rest]: Path, value: unknown): T {
  if (step === undefined) return value as T;
  const fields = asFields(whole) ?? {};
  // A thing that has gone from its list does not come back as a part of itself.
  if (Array.isArray(whole) && rest.length > 0 && fields[step] === undefined) return whole;
  const inner = rest.length > 0 ? put(fields[step], rest, value) : value;
  // Nothing to take away, so nothing empty is left behind either.
  if (inner === undefined && fields[step] === undefined) return whole;
  const next = inner === undefined ? without(fields, step) : { ...fields, [step]: inner };
  return like(whole, next) as T;
}
export const pick = (whole: unknown, path: Path): unknown =>
  path.reduce((now: unknown, step) => asFields(now)?.[step], whole);

/**
 * Puts what one person wrote on top of what somebody else saved meanwhile. Whatever only one of them changed is taken
 * from that one. If both changed the same thing, what stood on this page stays for now, and the two are named, so that
 * nothing goes silently.
 */
export function meet(base: ScenarioContent, yours: ScenarioContent, theirs: ScenarioContent) {
  const clashes: Clash[] = [];
  const walk = (before: unknown, mine: unknown, other: unknown, path: Path): unknown => {
    if (same(mine, before)) return other;
    if (same(other, before) || same(mine, other)) return mine;
    const [a, b, c] = [asFields(before) ?? {}, asFields(mine), asFields(other)];
    if (!b || !c) {
      clashes.push({ path, theirs: other, yours: mine });
      return mine;
    }
    const names = [...new Set([...Object.keys(c), ...Object.keys(b)])];
    const both = names.map((name) => [name, walk(a[name], b[name], c[name], [...path, name])] as const);
    return like(mine, Object.fromEntries(both.filter(([, value]) => value !== undefined)));
  };
  return { content: walk(base, yours, theirs, []) as ScenarioContent, clashes };
}
