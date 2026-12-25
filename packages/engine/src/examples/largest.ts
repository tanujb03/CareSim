import type { Rule } from '@caresim/contracts';
import type { Scenario } from '../scenario.ts';

// Only for tests and for measuring. As much as the contract allows of everything the checker's work depends on: 4
// numbers, 12 stages, 10 hidden facts, 30 events, 60 rules and 6 endings, and close to 100,000 situations.
// It makes no sense as a visit.

const STAGES = 12;
const FACTS = 10;
const many = <T>(count: number, make: (i: number) => T): T[] => Array.from({ length: count }, (_, i) => make(i));

const events = [
  ...many(24, (i) => ({ id: `good_${i}`, group: 'good' as const, own: true })),
  ...many(4, (i) => ({ id: `poor_${i}`, group: 'poor' as const, own: true, better: ['good_0'] })),
  { id: 'named_hidden_fact', group: 'system' as const, own: false },
  { id: 'quiet', group: 'system' as const, own: false },
];

// Three numbers go up and down freely: 11 * 11 * 6 ways. The facts open one after the other: 11 ways. The stages
// follow each other in a ring: 12 ways. Together 95,832, and a few more with an ending.
const rules: Rule[] = [
  { id: 'a_up', on: 'good_0', do: [{ add: 'trust', by: 1 }] },
  { id: 'a_up_more', on: 'good_1', when: [{ has: 'fact_9' }], do: [{ add: 'trust', by: 1 }] },
  { id: 'a_down', on: 'poor_0', do: [{ add: 'trust', by: -1 }] },
  { id: 'b_up', on: 'good_2', do: [{ add: 'calm', by: 1 }] },
  { id: 'b_down', on: 'poor_1', do: [{ add: 'calm', by: -1 }] },
  { id: 'c_up', on: 'good_3', do: [{ add: 'hope', by: 1, ceiling: 5 }] },
  { id: 'c_down', on: 'quiet', do: [{ add: 'hope', by: -1 }] },
  ...many(FACTS, (i): Rule => {
    const before = i === 0 ? [] : [{ has: `fact_${i - 1}` }];
    return {
      id: `open_${i}`,
      on: i % 2 ? 'named_hidden_fact' : `good_${4 + i}`,
      when: [...before, { lacks: `fact_${i}` }],
      do: [{ unlock: `fact_${i}` }],
    };
  }),
  ...many(STAGES, (i): Rule => {
    const next = `stage_${(i + 1) % STAGES}`;
    return { id: `go_${i}`, on: `good_${14 + (i % 4)}`, when: [{ stage: `stage_${i}` }], do: [{ goTo: next }] };
  }),
  // Six endings, each from very few situations.
  ...many(6, (i): Rule => {
    const when = [
      { stage: 'stage_11' },
      { has: 'fact_9' },
      { var: 'trust', atLeast: 10 },
      { var: 'calm', atLeast: 10 },
    ];
    return {
      id: `end_${i}`,
      on: `good_${18 + i}`,
      when: [...when, { var: 'hope', atLeast: 5 }],
      do: [{ end: `end_${i}` }],
    };
  }),
  // Rules without an event are looked at after every single step. These are looked at, and hardly ever change anything.
  ...many(
    16,
    (i): Rule => ({
      id: `auto_${i}`,
      on: 'auto',
      when: [
        { var: 'hope', atMost: i % 6 },
        { var: 'calm', atMost: i % 11 },
        { flag: 'repairOffered', is: true },
      ],
      do: [{ add: 'still', by: 1, ceiling: 1 }],
    }),
  ),
  ...many(
    9,
    (i): Rule => ({
      id: `more_${i}`,
      on: `poor_${i % 4}`,
      when: [{ stage: `stage_${i}` }, { var: 'still', atLeast: 1 }],
      do: [{ add: 'hope', by: -1 }],
    }),
  ),
];

export const largest: Scenario = {
  stages: many(STAGES, (i) => ({ id: `stage_${i}` })),
  vars: [
    { id: 'trust', start: 4 },
    { id: 'calm', start: 5 },
    { id: 'hope', start: 2 },
    { id: 'still', start: 0 },
  ],
  facts: many(FACTS, (i) => ({ id: `fact_${i}` })),
  events,
  rules,
  endings: many(6, (i) => ({
    id: `end_${i}`,
    kind: i === 0 ? ('good' as const) : ('partial' as const),
    main: i === 0,
  })),
  text: {},
};
