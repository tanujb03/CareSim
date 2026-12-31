// AI services may get no names, IDs or centre details (SDD 18). Here the page remembers, from the first answer of the API
// on, which words are such names. cover.ts then keeps them back. Every page loads this file, so it only remembers.

/** People, whose names are kept back word by word, and what belongs to a centre, which is kept back as a whole. */
export interface PrivateWords {
  readonly people: ReadonlySet<string>;
  readonly groups: ReadonlySet<string>;
  /** Goes up whenever something changes. */
  readonly changes: () => number;
  /** Takes every name out of an answer of the API, however deep. */
  learn(answer: unknown): void;
  add(kind: 'people' | 'groups', name: string): void;
  /** Somebody else is here now, or the same person in another centre. No mark that was given out opens any more. */
  startAnew(): void;
  /** Somebody has left. The names go too. */
  forget(): void;
  /** Goes up with each new start. */
  readonly starts: () => number;
  onNewStart(listener: () => void): () => void;
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

/** What has a name and is no person. Whatever is not known here counts as a person, which keeps back more. */
const isGroup = (thing: Record<string, unknown>, place: string): boolean =>
  place === 'batches' || 'framework' in thing || 'frameworkId' in thing || 'keepMonths' in thing;

export function createPrivateWords(): PrivateWords {
  const words = { people: new Set<string>(), groups: new Set<string>() };
  let changes = 0;
  let starts = 0;
  const listeners = new Set<() => void>();
  const startAnew = () => {
    starts += 1;
    for (const listener of listeners) listener();
  };
  const add: PrivateWords['add'] = (kind, given) => {
    const name = given.trim().normalize('NFC');
    if (!name || words[kind].has(name)) return;
    words[kind].add(name);
    changes += 1;
  };

  function walk(value: unknown, place: string, inGroup: boolean): void {
    if (place === 'scenarios') return; // Their titles say nothing about anybody.
    // Who can read a visit: a list of names, and nothing else.
    if (place === 'trainers' && typeof value === 'string') add('people', value);
    else if (Array.isArray(value)) for (const one of value) walk(one, place, inGroup);
    else if (isObject(value)) {
      const group = inGroup || isGroup(value, place);
      // The log says what an entry is about beside the entry itself: { target: { kind: 'batch' }, before, after }.
      const about = isObject(value.target) && ['batch', 'centre'].includes(String(value.target.kind));
      for (const [name, inner] of Object.entries(value)) {
        if (typeof inner !== 'string') walk(inner, name, about && (name === 'before' || name === 'after'));
        else if (name === 'name') add(group ? 'groups' : 'people', inner);
        else if (name === 'centre') add('groups', inner);
        // The code of the centre is in every sign-in ID: SHAKTI-0417.
        else if (name === 'login') add('groups', /^([A-Z]{3,12})-\d{4}$/.exec(inner)?.[1] ?? '');
        else if (name === 'code' && 'keepMonths' in value) add('groups', inner);
      }
    }
  }
  return {
    ...words,
    changes: () => changes,
    learn: (answer) => walk(answer, '', false),
    add,
    forget: () => {
      words.people.clear();
      words.groups.clear();
      changes += 1;
      startAnew();
    },
    startAnew,
    starts: () => starts,
    onNewStart: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
