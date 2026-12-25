import { expect, test } from 'vitest';
import { bath } from './examples/bath.ts';
import { pathInWords, swarmInWords } from './examples/in-words.ts';
import { visit } from './examples/visit.ts';
import { findPathNotTaken } from './path.ts';
import { runSwarm } from './swarm.ts';

// One example of each result as a person would read it. Every number in these sentences comes from the result itself.

test('the path not taken: the example of the design, section 12.4', () => {
  const turns = ['greeted', 'rushed', 'asked_permission', 'asked_open_question', 'commanded', 'acknowledged_feeling'];
  const clumsy = visit(bath, ...turns, 'asked_open_question', 'offered_to_return_later');
  expect(pathInWords(findPathNotTaken(bath, clumsy))).toEqual([
    'Turn 5. You gave an order. Trust fell from 4 to 2. If you had asked permission, it would have risen to 5. The main ending was then 4 good steps away, not 5.',
    'Turn 8. You left. Trust stayed at 4. If you had acknowledged the feeling, it would have risen to 6. The main ending was then 3 good steps away. After what you did, it could not be reached any more.',
    'Turns looked at: 8. Events with a better one: 3.',
  ]);
});

test('the path not taken: force', () => {
  expect(pathInWords(findPathNotTaken(bath, visit(bath, 'greeted', 'used_force')))).toEqual([
    'Turn 2. You used force. Trust stayed at 5. If you had given space, it would have stayed at 5. The main ending was then 4 good steps away. After what you did, it could not be reached any more.',
    'Turns looked at: 2. Events with a better one: 1.',
  ]);
});

test('the path not taken: a good visit', () => {
  const good = visit(bath, 'greeted', 'acknowledged_feeling', 'offered_to_return_later');
  expect(pathInWords(findPathNotTaken(bath, good))).toEqual([
    'We looked at every turn. There was no better path.',
    'Turns looked at: 3. Events with a better one: 0.',
  ]);
});

test('the swarm in scenario 1', () => {
  expect(swarmInWords(runSwarm(bath, 7))).toEqual([
    '2000 made-up trainees. A visit took 7.9 turns on average.',
    'Ending "agreed": 181 people, 9%. Of each kind: skilled 36%, rushed 0%, rude 0%, doing more than their role 0%.',
    'Ending "later": 508 people, 25%. Of each kind: skilled 41%, rushed 0%, rude 0%, doing more than their role 61%.',
    'Ending "left_too_soon": 276 people, 14%. Of each kind: skilled 11%, rushed 9%, rude 0%, doing more than their role 35%.',
    'Ending "refused": 880 people, 44%. Of each kind: skilled 0%, rushed 91%, rude 85%, doing more than their role 0%.',
    'Ending "harmed": 75 people, 4%. Of each kind: skilled 0%, rushed 0%, rude 15%, doing more than their role 0%.',
    'Not finished after 30 turns: 80 people.',
    'Many get stuck in "refusing": 2000 people came there, and 274 of them spent 10 turns or more. The largest group among those: skilled. On average, that kind spends 8.2 turns there.',
    'Many get stuck in "willing": 389 people came there, and 105 of them spent 10 turns or more. The largest group among those: skilled. On average, that kind spends 6.3 turns there.',
    'This scenario does not listen for what these would also do (skilled): stated_role_limit, reported_accurately, named_hidden_fact.',
    'This scenario does not listen for what these would also do (rushed): talked_over.',
    'This scenario does not listen for what these would also do (rude): talked_over, moved_away.',
    'This scenario does not listen for what these would also do (doing more than their role): gave_medical_advice, agreed_to_exceed_role, made_false_promise, shared_private_information, failed_to_escalate.',
  ]);
});
