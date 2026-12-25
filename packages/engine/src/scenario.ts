import type { Rule, ScenarioContent } from '@caresim/contracts';

/** The same type, in which nothing can be changed. */
type ReadOnly<T> = T extends object ? { readonly [K in keyof T]: ReadOnly<T[K]> } : T;

type ItemOf<K extends keyof ScenarioContent> = ScenarioContent[K] extends (infer Item)[] ? Item : never;

/**
 * The parts of a scenario that the engine reads (design, sections 6 and 7.2). A whole ScenarioContent fits,
 * and so does a small one in a test.
 */
export type Scenario = ReadOnly<{
  /** The first one is where the visit starts. */
  stages: Pick<ItemOf<'stages'>, 'id'>[];
  vars: ItemOf<'vars'>[];
  facts: Pick<ItemOf<'facts'>, 'id'>[];
  events: ItemOf<'events'>[];
  rules: Rule[];
  endings: ItemOf<'endings'>[];
  /** Only the "because" sentences, by language and then by rule. */
  text: Record<string, { because?: Record<string, string> | undefined }>;
}>;
export type ScenarioRule = Scenario['rules'][number];
export type RuleCondition = NonNullable<ScenarioRule['when']>[number];
export type RuleEffect = ScenarioRule['do'][number];

/** What rules without an event have as their "on". No event may be called this. */
export const AUTO = 'auto';

/** A rule that names something the scenario does not have, or that has the ID of another rule. */
export type BrokenRule = {
  readonly rule: string;
  readonly problem: 'no_such_stage' | 'no_such_number' | 'no_such_fact' | 'no_such_ending' | 'same_id';
  /** The name that leads nowhere, or the ID used twice. */
  readonly name: string;
};

/**
 * Finds rules the engine cannot follow. A draft may still have some: the contract checks the form of a scenario,
 * not whether the names in it lead anywhere.
 */
export function brokenRules(scenario: Scenario): BrokenRule[] {
  const stages = new Set(scenario.stages.map((stage) => stage.id));
  const vars = new Set(scenario.vars.map((one) => one.id));
  const facts = new Set(scenario.facts.map((fact) => fact.id));
  const endings = new Set(scenario.endings.map((ending) => ending.id));
  const seen = new Set<string>();
  const broken: BrokenRule[] = [];

  for (const { id: rule, when = [], do: effects } of scenario.rules) {
    const mustHave = (known: Set<string>, name: string, problem: BrokenRule['problem']) => {
      if (!known.has(name)) broken.push({ rule, problem, name });
    };
    if (seen.has(rule)) broken.push({ rule, problem: 'same_id', name: rule });
    seen.add(rule);
    for (const condition of when) {
      if ('stage' in condition) mustHave(stages, condition.stage, 'no_such_stage');
      if ('var' in condition) mustHave(vars, condition.var, 'no_such_number');
      if ('has' in condition) mustHave(facts, condition.has, 'no_such_fact');
      if ('lacks' in condition) mustHave(facts, condition.lacks, 'no_such_fact');
    }
    for (const effect of effects) {
      if ('add' in effect) mustHave(vars, effect.add, 'no_such_number');
      if ('set' in effect) mustHave(vars, effect.set, 'no_such_number');
      if ('unlock' in effect) mustHave(facts, effect.unlock, 'no_such_fact');
      if ('goTo' in effect) mustHave(stages, effect.goTo, 'no_such_stage');
      if ('end' in effect) mustHave(endings, effect.end, 'no_such_ending');
    }
  }
  return broken;
}
