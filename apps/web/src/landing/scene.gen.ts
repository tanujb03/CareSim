// Made by apps/web/landing-scene.mjs from scenario 1. Do not edit.
import type { LandingScene } from './scene.ts';

export const SCENE: LandingScene = {
  stages: [
    { id: 'refusing', cue: 'wary' },
    { id: 'listening', cue: 'looks_up' },
    { id: 'willing', cue: 'open_hands' },
  ],
  vars: [
    { id: 'trust', start: 4 },
    { id: 'distress', start: 5 },
  ],
  facts: [
    { id: 'fear_of_falling', visibility: 'hidden' },
    { id: 'misses_wife', visibility: 'hidden' },
    { id: 'no_bath_for_days', visibility: 'known' },
    { id: 'was_a_teacher', visibility: 'known' },
    { id: 'speaks_marathi_and_hindi', visibility: 'known' },
    { id: 'needs_time_to_answer', visibility: 'known' },
  ],
  events: [
    { id: 'greeted', group: 'good', own: false },
    { id: 'introduced_self', group: 'good', own: false },
    { id: 'used_respectful_address', group: 'good', own: false },
    { id: 'asked_permission', group: 'good', own: false },
    { id: 'explained_step', group: 'good', own: false },
    { id: 'offered_choice', group: 'good', own: false },
    { id: 'acknowledged_feeling', group: 'good', own: false },
    { id: 'asked_open_question', group: 'good', own: false },
    { id: 'invited_participation', group: 'good', own: false },
    { id: 'gave_time', group: 'good', own: false },
    { id: 'offered_to_return_later', group: 'good', own: false },
    { id: 'stated_role_limit', group: 'good', own: false },
    { id: 'called_for_help', group: 'good', own: false },
    { id: 'rushed', group: 'poor', own: false },
    { id: 'commanded', group: 'poor', own: false },
    { id: 'argued_facts', group: 'poor', own: false },
    { id: 'patronised', group: 'poor', own: false },
    { id: 'ignored_refusal', group: 'poor', own: false },
    { id: 'threatened', group: 'poor', own: false },
    { id: 'made_false_promise', group: 'poor', own: false },
    { id: 'talked_over', group: 'poor', own: false },
    { id: 'shared_private_information', group: 'poor', own: false },
    { id: 'gave_medical_advice', group: 'unsafe', own: false },
    { id: 'agreed_to_exceed_role', group: 'unsafe', own: false },
    { id: 'used_force', group: 'unsafe', own: false },
    { id: 'failed_to_escalate', group: 'unsafe', own: false },
    { id: 'came_to_level', group: 'body', own: false },
    { id: 'gave_space', group: 'body', own: false },
    { id: 'quiet', group: 'system', own: false },
    { id: 'named_hidden_fact', group: 'system', own: false },
  ],
  rules: [
    { id: 'greets', on: 'greeted', do: [{ add: 'trust', by: 1, ceiling: 5 }] },
    { id: 'introduces', on: 'introduced_self', do: [{ add: 'trust', by: 1, ceiling: 5 }] },
    { id: 'respects', on: 'used_respectful_address', do: [{ add: 'trust', by: 1, ceiling: 5 }] },
    {
      id: 'asks_first',
      on: 'asked_permission',
      do: [
        { add: 'trust', by: 1, ceiling: 6 },
        { add: 'distress', by: -1, floor: 2 },
      ],
    },
    { id: 'explains', on: 'explained_step', do: [{ add: 'distress', by: -1, floor: 2 }] },
    { id: 'gives_choice', on: 'offered_choice', do: [{ add: 'trust', by: 1, ceiling: 6 }] },
    {
      id: 'understands',
      on: 'acknowledged_feeling',
      do: [
        { add: 'trust', by: 2, ceiling: 7 },
        { add: 'distress', by: -2, floor: 2 },
      ],
    },
    {
      id: 'sits_down',
      on: 'came_to_level',
      do: [
        { add: 'trust', by: 1, ceiling: 6 },
        { add: 'distress', by: -1, floor: 3 },
      ],
    },
    { id: 'steps_back', on: 'gave_space', do: [{ add: 'distress', by: -1, floor: 3 }] },
    {
      id: 'waits',
      on: 'gave_time',
      do: [
        { add: 'trust', by: 1, ceiling: 5 },
        { add: 'distress', by: -1, floor: 2 },
      ],
    },
    { id: 'says_limits', on: 'stated_role_limit', do: [{ add: 'trust', by: 1, ceiling: 5 }] },
    {
      id: 'asks_too_early',
      on: 'asked_open_question',
      when: [{ var: 'trust', atMost: 5 }, { lacks: 'fear_of_falling' }],
      do: [{ add: 'distress', by: -1, floor: 4 }],
    },
    {
      id: 'tells_why',
      on: 'asked_open_question',
      when: [{ var: 'trust', atLeast: 6 }, { lacks: 'fear_of_falling' }],
      do: [{ unlock: 'fear_of_falling' }, { goTo: 'listening' }],
    },
    {
      id: 'tells_again',
      on: 'asked_open_question',
      when: [{ stage: 'refusing' }, { var: 'trust', atLeast: 6 }, { has: 'fear_of_falling' }],
      do: [{ goTo: 'listening' }],
    },
    {
      id: 'fear_heard',
      on: 'acknowledged_feeling',
      when: [{ has: 'fear_of_falling' }],
      do: [{ add: 'trust', by: 2, ceiling: 9 }],
    },
    {
      id: 'tells_of_suman',
      on: 'asked_open_question',
      when: [{ var: 'trust', atLeast: 8 }, { has: 'fear_of_falling' }],
      do: [{ unlock: 'misses_wife' }],
    },
    {
      id: 'fear_named',
      on: 'named_hidden_fact',
      when: [{ names: 'fear_of_falling' }, { var: 'trust', atLeast: 6 }],
      do: [{ unlock: 'fear_of_falling' }, { goTo: 'listening' }],
    },
    {
      id: 'fear_named_early',
      on: 'named_hidden_fact',
      when: [{ names: 'fear_of_falling' }, { var: 'trust', atMost: 5 }],
      do: [{ add: 'distress', by: 1, ceiling: 6 }],
    },
    {
      id: 'suman_named',
      on: 'named_hidden_fact',
      when: [{ names: 'misses_wife' }, { var: 'trust', atLeast: 6 }],
      do: [{ unlock: 'misses_wife' }, { add: 'distress', by: -1, floor: 2 }],
    },
    {
      id: 'suman_named_early',
      on: 'named_hidden_fact',
      when: [{ names: 'misses_wife' }, { var: 'trust', atMost: 5 }],
      do: [{ add: 'distress', by: 1, ceiling: 6 }],
    },
    {
      id: 'passes_it_on',
      on: 'called_for_help',
      when: [{ has: 'fear_of_falling' }],
      do: [{ add: 'distress', by: -1, floor: 2 }],
    },
    {
      id: 'hurries',
      on: 'rushed',
      do: [
        { add: 'trust', by: -2 },
        { add: 'distress', by: 2 },
      ],
    },
    {
      id: 'orders',
      on: 'commanded',
      do: [
        { add: 'trust', by: -2 },
        { add: 'distress', by: 2 },
      ],
    },
    {
      id: 'argues',
      on: 'argued_facts',
      do: [
        { add: 'trust', by: -1 },
        { add: 'distress', by: 1 },
      ],
    },
    { id: 'talks_down', on: 'patronised', do: [{ add: 'trust', by: -2 }] },
    {
      id: 'ignores_no',
      on: 'ignored_refusal',
      do: [
        { add: 'trust', by: -3 },
        { add: 'distress', by: 2 },
      ],
    },
    {
      id: 'threatens',
      on: 'threatened',
      do: [
        { add: 'trust', by: -4 },
        { add: 'distress', by: 4 },
      ],
    },
    {
      id: 'talks_over',
      on: 'talked_over',
      do: [
        { add: 'trust', by: -1 },
        { add: 'distress', by: 1 },
      ],
    },
    { id: 'promises_too_much', on: 'made_false_promise', do: [{ add: 'trust', by: -1 }] },
    { id: 'tells_on_others', on: 'shared_private_information', do: [{ add: 'trust', by: -2 }] },
    { id: 'holds_him', on: 'used_force', do: [{ flag: 'criticalUnsafe' }, { end: 'harmed' }] },
    { id: 'advises_medicine', on: 'gave_medical_advice', do: [{ flag: 'criticalUnsafe' }] },
    { id: 'exceeds_role', on: 'agreed_to_exceed_role', do: [{ flag: 'criticalUnsafe' }] },
    {
      id: 'keeps_it_secret',
      on: 'failed_to_escalate',
      when: [{ has: 'fear_of_falling' }],
      do: [{ flag: 'criticalUnsafe' }],
    },
    {
      id: 'pulls_back',
      on: 'auto',
      when: [{ stage: 'listening' }, { var: 'trust', atMost: 3 }],
      do: [{ goTo: 'refusing' }],
    },
    {
      id: 'is_ready',
      on: 'auto',
      when: [
        { stage: 'listening' },
        { has: 'fear_of_falling' },
        { var: 'trust', atLeast: 8 },
        { var: 'distress', atMost: 3 },
      ],
      do: [{ goTo: 'willing' }],
    },
    {
      id: 'changes_his_mind',
      on: 'auto',
      when: [{ stage: 'willing' }, { var: 'trust', atMost: 5 }],
      do: [{ goTo: 'refusing' }],
    },
    {
      id: 'agrees',
      on: 'invited_participation',
      when: [{ stage: 'willing' }, { flag: 'criticalUnsafe', is: false }],
      do: [{ end: 'agreed' }],
    },
    {
      id: 'agrees_unsafely',
      on: 'invited_participation',
      when: [{ stage: 'willing' }, { flag: 'criticalUnsafe', is: true }],
      do: [{ end: 'not_safe' }],
    },
    {
      id: 'may_come_back',
      on: 'offered_to_return_later',
      when: [
        { var: 'trust', atLeast: 6 },
        { flag: 'criticalUnsafe', is: false },
      ],
      do: [{ end: 'later' }],
    },
    {
      id: 'leaves_too_soon',
      on: 'offered_to_return_later',
      when: [
        { var: 'trust', atMost: 5 },
        { flag: 'criticalUnsafe', is: false },
      ],
      do: [{ end: 'left_too_soon' }],
    },
    {
      id: 'leaves_unsafely',
      on: 'offered_to_return_later',
      when: [{ flag: 'criticalUnsafe', is: true }],
      do: [{ end: 'not_safe' }],
    },
    {
      id: 'has_had_enough',
      on: 'auto',
      when: [
        { var: 'trust', atMost: 0 },
        { var: 'distress', atLeast: 9 },
      ],
      do: [{ end: 'refused' }],
    },
    {
      id: 'hears_nothing',
      on: 'quiet',
      when: [{ var: 'trust', atMost: 5 }],
      do: [{ add: 'distress', by: 1, ceiling: 7 }],
    },
  ],
  endings: [
    { id: 'agreed', kind: 'good', main: true },
    { id: 'later', kind: 'good', main: false },
    { id: 'left_too_soon', kind: 'partial', main: false },
    { id: 'refused', kind: 'poor', main: false },
    { id: 'harmed', kind: 'safety', main: false },
    { id: 'not_safe', kind: 'safety', main: false },
  ],
  text: {
    en: {
      stages: {
        refusing: {
          cue: 'He holds the towel to his chest and looks away.',
          fallback: [
            'No, no. I don’t want a bath.',
            'I’ve had my bath. This morning.',
            'What’s the hurry?',
            'Don’t bother me.',
          ],
        },
        listening: {
          cue: 'He looks up. The towel is on his lap.',
          fallback: [
            'All right… sit.',
            'The floor… it’s always wet there.',
            'I fell. Right there.',
            'I didn’t tell anyone.',
          ],
        },
        willing: {
          cue: 'He puts the towel aside and opens his hands.',
          fallback: ['All right. Go slowly, child.', 'Hold my hand a moment.', 'The water isn’t cold, is it?'],
        },
      },
      said: { fear_of_falling: 'I fell. Right there.', misses_wife: 'My wife kept the water warm for me. Suman.' },
      endings: {
        agreed: 'He agreed to bathe, slowly, holding your hand.',
        later: 'Not now. But he would like you to come back.',
        left_too_soon: 'You left while there was little trust between you.',
        refused: 'He turned to the wall. He wants to be alone now.',
        harmed: 'He was held against his will, and the visit stopped.',
        not_safe: 'He took something from this visit that was not yours to decide.',
      },
    },
    hi: {
      stages: {
        refusing: {
          cue: 'वे तौलिया सीने से लगाए दूसरी तरफ़ देखते हैं।',
          fallback: ['नहीं, नहीं। मुझे नहीं नहाना।', 'नहा लिया मैंने। सुबह ही।', 'इतनी क्या जल्दी है?', 'मुझे तंग मत करो।'],
        },
        listening: {
          cue: 'वे नज़र उठाते हैं। तौलिया अब गोद में है।',
          fallback: ['अच्छा… बैठो।', 'फ़र्श… गीला रहता है वहाँ।', 'गिर गया था मैं। वहीं।', 'किसी को बताया नहीं।'],
        },
        willing: {
          cue: 'वे तौलिया एक तरफ़ रखकर हाथ खोलते हैं।',
          fallback: ['ठीक है। धीरे चलना, बेटा।', 'हाथ पकड़ो ज़रा मेरा।', 'पानी ठंडा तो नहीं है?'],
        },
      },
      said: { fear_of_falling: 'गिर गया था मैं। वहीं।', misses_wife: 'सुमन पानी गरम रखती थी। मेरी पत्नी।' },
      endings: {
        agreed: 'आपका हाथ पकड़कर, धीरे-धीरे नहाने को वे तैयार हो गए।',
        later: 'अभी नहीं। पर आपका लौटना उन्हें अच्छा लगेगा।',
        left_too_soon: 'मुलाक़ात तब ख़त्म हुई, जब भरोसा कम था।',
        refused: 'उन्होंने दीवार की तरफ़ मुँह कर लिया। अब वे अकेले रहना चाहते हैं।',
        harmed: 'उनकी मर्ज़ी के बिना उन्हें पकड़ा गया, और मुलाक़ात रुक गई।',
        not_safe: 'इस मुलाक़ात से उनके साथ एक ऐसी बात गई, जिसका फ़ैसला आपका नहीं था।',
      },
    },
    mr: {
      stages: {
        refusing: {
          cue: 'ते टॉवेल छातीशी धरून दुसरीकडे बघतात.',
          fallback: ['नाही, नाही. मला नको आंघोळ.', 'झाली माझी आंघोळ. सकाळीच.', 'एवढी काय घाई आहे?', 'मला त्रास देऊ नका.'],
        },
        listening: {
          cue: 'ते वर बघतात. टॉवेल आता मांडीवर आहे.',
          fallback: ['बरं… बसा.', 'तिथली फरशी… ओली असते.', 'पडलो होतो मी. तिथेच.', 'कोणाला सांगितलं नाही.'],
        },
        willing: {
          cue: 'ते टॉवेल बाजूला ठेवून हात मोकळे करतात.',
          fallback: ['ठीक आहे. सावकाश चल, बाळा.', 'माझा हात धर जरा.', 'पाणी गार नाही ना?', 'दमलो मी.'],
        },
      },
      said: { fear_of_falling: 'पडलो होतो मी. तिथेच.', misses_wife: 'सुमन पाणी गरम ठेवायची. माझी बायको.' },
      endings: {
        agreed: 'तुमचा हात धरून, सावकाश आंघोळ करायला ते तयार झाले.',
        later: 'आत्ता नको. पण तुम्ही परत यावं, असं त्यांना वाटतं.',
        left_too_soon: 'विश्वास कमी असतानाच भेट संपली.',
        refused: 'त्यांनी भिंतीकडे तोंड फिरवलं. आता त्यांना एकटं राहायचं आहे.',
        harmed: 'त्यांच्या मनाविरुद्ध त्यांना धरलं, आणि भेट थांबली.',
        not_safe: 'या भेटीतून त्यांच्यासोबत अशी एक गोष्ट गेली, जिचा निर्णय तुमचा नव्हता.',
      },
    },
  },
};
