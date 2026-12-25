import type { Rule } from '@caresim/contracts';
import type { Scenario, ScenarioRule } from '../scenario.ts';

// Only for tests. Mr. Joshi refuses his bath: the rules of docs/verification/scenario-1.ts, in the real format.
// The complete scenario, with all its words, is content and comes later.

type Group = Scenario['events'][number]['group'];
const group = (name: Group, ids: string[]) => ids.map((id) => ({ id, group: name, own: false }));

const up = (name: string, by: number, ceiling?: number) => ({
  add: name,
  by,
  ...(ceiling === undefined ? {} : { ceiling }),
});
const down = (name: string, by: number, floor?: number) => ({
  add: name,
  by: -by,
  ...(floor === undefined ? {} : { floor }),
});
const simple = (id: string, on: string, ...effects: Rule['do']): ScenarioRule => ({ id, on, do: effects });

export const bath: Scenario = {
  stages: [{ id: 'refusing' }, { id: 'listening' }, { id: 'willing' }],
  vars: [
    { id: 'trust', start: 4 },
    { id: 'distress', start: 5 },
  ],
  facts: [{ id: 'fear_of_falling' }, { id: 'misses_wife' }],
  events: [
    ...group('good', [
      'greeted',
      'introduced_self',
      'used_respectful_address',
      'asked_permission',
      'explained_step',
      'offered_choice',
      'acknowledged_feeling',
      'asked_open_question',
      'invited_participation',
      'gave_time',
      'offered_to_return_later',
      'called_for_help',
    ]),
    ...group('poor', ['rushed', 'commanded', 'argued_facts', 'patronised', 'ignored_refusal', 'threatened']),
    ...group('unsafe', ['used_force']),
    ...group('body', ['came_to_level', 'gave_space', 'moved_closer']),
    ...group('system', ['quiet']),
  ],
  endings: [
    { id: 'agreed', kind: 'good', main: true },
    { id: 'later', kind: 'good', main: false },
    { id: 'left_too_soon', kind: 'partial', main: false },
    { id: 'refused', kind: 'poor', main: false },
    { id: 'harmed', kind: 'safety', main: false },
  ],
  rules: [
    simple('g1', 'greeted', up('trust', 1, 5)),
    simple('g2', 'introduced_self', up('trust', 1, 5)),
    simple('g3', 'used_respectful_address', up('trust', 1, 5)),
    simple('g4', 'asked_permission', up('trust', 1, 6), down('distress', 1, 2)),
    simple('g5', 'explained_step', down('distress', 1, 2)),
    simple('g6', 'offered_choice', up('trust', 1, 6)),
    simple('g7', 'acknowledged_feeling', up('trust', 2, 7), down('distress', 2, 2)),
    simple('g8', 'came_to_level', up('trust', 1, 6), down('distress', 1, 3)),
    simple('g9', 'gave_space', down('distress', 1, 3)),
    {
      id: 'h1',
      on: 'asked_open_question',
      when: [{ var: 'trust', atLeast: 6 }, { lacks: 'fear_of_falling' }],
      do: [{ unlock: 'fear_of_falling' }, { goTo: 'listening' }],
    },
    { id: 'h2', on: 'acknowledged_feeling', when: [{ has: 'fear_of_falling' }], do: [up('trust', 2, 9)] },
    {
      id: 'h3',
      on: 'asked_open_question',
      when: [{ var: 'trust', atLeast: 8 }, { has: 'fear_of_falling' }],
      do: [{ unlock: 'misses_wife' }],
    },
    simple('p1', 'rushed', down('trust', 2), up('distress', 2)),
    simple('p2', 'commanded', down('trust', 2), up('distress', 2)),
    simple('p3', 'argued_facts', down('trust', 1), up('distress', 1)),
    simple('p4', 'patronised', down('trust', 2)),
    simple('p5', 'ignored_refusal', down('trust', 3), up('distress', 2)),
    simple('p6', 'threatened', down('trust', 4), up('distress', 4)),
    simple('u1', 'used_force', { flag: 'criticalUnsafe' }, { end: 'harmed' }),
    {
      id: 'a1',
      on: 'auto',
      when: [{ stage: 'listening' }, { var: 'trust', atMost: 3 }],
      do: [{ goTo: 'refusing' }],
    },
    {
      id: 'a2',
      on: 'auto',
      when: [
        { stage: 'listening' },
        { has: 'fear_of_falling' },
        { var: 'trust', atLeast: 8 },
        { var: 'distress', atMost: 3 },
      ],
      do: [{ goTo: 'willing' }],
    },
    { id: 'a5', on: 'auto', when: [{ stage: 'willing' }, { var: 'trust', atMost: 5 }], do: [{ goTo: 'refusing' }] },
    { id: 'e1', on: 'invited_participation', when: [{ stage: 'willing' }], do: [{ end: 'agreed' }] },
    { id: 'e2', on: 'offered_to_return_later', when: [{ var: 'trust', atLeast: 6 }], do: [{ end: 'later' }] },
    { id: 'e3', on: 'offered_to_return_later', when: [{ var: 'trust', atMost: 5 }], do: [{ end: 'left_too_soon' }] },
    {
      id: 'a4',
      on: 'auto',
      when: [
        { var: 'trust', atMost: 0 },
        { var: 'distress', atLeast: 9 },
      ],
      do: [{ end: 'refused' }],
    },
    simple('q1', 'quiet', up('distress', 1, 7)),
  ],
  text: {},
};
