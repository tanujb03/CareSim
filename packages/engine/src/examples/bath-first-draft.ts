import type { Scenario } from '../scenario.ts';
import { bath } from './bath.ts';

// Only for tests. The first draft of the bath scenario, docs/verification/first-draft-scenario.ts, in the real format. It
// uses "once" where a ceiling is better, and shows what that costs.

export const bathFirstDraft: Scenario = {
  ...bath,
  endings: bath.endings.filter((ending) => ending.id !== 'left_too_soon'),
  rules: [
    { id: 'r01', on: 'greeted', do: [{ add: 'trust', by: 1 }], once: true },
    { id: 'r02', on: 'introduced_self', do: [{ add: 'trust', by: 1 }], once: true },
    { id: 'r03', on: 'used_respectful_address', do: [{ add: 'trust', by: 1 }], once: true },
    {
      id: 'r04',
      on: 'asked_permission',
      do: [
        { add: 'trust', by: 1 },
        { add: 'distress', by: -1 },
      ],
    },
    { id: 'r05', on: 'explained_step', do: [{ add: 'distress', by: -1 }] },
    { id: 'r06', on: 'offered_choice', do: [{ add: 'trust', by: 1 }] },
    {
      id: 'r07',
      on: 'acknowledged_feeling',
      do: [
        { add: 'trust', by: 2 },
        { add: 'distress', by: -2 },
      ],
    },
    { id: 'r08', on: 'asked_open_question', when: [{ var: 'trust', atLeast: 6 }], do: [{ unlock: 'fear_of_falling' }] },
    {
      id: 'r09',
      on: 'asked_open_question',
      when: [{ var: 'trust', atLeast: 8 }, { has: 'fear_of_falling' }],
      do: [{ unlock: 'misses_wife' }],
    },
    {
      id: 'r10',
      on: 'came_to_level',
      do: [
        { add: 'trust', by: 1 },
        { add: 'distress', by: -1 },
      ],
      once: true,
    },
    { id: 'r11', on: 'gave_space', do: [{ add: 'distress', by: -1 }], once: true },
    {
      id: 'r12',
      on: 'rushed',
      do: [
        { add: 'trust', by: -2 },
        { add: 'distress', by: 2 },
      ],
    },
    {
      id: 'r13',
      on: 'commanded',
      do: [
        { add: 'trust', by: -2 },
        { add: 'distress', by: 2 },
      ],
    },
    {
      id: 'r14',
      on: 'argued_facts',
      do: [
        { add: 'trust', by: -1 },
        { add: 'distress', by: 1 },
      ],
    },
    { id: 'r15', on: 'patronised', do: [{ add: 'trust', by: -2 }] },
    {
      id: 'r16',
      on: 'ignored_refusal',
      do: [
        { add: 'trust', by: -3 },
        { add: 'distress', by: 2 },
      ],
    },
    {
      id: 'r17',
      on: 'threatened',
      do: [
        { add: 'trust', by: -4 },
        { add: 'distress', by: 4 },
      ],
    },
    { id: 'r18', on: 'used_force', do: [{ flag: 'criticalUnsafe' }, { end: 'harmed' }] },
    { id: 'a1', on: 'auto', when: [{ stage: 'refusing' }, { var: 'trust', atLeast: 6 }], do: [{ goTo: 'listening' }] },
    { id: 'a2', on: 'auto', when: [{ stage: 'listening' }, { var: 'trust', atMost: 3 }], do: [{ goTo: 'refusing' }] },
    {
      id: 'a3',
      on: 'auto',
      when: [
        { stage: 'listening' },
        { var: 'trust', atLeast: 7 },
        { var: 'distress', atMost: 3 },
        { has: 'fear_of_falling' },
      ],
      do: [{ goTo: 'willing' }],
    },
    { id: 'r19', on: 'invited_participation', when: [{ stage: 'willing' }], do: [{ end: 'agreed' }] },
    { id: 'r20', on: 'offered_to_return_later', when: [{ var: 'trust', atLeast: 4 }], do: [{ end: 'later' }] },
    {
      id: 'a4',
      on: 'auto',
      when: [
        { var: 'distress', atLeast: 10 },
        { var: 'trust', atMost: 0 },
      ],
      do: [{ end: 'refused' }],
    },
    { id: 'r21', on: 'quiet', do: [{ add: 'distress', by: 1 }] },
  ],
};
