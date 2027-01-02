import type { ScenarioContent } from '@caresim/contracts';
import { changeWords, fillIn, type Language, nameOfLanguage } from '@caresim/lang';

type Words = ScenarioContent['text'][string];
type Rule = ScenarioContent['rules'][number];
type Condition = NonNullable<Rule['when']>[number];
type Effect = Rule['do'][number];
type Item = { readonly id: string } & Readonly<Record<string, unknown>>;

const LISTS = ['characters', 'facts', 'vars', 'stages', 'events', 'endings', 'hints', 'answers'] as const;
type List = (typeof LISTS)[number];
/** Where the wording of each kind of thing is. A number has none. */
const TEXT_OF = ['characters', 'facts', 'stages', 'events', 'endings', 'answers'] as const;
/** One line for each thing, and the kind of thing that it is about. */
const LINES = [
  ['because', 'rules'],
  ['rubric', 'criteria'],
  ['perception', 'events'],
  ['hints', 'hints'],
] as const;

const isSame = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const namesIn = (...objects: (object | undefined)[]) => [...new Set(objects.flatMap((one) => Object.keys(one ?? {})))];

/**
 * What is different in a version since an older one, one sentence for each difference (API 4.4). Names and lines are
 * those of the newer version, and of the older one for what is gone. `goals`: the wording of each goal, by its ID.
 */
export function changesBetween(
  before: ScenarioContent,
  after: ScenarioContent,
  goals: ReadonlyMap<string, string>,
  reader: Language,
): string[] {
  const { words, mark } = changeWords(reader);
  const { kinds, parts, rule: ofRule, flags } = words;
  const quoted = (text: string) => fillIn(words.quoted, { text });
  const found: string[] = [];
  const tell = (sentence: string, values: Record<string, string>) => {
    // A wording that ends with its own full stop needs no second one.
    const line = fillIn(sentence, values).replaceAll(/([.!?…।]”)\. /g, '$1 ');
    found.push(mark + line.charAt(0).toUpperCase() + line.slice(1));
  };

  /** What people call a thing. Without a wording its ID has to do, as words. */
  function nameOf(kind: List | 'criteria', id: string): string {
    if (kind === 'criteria') return goals.get(id) ?? id;
    for (const { text } of [after, before]) {
      const own: Words = text.en ?? {};
      const name =
        kind === 'facts'
          ? own.facts?.[id]?.fact
          : kind === 'hints'
            ? own.hints?.[id]
            : kind === 'vars' || kind === 'answers'
              ? undefined
              : own[kind]?.[id]?.name;
      if (name !== undefined) return name;
    }
    return id.replaceAll('_', ' ');
  }
  const called = (kind: List | 'criteria', id: string) =>
    fillIn(words.named, { kind: kinds[kind], name: nameOf(kind, id) });
  const listed = (list: readonly string[]): string => {
    const [last = words.nothing, ...others] = list.toReversed();
    return others.length === 0 ? last : fillIn(words.and, { first: others.reverse().join(', '), last });
  };

  /** A value as people say it. `field` tells whose name an ID stands for. */
  function said(value: unknown, field: string): string {
    if (value === undefined || value === null) return words.nothing;
    if (typeof value === 'boolean') return value ? words.yes : words.no;
    if (Array.isArray(value)) return listed(value.map((one) => said(one, field)));
    if (typeof value === 'object')
      return listed(Object.entries(value).map(([name, inner]) => `${nameOfLanguage(name)}: ${said(inner, field)}`));
    const text = String(value);
    if (field === 'languages') return nameOfLanguage(text);
    if (field === 'shownBy' || field === 'better' || field === 'to' || field === 'not')
      return quoted(nameOf('events', text));
    if (field === 'needs' || field === 'lacks') return quoted(nameOf('facts', text));
    if (field === 'ending') return quoted(nameOf('endings', text));
    if (field === 'stage' || field === 'stages') return quoted(nameOf('stages', text));
    if (field === 'character') return quoted(nameOf('characters', text));
    return typeof value === 'number' ? text : text.replaceAll('_', ' ');
  }

  const condition = (one: Condition): string => {
    if ('stage' in one) return fillIn(ofRule.stage, { name: quoted(nameOf('stages', one.stage)) });
    if ('atLeast' in one) return fillIn(ofRule.atLeast, { name: nameOf('vars', one.var), n: one.atLeast });
    if ('atMost' in one) return fillIn(ofRule.atMost, { name: nameOf('vars', one.var), n: one.atMost });
    if ('has' in one) return fillIn(ofRule.has, { name: quoted(nameOf('facts', one.has)) });
    if ('lacks' in one) return fillIn(ofRule.lacks, { name: quoted(nameOf('facts', one.lacks)) });
    if ('names' in one) return fillIn(ofRule.names, { name: quoted(nameOf('facts', one.names)) });
    return fillIn(one.is ? ofRule.flagged : ofRule.notFlagged, { name: flags[one.flag] });
  };
  const effect = (one: Effect): string => {
    if ('add' in one) {
      const { ceiling, floor } = one;
      const how = one.by < 0 ? ofRule.down : ofRule.up;
      return [
        fillIn(how, { name: nameOf('vars', one.add), n: Math.abs(one.by) }),
        ceiling === undefined ? '' : fillIn(ofRule.ceiling, { n: ceiling }),
        floor === undefined ? '' : fillIn(ofRule.floor, { n: floor }),
      ].join('');
    }
    if ('set' in one) return fillIn(ofRule.set, { name: nameOf('vars', one.set), n: one.to });
    if ('unlock' in one) return fillIn(ofRule.unlock, { name: quoted(nameOf('facts', one.unlock)) });
    if ('goTo' in one) return fillIn(ofRule.goTo, { name: quoted(nameOf('stages', one.goTo)) });
    if ('end' in one) return fillIn(ofRule.end, { name: quoted(nameOf('endings', one.end)) });
    return fillIn(ofRule.flag, { name: flags[one.flag] });
  };
  const sentenceOf = ({ on, when = [], do: effects, once, priority, answeredBy }: Rule): string =>
    [
      on === 'auto' ? ofRule.always : fillIn(ofRule.when, { event: quoted(nameOf('events', on)) }),
      when.length === 0 ? '' : fillIn(ofRule.if, { conditions: listed(when.map(condition)) }),
      fillIn(ofRule.does, { effects: listed(effects.map(effect)) }),
      answeredBy ? fillIn(ofRule.answered, { name: quoted(nameOf('characters', answeredBy)) }) : '',
      once ? ofRule.once : '',
      priority ? fillIn(ofRule.priority, { n: priority }) : '',
    ].join('');

  const compare = (what: string, was: string | undefined, is: string | undefined) => {
    if (was === is) return;
    if (was === undefined) tell(words.isNew, { what, after: is ?? '' });
    else if (is === undefined) tell(words.isGone, { what, before: was });
    else tell(words.isOther, { what, after: is, before: was });
  };
  const partName = (part: string): string => Reflect.get(parts, part) ?? part;
  const partOf = (part: string, what: string) => fillIn(words.partOf, { part: partName(part), what });
  /** Every part of two things that are both there. */
  const compareParts = (was: object, is: object, place: (part: string) => string) => {
    for (const part of namesIn(was, is)) {
      const [old, now] = [Reflect.get(was, part), Reflect.get(is, part)];
      if (part === 'id' || isSame(old, now)) continue;
      if (part === 'nudge') {
        const [from, to] = [old ?? {}, now ?? {}];
        for (const name of namesIn(from, to)) {
          const [a, b] = [Reflect.get(from, name), Reflect.get(to, name)];
          const label = name === 'cue' ? 'nudge' : name;
          if (!isSame(a, b)) tell(words.isOther, { what: place(label), after: said(b, name), before: said(a, name) });
        }
      } else tell(words.isOther, { what: place(part), after: said(now, part), before: said(old, part) });
    }
  };

  compareParts(before.meta, after.meta, partName);

  for (const { id } of [
    ...after.criteria,
    ...before.criteria.filter((old) => !after.criteria.some(({ id }) => id === old.id)),
  ]) {
    const [was, is] = [before, after].map(({ criteria, rubric }) => {
      const goal = criteria.find((one) => one.id === id);
      const { criterionId: _, ...judged } = rubric.find((one) => one.criterionId === id) ?? {};
      return goal && { ...goal, ...judged };
    });
    if (!was || !is)
      compare(kinds.criteria, was && quoted(nameOf('criteria', id)), is && quoted(nameOf('criteria', id)));
    else compareParts(was, is, (part) => partOf(part, called('criteria', id)));
  }

  for (const list of LISTS) {
    const [old, now]: (readonly Item[])[] = [before[list] ?? [], after[list] ?? []];
    for (const { id } of now ?? []) {
      const was = old?.find((one) => one.id === id);
      const is = now?.find((one) => one.id === id);
      if (!was) compare(kinds[list], undefined, quoted(nameOf(list, id)));
      else if (is) compareParts(was, is, (part) => partOf(part, called(list, id)));
    }
    for (const { id } of old ?? [])
      if (!now?.some((one) => one.id === id)) compare(kinds[list], quoted(nameOf(list, id)), undefined);
  }
  const [first, start] = [before.stages[0], after.stages[0]];
  if (first && start && first.id !== start.id)
    tell(words.startsIn, { after: quoted(nameOf('stages', start.id)), before: quoted(nameOf('stages', first.id)) });

  for (const { event } of [...after.perception, ...before.perception]) {
    const [was, is] = [before, after].map(({ perception }) => perception.find((one) => one.event === event)?.feels);
    if (was !== is)
      tell(words.isOther, {
        what: partOf('feels', called('events', event)),
        after: said(is, 'feels'),
        before: said(was, 'feels'),
      });
  }

  const [oldRules, newRules] = [before, after].map(({ rules }) => new Map(rules.map((one) => [one.id, one])));
  for (const id of [...(newRules?.keys() ?? []), ...(oldRules?.keys() ?? [])]) {
    const [was, is] = [oldRules?.get(id), newRules?.get(id)];
    if (!isSame(was, is)) compare(kinds.rules, was && sentenceOf(was), is && sentenceOf(is));
  }

  for (const language of namesIn(after.text, before.text)) {
    const [was, is] = [before.text[language] ?? {}, after.text[language] ?? {}];
    const inIt = (what: string) => fillIn(words.inLanguage, { what, language: nameOfLanguage(language) });
    const lines = (value: string | readonly string[] | undefined) =>
      value === undefined ? undefined : typeof value === 'string' ? quoted(value) : listed(value.map(quoted));
    for (const part of ['title', 'briefing', 'contentNote'] as const)
      compare(inIt(parts[part]), lines(was[part]), lines(is[part]));
    for (const kind of TEXT_OF)
      for (const id of namesIn(is[kind], was[kind])) {
        const [old, now]: (Record<string, string | string[] | undefined> | undefined)[] = [
          was[kind]?.[id],
          is[kind]?.[id],
        ];
        for (const part of namesIn(now, old))
          compare(inIt(partOf(part, called(kind, id))), lines(old?.[part]), lines(now?.[part]));
      }
    for (const [part, kind] of LINES)
      for (const id of namesIn(is[part], was[part])) {
        const name = id.replaceAll('_', ' ');
        const what = kind === 'rules' ? fillIn(words.named, { kind: kinds.rules, name }) : called(kind, id);
        compare(inIt(partOf(part, what)), lines(was[part]?.[id]), lines(is[part]?.[id]));
      }
  }
  return [...new Set(found)];
}
