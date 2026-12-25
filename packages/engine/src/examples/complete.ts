import type { Rule, ScenarioContent } from '@caresim/contracts';
import type { Scenario } from '../scenario.ts';

// Only for tests: a scenario with everything around its rules that the checker looks at. The words only stand in for
// real ones, which are content and come later.

export const CRITERION = '0195a1b0-0000-7000-8000-000000000001';

/** Words that would give each fact away, and nothing else. */
const guardTerms = (fact: string) => ({ en: [fact.replaceAll('_', ' ')] });

/** The same values again, which may be changed. */
export const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/** Fills in what a scenario needs besides its rules: a criterion that can be shown, and a line for every stage. */
export function complete(scenario: Scenario, changes: Partial<ScenarioContent> = {}): ScenarioContent {
  const { stages, vars, facts, events, rules, endings } = copy(scenario) as ScenarioContent;
  const shownBy = events.slice(0, 1).map((event) => event.id);
  const content: ScenarioContent = {
    meta: { topics: [], safetyCritical: false },
    criteria: [{ id: CRITERION, kind: 'official' }],
    characters: [{ id: 'patient', age: 78, languages: ['en'] }],
    facts: facts.map(({ id }) => ({ id, visibility: 'hidden', guardTerms: guardTerms(id) })),
    vars,
    stages,
    events,
    rules,
    endings,
    rubric: [{ criterionId: CRITERION, judgedBy: 'rule', shownBy }],
    perception: [],
    hints: [],
    text: {},
    ...changes,
  };
  const lines = Object.fromEntries(content.stages.map(({ id }) => [id, { fallback: ['Hmm.'] }]));
  return { ...content, text: changes.text ?? { en: { title: 'A visit', stages: lines } } };
}

const own = (id: string, group: 'good' | 'poor') => ({ id, group, own: false });
export const littleRules = {
  greet: { id: 'greet', on: 'greeted', do: [{ add: 'trust', by: 1, ceiling: 5 }] },
  ask: {
    id: 'ask',
    on: 'asked_permission',
    when: [{ stage: 'door' }, { var: 'trust', atLeast: 4 }],
    do: [{ goTo: 'inside' }],
  },
  explain: { id: 'explain', on: 'explained_step', when: [{ stage: 'inside' }], do: [{ end: 'well' }] },
  rush: { id: 'rush', on: 'rushed', when: [{ stage: 'door' }], do: [{ end: 'badly' }] },
} as const satisfies Record<string, Rule | object>;

/** A very small visit in which nothing is wrong: greet, ask to come in, explain. Tests break it in one place each. */
export function little(
  change: { rules?: readonly Rule[] } & Partial<Omit<ScenarioContent, 'rules'>> = {},
): ScenarioContent {
  const { rules = [], ...rest } = change;
  const base: Scenario = {
    stages: [{ id: 'door' }, { id: 'inside' }],
    vars: [{ id: 'trust', start: 3 }],
    facts: [],
    events: [
      own('greeted', 'good'),
      own('asked_permission', 'good'),
      own('explained_step', 'good'),
      own('gave_time', 'good'),
      own('asked_open_question', 'good'), // The better event for silence, which can always happen.
      own('rushed', 'poor'),
    ],
    rules: [...Object.values(littleRules), ...rules],
    endings: [
      { id: 'well', kind: 'good', main: true },
      { id: 'badly', kind: 'poor', main: false },
    ],
    text: {},
  };
  return complete(base, rest);
}
