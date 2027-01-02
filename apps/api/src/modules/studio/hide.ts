import type { ScenarioContent, Version } from '@caresim/contracts';
import { findWords, LIBRARY, wordsOf } from '@caresim/engine';

/** A manager gets everything of a version except its hidden facts (API 4.4). They neither write nor judge it. */

const LIBRARY_EVENTS: ReadonlySet<string> = new Set(Object.values(LIBRARY).flat());
/** Our own words and not the author's, whatever they mean. */
const FIXED = new Set(['auto', 'trust']);
const FIXED_FIELDS = new Set(['kind', 'group', 'visibility', 'judgedBy', 'flag', 'languages', 'general']);
const isId = (text: string) => /^[a-z][a-z0-9_]*$/.test(text);

type Words = ScenarioContent['text'][string];

function hiderFor(contents: readonly ScenarioContent[]) {
  const hidden = contents.flatMap(({ facts }) => facts).filter(({ visibility }) => visibility === 'hidden');
  // Both lists. An author may have thought of a word for the one and not for the other.
  const lists = hidden.flatMap(({ guardTerms, namedBy }) => [guardTerms, namedBy ?? {}]);
  const terms = lists.flatMap((list) => Object.values(list).flat().map(wordsOf));
  const isTold = (text: string) => {
    const said = wordsOf(text); // Once for all terms: cleaning takes far longer than looking.
    // A word that takes endings, such as "बायको*", gives away what begins with it.
    const stem = text.endsWith('*') ? said.join(' ') : '';
    if (stem && terms.some((term) => term.join(' ').startsWith(stem))) return true;
    return terms.some((term) => findWords(said, term) !== undefined);
  };
  const others = new Map<string, string>();

  /** An ID that is a hidden fact's own, or that gives one away. It gets a number, the same wherever it stands. */
  const id = (name: string): string => {
    if (FIXED.has(name) || LIBRARY_EVENTS.has(name)) return name;
    const known = others.get(name);
    if (known) return known;
    if (!hidden.some((fact) => name.includes(fact.id)) && !isTold(name.replaceAll('_', ' '))) return name;
    const other = `hidden_${others.size + 1}`;
    others.set(name, other);
    return other;
  };
  const ids = (value: unknown, field = ''): unknown => {
    if (typeof value === 'string') return !FIXED_FIELDS.has(field) && isId(value) ? id(value) : value;
    if (Array.isArray(value)) return value.map((one) => ids(one, field));
    if (typeof value !== 'object' || value === null) return value;
    return Object.fromEntries(Object.entries(value).map(([name, inner]) => [name, ids(inner, name)]));
  };
  /** Lines that hold a guard term are left out, in every language, whatever language the term is in. */
  const lines = (value: unknown): unknown => {
    if (typeof value === 'string') return isTold(value) ? undefined : value;
    if (Array.isArray(value)) return value.map(lines).filter((one) => one !== undefined);
    if (typeof value !== 'object' || value === null) return value;
    const left = Object.entries(value).flatMap(([name, inner]) => {
      const line = lines(inner);
      return line === undefined ? [] : [[name, line]];
    });
    return Object.fromEntries(left);
  };
  const words = (given: Words): Words => {
    const facts = Object.entries(given.facts ?? {}).filter(([name]) => !hidden.some((fact) => fact.id === name));
    const left = lines({ ...given, facts: Object.fromEntries(facts) }) as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(left).map(([part, value]) => [
        part,
        typeof value === 'object' && value !== null && part !== 'rubric'
          ? Object.fromEntries(Object.entries(value).map(([name, inner]) => [id(name), inner]))
          : value,
      ]),
    );
  };
  /** That a written answer waits for a secret, or is over once it is told, says something about the secret (INV-01). */
  const isAboutASecret = ({ needs, lacks }: NonNullable<ScenarioContent['answers']>[number]) =>
    hidden.some(({ id }) => id === needs || id === lacks);
  const content = ({ text, facts, answers, ...rest }: ScenarioContent): ScenarioContent => {
    const open = answers?.filter((one) => !isAboutASecret(one));
    const isOpen = ([name]: [string, unknown]) => open?.some((one) => one.id === name);
    const withoutThose = ({ answers: written, ...given }: Words): Words => ({
      ...given,
      ...(written ? { answers: Object.fromEntries(Object.entries(written).filter(isOpen)) } : {}),
    });
    return {
      ...(ids({ ...rest, ...(open ? { answers: open } : {}) }) as Omit<ScenarioContent, 'text' | 'facts'>),
      facts: facts.filter(({ visibility }) => visibility !== 'hidden'),
      text: Object.fromEntries(Object.entries(text).map(([language, given]) => [language, words(withoutThose(given))])),
    };
  };
  return { hidden, isTold, id, content };
}

/** Several versions of one scenario. What is hidden in one of them is hidden in all, and has the same number in all. */
export const contentsWithoutHiddenFacts = (contents: readonly ScenarioContent[]): ScenarioContent[] =>
  contents.map(hiderFor(contents).content);

/** Whether a text, such as a reason, gives a hidden fact away. Managers read the log too. */
export const givesAway = (content: ScenarioContent, text: string): boolean => hiderFor([content]).isTold(text);

export function withoutHiddenFacts(version: Version): Version {
  const { content, findings, decisions, note, pausedBecause, ...others } = version;
  const { hidden, isTold, id, content: hide } = hiderFor([content]);
  if (hidden.length === 0) return version;
  return {
    ...others,
    ...(note && !isTold(note) ? { note } : {}),
    ...(pausedBecause && !isTold(pausedBecause) ? { pausedBecause } : {}),
    content: hide(content),
    findings: findings.map(({ place, path, ...one }) => ({
      ...one,
      place: place.replace(/[a-z][a-z0-9_]*/g, id),
      ...(path ? { path: path.map(id) } : {}),
    })),
    // The reason is always there, so it is emptied.
    decisions: decisions.map((one) => (isTold(one.reason) ? { ...one, reason: '' } : one)),
  };
}
