import type { Condition, Effect, Rule, ScenarioContent } from '@caresim/contracts';
import { LIBRARY } from '../library.ts';

// Only for tests. Random scenarios, many of them broken in one way or another. The same seed always gives the same
// one, and fewer rules give the same scenario without its last rules, so that a failure can be made smaller.

export type Dice = (sides: number) => number;

/** Numbers from 0 up to a limit, always the same for the same seed (the "mulberry32" method). */
export function diceFrom(seed: number): Dice {
  let state = seed | 0;
  return (sides) => {
    state = (state + 0x6d2b79f5) | 0;
    let mix = Math.imul(state ^ (state >>> 15), 1 | state);
    mix = (mix + Math.imul(mix ^ (mix >>> 7), 61 | mix)) ^ mix;
    return ((mix ^ (mix >>> 14)) >>> 0) % sides;
  };
}

const GROUPS = ['good', 'poor', 'unsafe', 'body', 'system'] as const;
const KINDS = ['good', 'partial', 'poor', 'safety'] as const;
const CRITERIA = ['0195a1b0-0000-7000-8000-000000000001', '0195a1b0-0000-7000-8000-000000000002'];

export function randomContent(seed: number, ruleCount: number): ScenarioContent {
  const dice = diceFrom(seed);
  const oneOf = <T>(list: readonly T[]): T => list[dice(list.length)] as T;
  const chance = (percent: number) => dice(100) < percent;
  const times = <T>(count: number, make: (i: number) => T): T[] => Array.from({ length: count }, (_, i) => make(i));

  const stages = ['calm', 'upset', 'open'].slice(0, 1 + dice(3));
  const vars = ['trust', 'distress'].slice(0, 1 + dice(2));
  const facts = ['fear', 'grief', 'lives_alone'].slice(0, dice(4));
  const names = ['looks_away', 'told_of_his_wife', 'fell_asleep', 'rushed'];
  const own = times(1 + dice(2), (i) => ({ id: `own_${i}`, group: oneOf(GROUPS), own: true }));
  const events = [
    ...own.map((event) =>
      chance(30) ? { ...event, better: [oneOf(['greeted', 'own_0', 'own_1', 'nothing'])] } : event,
    ),
    ...GROUPS.flatMap((group) => (chance(50) ? [{ id: oneOf(LIBRARY[group]), group, own: false }] : [])),
    ...(chance(10) ? [{ id: 'said_he_fell', group: oneOf(GROUPS), own: true }] : []),
    ...(chance(20) ? [{ id: 'called_for_help', group: 'good' as const, own: false }] : []),
    ...(chance(20) ? [{ id: 'named_hidden_fact', group: 'system' as const, own: false }] : []),
  ];
  const endings = times(1 + dice(3), (i) => ({ id: `end_${i}`, kind: i === 0 ? 'good' : oneOf(KINDS), main: i === 0 }));
  if (chance(10)) endings.push({ id: 'end_again', kind: 'good', main: true });
  // Some scenarios are full of "auto" rules, because those are the hardest to get right.
  const autos = oneOf([10, 30, 70]);

  const condition = (): Condition => {
    const kind = dice(6);
    if (kind === 0) return { stage: oneOf(stages) };
    if (kind === 1) return { var: oneOf(vars), atLeast: dice(11) };
    if (kind === 2) return { var: oneOf(vars), atMost: dice(11) };
    if (kind === 3 && facts.length > 0) return { has: oneOf(facts) };
    if (kind === 4 && facts.length > 0) return { lacks: oneOf(facts) };
    return { flag: oneOf(['criticalUnsafe', 'repairOffered'] as const), is: chance(50) };
  };
  const effect = (): Effect => {
    const kind = dice(14);
    if (kind < 5) {
      const limits = { ...(chance(40) ? { ceiling: dice(11) } : {}), ...(chance(40) ? { floor: dice(11) } : {}) };
      return { add: oneOf(vars), by: dice(9) - 4, ...limits };
    }
    if (kind < 7) return { set: oneOf(vars), to: dice(11) };
    if (kind < 9 && facts.length > 0) return { unlock: oneOf(facts) };
    if (kind < 11) return { goTo: oneOf(stages) };
    if (kind < 12) return { flag: oneOf(['criticalUnsafe', 'repairOffered'] as const) };
    return { end: oneOf(endings).id };
  };
  const words = () =>
    oneOf(['He looks away', 'He fell last year', 'His wife died', 'He thinks of the fall, and of his wife']);
  const texts = {
    ...(chance(50) ? { title: words() } : {}),
    ...(chance(20) ? { briefing: words() } : {}),
    facts: Object.fromEntries(facts.map((fact) => [fact, { fact: words(), ...(chance(30) ? { tell: words() } : {}) }])),
    stages: Object.fromEntries(
      stages.map((id) => [id, { direction: words(), ...(chance(80) ? { fallback: [words()] } : {}) }]),
    ),
    events: Object.fromEntries(events.map(({ id }) => [id, chance(20) ? { name: words() } : {}])),
    perception: Object.fromEntries(events.flatMap(({ id }) => (chance(30) ? [[id, words()]] : []))),
    hints: Object.fromEntries(
      [
        ['hint_any', words()],
        ['hint_there', words()],
      ].filter(() => chance(30)),
    ),
    endings: Object.fromEntries(endings.map(({ id }) => [id, { line: words() }])),
  };

  const content: ScenarioContent = {
    meta: { topics: [], safetyCritical: chance(50) },
    criteria: CRITERIA.slice(0, dice(3)).map((id) => ({ id, kind: 'official' as const })),
    characters: [],
    facts: facts.map((id) => ({
      id,
      visibility: id === 'lives_alone' ? ('known' as const) : ('hidden' as const),
      guardTerms: { en: id === 'fear' ? ['fall', 'fell'] : ['wife'] },
    })),
    vars: vars.map((id) => ({ id, start: dice(11) })),
    stages: stages.map((id) => ({
      id,
      ...(chance(30) ? { cue: oneOf(names) } : {}),
      ...(chance(20) ? { nudge: { afterMs: 9000, cue: oneOf(names) } } : {}),
    })),
    events,
    rules: [],
    endings,
    rubric: CRITERIA.flatMap((criterionId) =>
      chance(70) ? [{ criterionId, judgedBy: 'rule' as const, shownBy: chance(80) ? [oneOf(events).id] : [] }] : [],
    ),
    perception: events.map(({ id }) => ({ event: id, feels: chance(30) ? oneOf(names) : id })),
    hints: [{ id: 'hint_any' }, { id: 'hint_there', stage: oneOf(stages) }],
    text: { en: texts },
  };
  const rules = times(ruleCount, (i): Rule => {
    const on = dice(100) < autos ? 'auto' : oneOf([...events.map((event) => event.id), 'quiet', 'unheard_of']);
    if (on === 'auto' && chance(25)) {
      // Two or three of these make a circle that never settles.
      const from = dice(stages.length);
      const to = stages[(from + 1) % stages.length] ?? 'calm';
      return { id: `r${i}`, on, when: [{ stage: stages[from] ?? 'calm' }], do: [{ goTo: to }] };
    }
    return {
      id: `r${i}`,
      on,
      when: times(dice(4), condition),
      do: times(1 + dice(3), effect),
      ...(chance(30) ? { priority: dice(3) - 1 } : {}),
      ...(chance(20) ? { once: true } : {}),
    };
  });
  const because = Object.fromEntries(rules.flatMap((rule) => (dice(3) === 0 ? [[rule.id, words()]] : [])));
  return { ...content, rules, text: { en: { ...texts, because } } };
}
