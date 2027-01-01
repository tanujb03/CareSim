import type { Condition, Effect, Rule, ScenarioContent } from '@caresim/contracts';
import { LIBRARY } from '../library.ts';
import { randomNumbers } from '../random.ts';

// Only for tests. Random scenarios, many of them broken in one way or another. The same seed always gives the same
// one, and fewer rules give the same scenario without its last rules, so that a failure can be made smaller.

export type Dice = (sides: number) => number;

/** Numbers from 0 up to a limit, always the same for the same seed. */
export function diceFrom(seed: number): Dice {
  const next = randomNumbers(seed);
  return (sides) => next() % sides;
}

const GROUPS = ['good', 'poor', 'unsafe', 'body', 'system'] as const;
const KINDS = ['good', 'partial', 'poor', 'safety'] as const;
const CRITERIA = ['0195a1b0-0000-7000-8000-000000000001', '0195a1b0-0000-7000-8000-000000000002'];

/** `isAboutNaming`: with two hidden facts at least, and many rules that ask which one was named. */
export function randomContent(seed: number, ruleCount: number, isAboutNaming = false): ScenarioContent {
  const dice = diceFrom(seed);
  const oneOf = <T>(list: readonly T[]): T => list[dice(list.length)] as T;
  const chance = (percent: number) => dice(100) < percent;
  const times = <T>(count: number, make: (i: number) => T): T[] => Array.from({ length: count }, (_, i) => make(i));

  // Some IDs give a hidden fact away: "fall" and "wife" are guard terms.
  const stages = ['calm', oneOf(['upset', 'upset', 'after_the_fall']), oneOf(['open', 'open', 'misses_wife'])];
  stages.length = 1 + dice(3);
  const vars = ['trust', oneOf(['distress', 'distress', 'distress', 'distress', 'fear_of_a_fall'])].slice(
    0,
    1 + dice(2),
  );
  const facts = ['fear', 'grief', 'lives_alone'].slice(0, isAboutNaming ? 2 + dice(2) : dice(4));
  const names = ['looks_away', 'told_of_his_wife', 'fell_asleep', 'rushed'];
  const own = times(1 + dice(2), (i) => ({ id: `own_${i}`, group: oneOf(GROUPS), own: true }));
  const picked = [
    ...own.map((event) =>
      chance(30) ? { ...event, better: [oneOf(['greeted', 'own_0', 'own_1', 'nothing'])] } : event,
    ),
    ...GROUPS.flatMap((group) => (chance(50) ? [{ id: oneOf(LIBRARY[group]), group, own: false }] : [])),
    ...(chance(10) ? [{ id: 'said_he_fell', group: oneOf(GROUPS), own: true }] : []),
    ...(chance(20) ? [{ id: 'called_for_help', group: 'good' as const, own: false }] : []),
    ...(isAboutNaming || chance(40) ? [{ id: 'named_hidden_fact', group: 'system' as const, own: false }] : []),
  ];
  // The checker does not walk a scenario with two events of one ID, so hardly any keeps them.
  const keepsDoubles = chance(3);
  const events = picked.filter(({ id }, i) => keepsDoubles || picked.findIndex((one) => one.id === id) === i);
  const endOf = (i: number) => (chance(5) ? `end_of_the_fall_${i}` : `end_${i}`);
  const endings = times(1 + dice(3), (i) => ({ id: endOf(i), kind: i === 0 ? 'good' : oneOf(KINDS), main: i === 0 }));
  if (chance(10)) endings.push({ id: 'end_again', kind: 'good', main: true });
  if (chance(2)) endings.push({ id: 'end_again', kind: 'poor', main: false });
  // Some scenarios are full of "auto" rules, because those are the hardest to get right.
  const autos = oneOf([10, 30, 70]);

  // A rule about naming often asks which fact it was. Others may ask too, but for them it is never true.
  const condition = (on: string): Condition => {
    if (facts.length > 0 && chance(on === 'named_hidden_fact' ? 50 : 2)) {
      return { names: oneOf(facts.length > 1 && chance(97) ? facts.filter((id) => id !== 'lives_alone') : facts) };
    }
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
    if (kind < 11) return { goTo: chance(2) ? 'moon' : oneOf(stages) };
    if (kind < 12) return { flag: oneOf(['criticalUnsafe', 'repairOffered'] as const) };
    return { end: oneOf(endings).id };
  };
  const words = () =>
    oneOf(['He looks away', 'He fell last year', 'His wife died', 'He thinks of the fall, and of his wife']);
  const texts = {
    ...(chance(50) ? { title: words() } : {}),
    ...(chance(20) ? { briefing: words() } : {}),
    facts: Object.fromEntries(
      facts.map((fact) => [
        fact,
        { fact: words(), ...(chance(30) ? { tell: words() } : {}), ...(chance(30) ? { said: words() } : {}) },
      ]),
    ),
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
    meta: { topics: [], safetyCritical: chance(50), ...(chance(5) ? { setting: 'home_of_his_wife' } : {}) },
    criteria: CRITERIA.slice(0, dice(3)).map((id) => ({ id, kind: 'official' as const })),
    characters: chance(20)
      ? [{ id: 'patient', age: 78, languages: ['en'], figure: oneOf(['joshi', 'after_a_fall']) }]
      : [],
    facts: facts.map((id) => ({
      id,
      visibility: id === 'lives_alone' ? ('known' as const) : ('hidden' as const),
      guardTerms: chance(3) ? {} : { en: id === 'fear' ? ['fall', 'fell'] : ['wife'] },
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
    const any = [...events.map((event) => event.id), 'quiet', 'unheard_of'];
    const on = dice(100) < autos ? 'auto' : oneOf(isAboutNaming && chance(50) ? ['named_hidden_fact'] : any);
    const isOnce = chance(20);
    const id = isOnce && chance(20) ? `r${i}_wife` : `r${i}`;
    if (on === 'auto' && chance(25)) {
      // Two or three of these make a circle that never settles.
      const from = dice(stages.length);
      const to = stages[(from + 1) % stages.length] ?? 'calm';
      return { id, on, when: [{ stage: stages[from] ?? 'calm' }], do: [{ goTo: to }] };
    }
    return {
      id,
      on,
      when: times(dice(4), () => condition(on)),
      do: times(1 + dice(3), effect),
      ...(chance(30) ? { priority: dice(3) - 1 } : {}),
      ...(isOnce ? { once: true } : {}),
    };
  });
  const because = Object.fromEntries(rules.flatMap((rule) => (dice(3) === 0 ? [[rule.id, words()]] : [])));
  // The last dice, so that everything above stays as it was for the same seed.
  if (chance(5)) content.meta.topics = ['bathing', oneOf(['consent', 'after_a_fall'])];
  for (const one of content.characters) {
    if (chance(20)) one.speechStyle = oneOf(['short_and_slow', 'as_if_his_wife']);
    if (chance(20)) one.voice = oneOf(['joshi', 'before_the_fall']);
  }
  if (chance(5)) content.hints.push({ id: 'ask_about_his_wife', ...(chance(50) ? { stage: oneOf(stages) } : {}) });
  return { ...content, rules, text: { en: { ...texts, because } } };
}
