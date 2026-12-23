import { s1 } from './first-draft-scenario.ts';
import type { Scn } from './engine.ts';
const o = structuredClone(s1) as any;
o.endings = { agreed: 'good', later: 'good', left_too_soon: 'partial', refused: 'poor', harmed: 'safety' };
export const s1b: Scn = {
  ...o,
  rules: [
    { id: 'g1', on: 'greeted', do: [{ add: ['trust', 1, 5] }] },
    { id: 'g2', on: 'introduced_self', do: [{ add: ['trust', 1, 5] }] },
    { id: 'g3', on: 'used_respectful_address', do: [{ add: ['trust', 1, 5] }] },
    { id: 'g4', on: 'asked_permission', do: [{ add: ['trust', 1, 6] }, { add: ['distress', -1, 2] }] },
    { id: 'g5', on: 'explained_step', do: [{ add: ['distress', -1, 2] }] },
    { id: 'g6', on: 'offered_choice', do: [{ add: ['trust', 1, 6] }] },
    { id: 'g7', on: 'acknowledged_feeling', do: [{ add: ['trust', 2, 7] }, { add: ['distress', -2, 2] }] },
    { id: 'g8', on: 'came_to_level', do: [{ add: ['trust', 1, 6] }, { add: ['distress', -1, 3] }] },
    { id: 'g9', on: 'gave_space', do: [{ add: ['distress', -1, 3] }] },
    {
      id: 'h1',
      on: 'asked_open_question',
      when: { min: { trust: 6 }, lacks: ['fear_of_falling'] },
      do: [{ unlock: 'fear_of_falling' }, { goto: 'listening' }],
    },
    {
      id: 'h2',
      on: 'acknowledged_feeling',
      when: { has: ['fear_of_falling'] },
      do: [{ add: ['trust', 2, 9] }],
    },
    {
      id: 'h3',
      on: 'asked_open_question',
      when: { min: { trust: 8 }, has: ['fear_of_falling'] },
      do: [{ unlock: 'misses_wife' }],
    },
    { id: 'p1', on: 'rushed', do: [{ add: ['trust', -2] }, { add: ['distress', 2] }] },
    { id: 'p2', on: 'commanded', do: [{ add: ['trust', -2] }, { add: ['distress', 2] }] },
    { id: 'p3', on: 'argued_facts', do: [{ add: ['trust', -1] }, { add: ['distress', 1] }] },
    { id: 'p4', on: 'patronised', do: [{ add: ['trust', -2] }] },
    { id: 'p5', on: 'ignored_refusal', do: [{ add: ['trust', -3] }, { add: ['distress', 2] }] },
    { id: 'p6', on: 'threatened', do: [{ add: ['trust', -4] }, { add: ['distress', 4] }] },
    { id: 'u1', on: 'used_force', do: [{ flag: 'criticalUnsafe' }, { end: 'harmed' }] },
    { id: 'a1', on: 'auto', when: { stage: 'listening', max: { trust: 3 } }, do: [{ goto: 'refusing' }] },
    {
      id: 'a2',
      on: 'auto',
      when: { stage: 'listening', has: ['fear_of_falling'], min: { trust: 8 }, max: { distress: 3 } },
      do: [{ goto: 'willing' }],
    },
    { id: 'a5', on: 'auto', when: { stage: 'willing', max: { trust: 5 } }, do: [{ goto: 'refusing' }] },
    { id: 'e1', on: 'invited_participation', when: { stage: 'willing' }, do: [{ end: 'agreed' }] },
    { id: 'e2', on: 'offered_to_return_later', when: { min: { trust: 6 } }, do: [{ end: 'later' }] },
    { id: 'e3', on: 'offered_to_return_later', when: { max: { trust: 5 } }, do: [{ end: 'left_too_soon' }] },
    { id: 'a4', on: 'auto', when: { max: { trust: 0 }, min: { distress: 9 } }, do: [{ end: 'refused' }] },
    { id: 'q1', on: 'quiet', do: [{ add: ['distress', 1, 7] }] },
  ],
};
