import type { CheckReport, ScenarioContent } from '@caresim/contracts';
import { GROUPS, type Group, isMissing, type Line, linesOf } from './lines.ts';
import { replay } from './watch.ts';

export type Finding = CheckReport['findings'][number];
/** The page that mends it, and the place there: the parts of the scenario's own format, joined with dots. */
export type Fix = { readonly page: 'people' | 'words' | 'goals'; readonly at: string };
type Values = { readonly [name: string]: string | number };
/** "says" is the sentence in the pack, under "studio.found". */
export type Explained = { readonly says: Says; readonly values: Values; readonly fix?: Fix | undefined };
export type Says =
  | 'answerLost'
  | (typeof BY_CODE)[keyof typeof BY_CODE]
  | ('idTellsAll' | 'missingLines' | 'notApproved' | 'repeatTrust' | 'twice')
  | ('noGoal' | 'nobody' | 'fewEndings' | 'noFigure' | 'noCue' | 'noRoom');
/** How the page says what is not written in the scenario itself. */
export type Named = {
  readonly event: (id: string) => string;
  readonly line: (line: Line) => string;
  readonly language: (code: string) => string;
  /** What somebody is like: the whole of it would be too long to name it by. */
  readonly persona: (id: string) => string;
  readonly list: (names: readonly string[]) => string;
};

const BY_CODE = {
  TOO_COMPLEX: 'tooComplex',
  'CHK-01': 'neverReached',
  'CHK-02': 'stuck',
  'CHK-03': 'neverOpens',
  'CHK-04': 'clash',
  'CHK-05': 'neverSettles',
  'CHK-06': 'noGoodWay',
  'CHK-07': 'unsafeWins',
  'CHK-08': 'noProof',
  'CHK-09': 'helpForNothing',
  'CHK-10': 'noLine',
  'CHK-11': 'tooEarly',
  'CHK-12': 'neverRuns',
  'CHK-13': 'farAway',
  'CHK-14': 'mistakePays',
  'CHK-15': 'missingLines',
  'CHK-16': 'tooEasy',
  'CHK-17': 'repeatWins',
  'CHK-18': 'mainEnding',
  'CHK-19': 'noBetter',
  'CHK-20': 'lost',
  'CHK-21': 'endingNeverReached',
  'CHK-22': 'noGuard',
  'CHK-23': 'betterNotHere',
  'CHK-24': 'stranger',
} as const;
const isKnown = (code: string): code is keyof typeof BY_CODE => Object.hasOwn(BY_CODE, code);

const plain = (id: string) => id.replaceAll('_', ' ');
/** Every line of the page Words, in the order in which that page has them. */
const allLines = (content: ScenarioContent): Line[] => GROUPS.flatMap((group) => linesOf(content, group));
/** What is not written yet in one language, though a visit needs it. */
export const missingIn = (content: ScenarioContent, language: string) =>
  allLines(content).filter((line) => isMissing(content, language, line));
const lineAt = (content: ScenarioContent, path: string) =>
  allLines(content).find((line) => line.path.join('.') === path);
/** Which part of the page Words has this line. */
export const groupAt = (content: ScenarioContent, path: string): Group | undefined =>
  GROUPS.find((group) => linesOf(content, group).some((line) => line.path.join('.') === path));

/** The same fault in several languages is one thing to mend. "languages": all of them, if the place names one. */
export type Fault = Finding & { readonly languages: readonly string[] };
/** The place without its language, and the language: "text.mr.title" or "facts.why.guardTerms.mr". */
function apart({ code, place }: Finding): [string, string[]] {
  const [part, language, ...rest] = place.split('.');
  if (part === 'text' && language && code !== 'CHK-15') return [[code, part, ...rest].join('.'), [language]];
  const [all, before, of] = /^(.*\.guardTerms)\.(.+)$/.exec(place) ?? [];
  return all && before && of ? [`${code}.${before}`, [of]] : [`${code}.${place}`, []];
}

/**
 * What is worth showing. While a draft is written, it is no news that nobody has approved a language yet, nor
 * while a reviewer decides on it. Then it is shown only if something in it is missing.
 */
export function worthShowing(content: ScenarioContent, findings: readonly Finding[], isUndecided: boolean): Fault[] {
  const faults = new Map<string, Fault>();
  for (const one of findings) {
    const [, of = ''] = one.place.split('.');
    if (one.code === 'CHK-15' && isUndecided && missingIn(content, of).length === 0) continue;
    const [key, languages] = apart(one);
    const first = faults.get(key);
    faults.set(key, first ? { ...first, languages: [...first.languages, ...languages] } : { ...one, languages });
  }
  return [...faults.values()];
}

/** Says one finding in plain words, and where it can be mended. No "fix": only the map can, by its stages and rules. */
export function explain(content: ScenarioContent, fault: Fault, named: Named): Explained {
  const { code, place, path = [], languages } = fault;
  if (!isKnown(code)) throw new Error(`Nobody has written a sentence for ${code}`);
  const says = BY_CODE[code];
  const { en } = content.text;
  const places = place.split(', ').map((one) => one.split('.'));
  const [[part = '', id = '', ...rest] = []] = places;
  const stage = (of: string) => en?.stages?.[of]?.name ?? plain(of);
  const ending = (of: string) => en?.endings?.[of]?.name ?? plain(of);
  const fact = (of: string) => en?.facts?.[of]?.fact ?? plain(of);
  const language = named.list(languages.map(named.language));
  const rules = named.list(places.map(([, rule = '']) => plain(rule)));

  switch (says) {
    case 'neverReached':
    case 'stuck':
      return { says, values: { name: stage(id) } };
    case 'neverOpens':
      return { says, values: { name: fact(id) }, fix: { page: 'people', at: `facts.${id}.opens` } };
    case 'noGuard':
      return {
        ...{ says, values: { name: fact(id), language } },
        fix: { page: 'people', at: place },
      };
    case 'clash':
    case 'neverSettles':
      return { says, values: { names: rules } };
    case 'neverRuns':
      return { says, values: { name: plain(id) }, fix: wayOf(content, id) };
    case 'unsafeWins':
    case 'tooEasy':
    case 'endingNeverReached':
      return { says, values: { name: ending(id) } };
    case 'farAway':
      return { says, values: { name: ending(id), count: path.length } };
    case 'noProof':
      // The page knows the words of the goal, and the scenario only its ID.
      return { says, values: { name: id }, fix: { page: 'goals', at: place } };
    case 'noLine':
      return {
        ...{ says, values: { language, count: languages.length, name: stage(rest[1] ?? '') } },
        fix: { page: 'words', at: place },
      };
    case 'tooEarly':
      return part === 'text'
        ? early(content, place, language, named)
        : { says: 'idTellsAll', values: { name: rest[0] ?? id } };
    case 'mistakePays':
    case 'noBetter':
    case 'betterNotHere':
      return { says, values: { event: named.event(id) } };
    case 'missingLines': {
      const missing = missingIn(content, id);
      const [first] = missing;
      if (!first) return { says: 'notApproved', values: { language: named.language(id) } };
      return {
        ...{ says, values: { language: named.language(id), count: missing.length, name: named.line(first) } },
        fix: { page: 'words', at: `text.${id}.${first.path.join('.')}` },
      };
    }
    case 'repeatWins': {
      const end = replay(content, path)?.at(-1)?.ending;
      const values = { event: named.event(id), count: path.length };
      return end === undefined ? { says: 'repeatTrust', values } : { says, values: { ...values, name: ending(end) } };
    }
    case 'mainEnding':
      return { says, values: { count: content.endings.filter(({ main }) => main).length } };
    case 'stranger':
      return { says, values: { answer: plain(rest[1] ?? '') } };
    case 'lost': {
      const name = places[1]?.[1];
      if (part === 'answers' && name !== undefined) return { says: 'answerLost', values: { answer: plain(id), name } };
      return name === undefined
        ? { says: 'twice', values: { name: id } }
        : { says, values: { rule: plain(id), name }, fix: wayOf(content, id) };
    }
    default:
      return { says, values: {} };
  }
}

/** A rule that brings a secret out is written beside that secret. Any other rule stands on the map. */
function wayOf({ rules }: ScenarioContent, id: string): Fix | undefined {
  const effects = rules.find((rule) => rule.id === id)?.do ?? [];
  const [fact] = effects.flatMap((one) => ('unlock' in one ? [one.unlock] : []));
  return fact === undefined ? undefined : { page: 'people', at: `facts.${fact}.opens` };
}

/** Words with a secret in them. Most are on the page Words. Two kinds are written beside the people. */
function early(content: ScenarioContent, place: string, language: string, named: Named): Explained {
  const [, , ...path] = place.split('.');
  const [part, id = '', field] = path;
  const { en } = content.text;
  const line = lineAt(content, path.join('.'));
  if (line) {
    return { says: 'tooEarly', values: { name: named.line(line), language }, fix: { page: 'words', at: place } };
  }
  const people: Fix = { page: 'people', at: path.join('.') };
  if (part === 'characters' && field === 'persona')
    return { says: 'tooEarly', values: { name: named.persona(id), language }, fix: people };
  if (part === 'facts') {
    const { tell, fact } = en?.facts?.[id] ?? {};
    return { says: 'tooEarly', values: { name: (field === 'tell' ? tell : fact) ?? plain(id), language }, fix: people };
  }
  const { direction } = en?.stages?.[id] ?? {};
  const { meaning } = en?.events?.[id] ?? {};
  return { says: 'tooEarly', values: { name: direction ?? meaning ?? plain(id), language } };
}

/** What has to be there before anybody judges it. The API asks for the same, and answers with VALIDATION_FAILED. */
export function gapsIn(content: ScenarioContent): Explained[] {
  const { meta, criteria, characters, stages, endings, text } = content;
  const gaps: Explained[] = [];
  if (criteria.length === 0) gaps.push({ says: 'noGoal', values: {}, fix: { page: 'goals', at: '' } });
  if (characters.length === 0) gaps.push({ says: 'nobody', values: {}, fix: { page: 'people', at: '' } });
  for (const { id, figure } of characters) {
    if (figure === undefined) {
      const name = text.en?.characters?.[id]?.name ?? plain(id);
      gaps.push({ says: 'noFigure', values: { name }, fix: { page: 'people', at: `characters.${id}.figure` } });
    }
  }
  if (endings.length < 2) gaps.push({ says: 'fewEndings', values: { count: endings.length } });
  for (const { id, cue } of stages) {
    if (cue === undefined) gaps.push({ says: 'noCue', values: { name: text.en?.stages?.[id]?.name ?? plain(id) } });
  }
  if (meta.setting === undefined) gaps.push({ says: 'noRoom', values: {} });
  return gaps;
}

/** The languages that a reviewer has read, for the checker, as one text: a list would be a new one each time. */
export const approvedIn = (languages: readonly { language: string; approved: boolean }[]): string =>
  languages
    .filter(({ approved }) => approved)
    .map(({ language }) => language)
    .join(' ');
