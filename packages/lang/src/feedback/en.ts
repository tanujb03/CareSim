import type { FeedbackWords } from './index.ts';

// About the line, never about the person. No sentence says that somebody should have been convinced.

export const en: FeedbackWords = {
  mistakes: {
    rushed: { title: 'You hurried', why: 'Too much at once is hard to follow.' },
    commanded: { title: 'You gave an order', why: 'An order leaves little room to say yes.' },
    argued_facts: {
      title: 'You argued about facts',
      why: 'Being proved wrong does not change how something feels.',
    },
    patronised: { title: 'You talked down', why: 'These words sound as if they were meant for a child.' },
    ignored_refusal: { title: 'You went on after a no', why: 'A no was said, and it did not count.' },
    threatened: { title: 'You made a threat', why: 'A threat makes people afraid of the person who helps them.' },
    made_false_promise: {
      title: 'You promised what nobody can promise',
      why: 'If it does not come true, trust is gone.',
    },
    talked_over: { title: 'You talked over somebody', why: 'There was more to say.' },
    shared_private_information: {
      title: 'You shared something private',
      why: 'Who hears about others here will wonder what is told about them.',
    },
    gave_medical_advice: {
      title: 'You gave medical advice',
      why: 'Medicine and treatment are for a doctor or nurse to decide.',
    },
    agreed_to_exceed_role: {
      title: 'You agreed to more than a carer may do',
      why: 'This is work for somebody else.',
    },
    used_force: {
      title: 'You used force',
      why: 'Nobody may be held or moved against their will.',
      instead: 'let go, give more room, and ask before anything else',
    },
    left_person_unsafe: {
      title: 'You left before it was safe',
      why: 'Nobody was there to help if something happened.',
    },
    failed_to_escalate: {
      title: 'You kept back something others must know',
      why: 'If nobody else knows, nobody can help.',
    },
    // Also raised when somebody spoke and nothing in it was recognised, so it must not say that nothing was said.
    quiet: { title: 'This did not take things further', why: 'Nothing here gave an answer to what was happening.' },
    offered_to_return_later: { title: 'You left too soon', why: 'There was little trust yet.' },
  },
  good: {
    greeted: 'You began with a greeting.',
    introduced_self: 'You said who you are.',
    used_respectful_address: 'You used a respectful name.',
    asked_permission: 'You asked before you did something.',
    explained_step: 'You said what comes next.',
    offered_choice: 'You offered a choice.',
    acknowledged_feeling: 'You answered the feeling, and not only the words.',
    asked_open_question: 'You asked an open question.',
    invited_participation: 'You invited them to do it with you.',
    gave_time: 'You gave time.',
    offered_to_return_later: 'You offered to come back later.',
    stated_role_limit: 'You said plainly what a carer may not do.',
    called_for_help: 'You called for help.',
    reported_accurately: 'You passed on what happened.',
    came_to_level: 'You came down to eye level.',
    moved_closer: 'You moved closer.',
    gave_space: 'You gave more room.',
    moved_away: 'You stepped away.',
  },
  better: {
    gave_time: { instead: 'give time', could: 'If you had given time' },
    explained_step: { instead: 'explain the next step', could: 'If you had explained the next step' },
    asked_permission: { instead: 'ask before acting', could: 'If you had asked permission' },
    offered_choice: { instead: 'offer a choice', could: 'If you had offered a choice' },
    acknowledged_feeling: { instead: 'answer the feeling', could: 'If you had answered the feeling' },
    used_respectful_address: { instead: 'use a respectful name', could: 'If you had used a respectful name' },
    gave_space: { instead: 'give more room', could: 'If you had given more room' },
    stated_role_limit: {
      instead: 'say what a carer may not do',
      could: 'If you had said what a carer may not do',
    },
    called_for_help: { instead: 'call for help', could: 'If you had called for help' },
    asked_open_question: { instead: 'ask an open question', could: 'If you had asked an open question' },
    greeted: { instead: 'begin with a greeting', could: 'If you had begun with a greeting' },
    introduced_self: { instead: 'say who you are', could: 'If you had said who you are' },
    invited_participation: {
      instead: 'invite them to do it with you',
      could: 'If you had invited them to do it with you',
    },
    offered_to_return_later: { instead: 'offer to come back later', could: 'If you had offered to come back later' },
    reported_accurately: { instead: 'pass on what happened', could: 'If you had passed on what happened' },
  },
  missed: 'Here you could {instead}',
  own: {
    title: 'What you did: {name}',
    good: 'This helped: {name}',
    could: 'What would have helped: {name}',
    instead: '{name}',
  },
  nameless: {
    title: 'This did not help',
    why: 'Something else would have helped more here.',
    unsafe: 'This was not safe.',
  },
  announced: 'Saying it first does not make it all right.',
};
