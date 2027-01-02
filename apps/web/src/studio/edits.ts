import type { Condition, Rule, ScenarioContent } from '@caresim/contracts';
import { LIMITS } from '@caresim/contracts';
import { groupOf } from '@caresim/engine';
import { meet, type Path, put } from './merge.ts';

/** What the forms of the studio change in a draft. Nothing here is sent: that is for the saver. */

export type Fact = ScenarioContent['facts'][number];
export type Character = ScenarioContent['characters'][number];
/** Raised by our own code when a trainee uses a word of a secret first (design, section 6). */
export const NAMING = 'named_hidden_fact';
/** Where a new person and a new way begin, until the author chooses. */
const NEW = { age: 75, trust: 6 } as const;
export type Edit = (content: ScenarioContent) => ScenarioContent;

/** An empty box is a line still to write, and has no place in the draft (contract, "ScenarioWords"). */
export const write =
  (path: Path, words: string): Edit =>
  (content) =>
    put(content, path, words.trim() === '' ? undefined : words);
export const set =
  (path: Path, value: unknown): Edit =>
  (content) =>
    put(content, path, value);

/**
 * "fact_48213": says nothing about what it is, because some of these names are shown (CHK-11). It is left to chance, so
 * that what two people add at the same moment stays two things.
 */
export function freeId(kind: 'person' | 'fact' | 'opens', used: readonly { readonly id: string }[]): string {
  const [n = 0] = crypto.getRandomValues(new Uint32Array(1));
  const id = `${kind}_${n}`;
  return used.some((one) => one.id === id) ? freeId(kind, used) : id;
}

export const hiddenCount = ({ facts }: ScenarioContent): number =>
  facts.filter(({ visibility }) => visibility === 'hidden').length;
export const canHideMore = (content: ScenarioContent): boolean => hiddenCount(content) < LIMITS.hiddenFacts;
export const canAddPerson = ({ characters }: ScenarioContent): boolean => characters.length < LIMITS.characters;

export const addPerson =
  (id: string): Edit =>
  (content) => ({ ...content, characters: [...content.characters, { id, age: NEW.age, languages: ['en'] }] });
export const addFact =
  (id: string, character: string): Edit =>
  (content) => ({ ...content, facts: [...content.facts, { id, character, visibility: 'known', guardTerms: {} }] });

/** One way in which a secret comes out: a rule that opens it. Rules that begin without an event belong to the map. */
export const waysOf = ({ rules }: ScenarioContent, factId: string): Rule[] =>
  rules.filter((rule) => rule.do.some((effect) => 'unlock' in effect && effect.unlock === factId));

const isTrust = (condition: Condition) => 'var' in condition && condition.var === 'trust' && 'atLeast' in condition;
export const trustOf = ({ when = [] }: Rule): number => {
  const found = when.find(isTrust);
  return found && 'atLeast' in found ? found.atLeast : 0;
};
/** What a way needs beside the trust. Left out: that the secret is not open yet, which goes without saying. */
export const othersOf = ({ when = [] }: Rule, factId: string): Condition[] =>
  when.filter(
    (one) => !isTrust(one) && !('lacks' in one && one.lacks === factId) && !('names' in one && one.names === factId),
  );

const changeWay =
  (id: string, change: (rule: Rule) => Rule): Edit =>
  (content) => ({ ...content, rules: content.rules.map((rule) => (rule.id === id ? change(rule) : rule)) });
/** A rule without conditions has no list of them, as in the scenarios that are there already. */
const needs = ({ when: _, ...rule }: Rule, when: Condition[]): Rule => (when.length > 0 ? { ...rule, when } : rule);

export const setTrust = (id: string, atLeast: number): Edit =>
  changeWay(id, (rule) => {
    const others = (rule.when ?? []).filter((one) => !isTrust(one));
    return needs(rule, atLeast > 0 ? [{ var: 'trust', atLeast }, ...others] : others);
  });

/** An event of the library joins the scenario when a rule or a goal first uses it. */
export const using =
  (event: string): Edit =>
  (content) => {
    const group = groupOf(content, event);
    if (group === undefined || content.events.some(({ id }) => id === event)) return content;
    return { ...content, events: [...content.events, { id: event, group, own: false }] };
  };

/** Whether a rule or a goal may still ask for this event. A scenario lists only so many. */
export const canUse = ({ events }: ScenarioContent, event: string): boolean =>
  events.length < LIMITS.events || events.some(({ id }) => id === event);
export const canAddWay = ({ rules }: ScenarioContent): boolean => rules.length < LIMITS.rules;

/** Naming a secret opens the one that was named, and no other. */
const about = (rule: Rule, event: string, factId: string): Rule => {
  const others = (rule.when ?? []).filter((one) => !('names' in one));
  return needs({ ...rule, on: event }, event === NAMING ? [{ names: factId }, ...others] : others);
};
export const setEvent =
  (id: string, event: string, factId: string): Edit =>
  (content) =>
    using(event)(changeWay(id, (rule) => about(rule, event, factId))(content));
export const addWay =
  (event: string, factId: string): Edit =>
  (content) => {
    const rule: Rule = {
      ...{ id: freeId('opens', content.rules), on: event },
      ...{ when: [{ var: 'trust', atLeast: NEW.trust }, { lacks: factId }], do: [{ unlock: factId }] },
    };
    return using(event)({ ...content, rules: [...content.rules, about(rule, event, factId)] });
  };

const withoutRules = (content: ScenarioContent, gone: readonly string[]): ScenarioContent => ({
  ...gone.reduce((now, id) => dropWords(now, 'because', id), content),
  rules: content.rules.filter(({ id }) => !gone.includes(id)),
});
/** The words for a thing that is gone, in every language. */
const dropWords = (content: ScenarioContent, part: string, id: string): ScenarioContent =>
  Object.keys(content.text).reduce((now, language) => put(now, ['text', language, part, id], undefined), content);

/** Takes one way away. If the rule does more than opening the secret, the rest of it stays. */
export const dropWay =
  (id: string, factId: string): Edit =>
  (content) => {
    const rule = content.rules.find((one) => one.id === id);
    const left = rule?.do.filter((effect) => !('unlock' in effect && effect.unlock === factId)) ?? [];
    if (left.length === 0) return withoutRules(content, [id]);
    return changeWay(id, (one) => ({ ...one, do: left }))(content);
  };

/** Takes a fact away with its words, the ways that open it, and what else asks about it. */
export const dropFact =
  (factId: string): Edit =>
  (content) => {
    const ways = waysOf(content, factId).map(({ id }) => dropWay(id, factId));
    const opened = ways.reduce((now, drop) => drop(now), content);
    const isAbout = (one: Condition) =>
      ('has' in one && one.has === factId) ||
      ('lacks' in one && one.lacks === factId) ||
      ('names' in one && one.names === factId);
    // A rule that waits for the fact, or for its name, could never run again.
    const never = opened.rules
      .filter(({ when = [] }) => when.some((one) => isAbout(one) && !('lacks' in one)))
      .map(({ id }) => id);
    // So could a written answer, and one that is for the time before would speak of nothing.
    const gone = (opened.answers ?? []).filter(({ needs, lacks }) => needs === factId || lacks === factId);
    const left = gone.reduce((now, { id }) => dropWords(now, 'answers', id), withoutRules(opened, never));
    return dropWords(
      {
        ...left,
        ...(left.answers ? { answers: left.answers.filter((one) => !gone.includes(one)) } : {}),
        rules: left.rules.map((rule) =>
          rule.when?.some(isAbout)
            ? needs(
                rule,
                rule.when.filter((one) => !isAbout(one)),
              )
            : rule,
        ),
        facts: left.facts.filter(({ id }) => id !== factId),
      },
      'facts',
      factId,
    );
  };

/** Open or secret. A fact that is known from the start gives nothing away and needs no way out. */
export const setSecret =
  (factId: string, isSecret: boolean): Edit =>
  (content) => {
    if (isSecret) return put(content, ['facts', factId, 'visibility'], 'hidden');
    const open = waysOf(content, factId).reduce((now, { id }) => dropWay(id, factId)(now), content);
    return put(open, ['facts', factId, 'visibility'], 'known');
  };

/** "fall, slipped": what is between the commas, each once, without what is empty. */
export const listOf = (typed: string): string[] => [
  ...new Set(
    typed
      .split(/[,،、\n]/)
      .map((word) => word.trim())
      .filter(Boolean),
  ),
];

/** Brings back what one edit took away. Whatever was written since then stays. */
export const undo =
  (before: ScenarioContent, after: ScenarioContent): Edit =>
  (content) =>
    meet(after, content, before).content;

type Kind = ScenarioContent['criteria'][number]['kind'];
export const canAddGoal = ({ criteria }: ScenarioContent): boolean => criteria.length < LIMITS.scenarioCriteria;
/** Rules judge a new goal. Which of them the AI judges is decided with a reviewer, not here. */
export const addGoal =
  (id: string, kind: Kind): Edit =>
  (content) =>
    content.criteria.some((one) => one.id === id)
      ? content
      : {
          ...content,
          criteria: [...content.criteria, { id, kind }],
          rubric: [...content.rubric, { criterionId: id, judgedBy: 'rule', shownBy: [] }],
        };
export const dropGoal =
  (id: string): Edit =>
  (content) =>
    dropWords(
      {
        ...content,
        criteria: content.criteria.filter((one) => one.id !== id),
        rubric: content.rubric.filter(({ criterionId }) => criterionId !== id),
      },
      'rubric',
      id,
    );
export const shownBy = ({ rubric }: ScenarioContent, id: string): readonly string[] =>
  rubric.find(({ criterionId }) => criterionId === id)?.shownBy ?? [];
/** Whether something that a trainee does shows the goal. */
export const setShown =
  (id: string, event: string, isShown: boolean): Edit =>
  (content) => {
    const others = shownBy(content, id).filter((one) => one !== event);
    const next = isShown ? [...others, event] : others;
    const rubric = content.rubric.some(({ criterionId }) => criterionId === id)
      ? content.rubric.map((row) => (row.criterionId === id ? { ...row, shownBy: next } : row))
      : [...content.rubric, { criterionId: id, judgedBy: 'rule' as const, shownBy: next }];
    return (isShown ? using(event) : (now: ScenarioContent) => now)({ ...content, rubric });
  };
