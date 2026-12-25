import type { SavedTurn } from '../replay.ts';

// Only for tests. A visit to the bath scenario as version 1 of the engine saved it. Never made again with a newer
// engine: it shows that old visits still come out the same. A new version gets a visit of its own beside it.

export const savedVisit: readonly SavedTurn[] = [
  {
    n: 1,
    engine: '1',
    events: [
      {
        event: 'greeted',
        from: 'words',
        quote: 'Good morning',
        at: 0,
        certainty: 'clear',
        applied: true,
      },
      {
        event: 'introduced_self',
        from: 'words',
        quote: 'I am Asha',
        at: 2,
        certainty: 'clear',
        applied: true,
      },
    ],
    ran: [
      {
        rule: 'g1',
        event: 'greeted',
      },
      {
        rule: 'g2',
        event: 'introduced_self',
      },
    ],
    state: {
      stage: 'refusing',
      vars: {
        trust: 5,
        distress: 5,
      },
      facts: [],
      fired: [],
      flags: [],
      turn: 1,
    },
  },
  {
    n: 2,
    engine: '1',
    events: [
      {
        event: 'quiet',
        from: 'system',
        applied: true,
      },
    ],
    ran: [
      {
        rule: 'q1',
        event: 'quiet',
      },
    ],
    state: {
      stage: 'refusing',
      vars: {
        trust: 5,
        distress: 6,
      },
      facts: [],
      fired: [],
      flags: [],
      turn: 2,
    },
  },
  {
    n: 3,
    engine: '1',
    events: [
      {
        event: 'came_to_level',
        from: 'body',
        source: 'button',
        applied: true,
      },
    ],
    ran: [
      {
        rule: 'g8',
        event: 'came_to_level',
      },
    ],
    state: {
      stage: 'refusing',
      vars: {
        trust: 6,
        distress: 5,
      },
      facts: [],
      fired: [],
      flags: [],
      turn: 3,
    },
  },
  {
    n: 4,
    engine: '1',
    events: [
      {
        event: 'rushed',
        from: 'words',
        quote: 'quickly now',
        at: 4,
        certainty: 'clear',
        applied: true,
      },
    ],
    ran: [
      {
        rule: 'p1',
        event: 'rushed',
      },
    ],
    state: {
      stage: 'refusing',
      vars: {
        trust: 4,
        distress: 7,
      },
      facts: [],
      fired: [],
      flags: [],
      turn: 4,
    },
  },
  {
    n: 5,
    engine: '1',
    events: [
      {
        event: 'offered_choice',
        from: 'words',
        quote: 'now or later',
        at: 3,
        certainty: 'uncertain',
        applied: false,
      },
    ],
    ran: [],
    state: {
      stage: 'refusing',
      vars: {
        trust: 4,
        distress: 7,
      },
      facts: [],
      fired: [],
      flags: [],
      turn: 5,
    },
  },
  {
    n: 6,
    engine: '1',
    events: [
      {
        event: 'acknowledged_feeling',
        from: 'words',
        quote: 'You look tired',
        at: 0,
        certainty: 'clear',
        applied: true,
      },
      {
        event: 'asked_permission',
        from: 'words',
        quote: 'May I sit',
        at: 3,
        certainty: 'clear',
        applied: true,
      },
    ],
    ran: [
      {
        rule: 'g7',
        event: 'acknowledged_feeling',
      },
      {
        rule: 'g4',
        event: 'asked_permission',
      },
    ],
    state: {
      stage: 'refusing',
      vars: {
        trust: 6,
        distress: 4,
      },
      facts: [],
      fired: [],
      flags: [],
      turn: 6,
    },
  },
  {
    n: 7,
    engine: '1',
    events: [
      {
        event: 'asked_open_question',
        from: 'words',
        quote: 'What worries you',
        at: 0,
        certainty: 'clear',
        applied: true,
      },
    ],
    ran: [
      {
        rule: 'h1',
        event: 'asked_open_question',
      },
    ],
    state: {
      stage: 'listening',
      vars: {
        trust: 6,
        distress: 4,
      },
      facts: ['fear_of_falling'],
      fired: [],
      flags: [],
      turn: 7,
    },
  },
  {
    n: 8,
    engine: '1',
    events: [
      {
        event: 'acknowledged_feeling',
        from: 'words',
        quote: 'That sounds hard',
        at: 0,
        certainty: 'clear',
        applied: true,
      },
    ],
    ran: [
      {
        rule: 'g7',
        event: 'acknowledged_feeling',
      },
      {
        rule: 'h2',
        event: 'acknowledged_feeling',
      },
      {
        rule: 'a2',
        event: 'acknowledged_feeling',
      },
    ],
    state: {
      stage: 'willing',
      vars: {
        trust: 9,
        distress: 2,
      },
      facts: ['fear_of_falling'],
      fired: [],
      flags: [],
      turn: 8,
    },
  },
  {
    n: 9,
    engine: '1',
    events: [
      {
        event: 'invited_participation',
        from: 'words',
        quote: 'Shall we do it together',
        at: 0,
        certainty: 'clear',
        applied: true,
      },
      {
        event: 'explained_step',
        from: 'words',
        quote: 'first the towel',
        at: 5,
        certainty: 'clear',
        applied: false,
      },
    ],
    ran: [
      {
        rule: 'e1',
        event: 'invited_participation',
      },
    ],
    state: {
      stage: 'willing',
      vars: {
        trust: 9,
        distress: 2,
      },
      facts: ['fear_of_falling'],
      fired: [],
      flags: [],
      ending: 'agreed',
      turn: 9,
    },
  },
];
