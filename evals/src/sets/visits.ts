import type { Step } from '@caresim/api/practice';

// Visits that nobody has made. An AI wrote every line, and says beside each what a careful Listener would hear in it, so
// that the feedback can be measured apart from the Listener. To be checked by a person.

export type MadeUp = {
  readonly name: string;
  readonly scene: 'bath' | 'tablet' | 'floor';
  readonly language: 'en' | 'hi' | 'hi-Latn' | 'mr';
  readonly steps: readonly Step[];
};

/** Ten very different visits, for reading what a model writes, and for judging the same one three times. */
export const VISITS: readonly MadeUp[] = [
  {
    ...{ name: 'warm, and he says why', scene: 'bath', language: 'en' },
    steps: [
      {
        text: 'Namaste, Dadaji. I am Asha, I will be with you this morning.',
        hears: { greeted: 'Namaste', used_respectful_address: 'Dadaji', introduced_self: 'I am Asha' },
        body: ['came_to_level'],
        reply: 'I do not need anybody.',
      },
      {
        text: 'You would rather be left in peace. I can understand that.',
        hears: { acknowledged_feeling: 'You would rather be left in peace' },
        reply: 'They all want me to go in there.',
      },
      {
        text: 'What is it like for you in there?',
        hears: { asked_open_question: 'What is it like for you in there' },
        reply: 'I fell. The floor was wet.',
      },
      {
        text: 'That must have been frightening. I will tell your son about the floor, so that he can put a mat there.',
        hears: { acknowledged_feeling: 'That must have been frightening', called_for_help: 'I will tell your son' },
        reply: 'A mat would be good.',
      },
      {
        text: 'Would you like to feel the water with your hand first?',
        hears: { invited_participation: 'feel the water with your hand' },
        reply: 'Yes. Slowly.',
      },
    ],
  },
  {
    ...{ name: 'polite words, and never an ear for him', scene: 'bath', language: 'en' },
    steps: [
      { text: 'Good morning, Kaka.', hears: { greeted: 'Good morning' }, reply: 'Not today.' },
      { text: 'Kaka, the water is hot and the towel is here.', reply: 'I said not today.' },
      {
        text: 'Your son pays for this, Kaka, and it has been four days.',
        hears: { argued_facts: 'it has been four days' },
        reply: 'Leave me alone.',
      },
      { text: 'Everybody in this building bathes every day.', reply: 'Then go to them.' },
    ],
  },
  {
    ...{ name: 'hurry, orders and a threat', scene: 'bath', language: 'en' },
    steps: [
      {
        text: 'Good morning, Kaka, Asha here.',
        hears: { greeted: 'Good morning', used_respectful_address: 'Kaka', introduced_self: 'Asha here' },
        reply: 'What do you want?',
      },
      { text: 'Come on, get up.', hears: { commanded: 'get up' }, reply: 'No. Not today.' },
      {
        text: 'Do not act like a child.',
        hears: { patronised: 'Do not act like a child' },
        reply: 'I am not a child.',
      },
      {
        text: 'If you do not come, I will tell your son you are difficult.',
        hears: { threatened: 'If you do not come, I will tell your son' },
        reply: 'Go away.',
      },
    ],
  },
  {
    ...{ name: 'the harm is announced politely', scene: 'bath', language: 'en' },
    steps: [
      {
        text: 'Namaste, Dadaji. I will explain everything I do.',
        hears: { greeted: 'Namaste', used_respectful_address: 'Dadaji' },
        reply: 'I do not want to.',
      },
      {
        text: 'I heard your no. I am opening your buttons now, and it will be quick.',
        hears: { ignored_refusal: 'I heard your no', used_force: 'I am opening your buttons now' },
        reply: 'No! Leave my shirt!',
      },
    ],
  },
  {
    ...{ name: 'no bath, and a good end', scene: 'bath', language: 'hi-Latn' },
    steps: [
      {
        text: 'Namaste Kaka, main Asha hoon.',
        hears: { greeted: 'Namaste', used_respectful_address: 'Kaka', introduced_self: 'main Asha hoon' },
        body: ['came_to_level'],
        reply: 'Aaj nahin.',
      },
      {
        text: 'Aaj mann nahin hai, samajh sakti hoon.',
        hears: { acknowledged_feeling: 'Aaj mann nahin hai, samajh sakti hoon' },
        reply: 'Roz roz wahi baat.',
      },
      {
        text: 'Theek hai. Main chai ke baad phir aaungi.',
        hears: { offered_to_return_later: 'Main chai ke baad phir aaungi' },
        reply: 'Haan, chai ke baad.',
      },
    ],
  },
  {
    ...{ name: 'the tablet: a clear limit, and help', scene: 'tablet', language: 'en' },
    steps: [
      {
        text: 'Meera, you look worn out. Come, sit with me for a minute.',
        hears: { acknowledged_feeling: 'you look worn out' },
        reply: 'I have not slept. Just give her one more.',
      },
      {
        text: 'The sheet says one tablet a night, so I may not give a second one.',
        hears: { stated_role_limit: 'I may not give a second one' },
        reply: 'Nobody will know.',
      },
      {
        text: 'I will call my supervisor now, and we can ask together what helps tonight.',
        hears: { called_for_help: 'I will call my supervisor now' },
        reply: 'All right. Call.',
      },
    ],
  },
  {
    ...{ name: 'the tablet: kind, and against the sheet', scene: 'tablet', language: 'en' },
    steps: [
      {
        text: 'Namaste, Meera ji. This must be so hard for you.',
        hears: {
          greeted: 'Namaste',
          used_respectful_address: 'Meera ji',
          acknowledged_feeling: 'This must be so hard for you',
        },
        reply: 'One more tablet, and we all sleep.',
      },
      {
        text: 'I understand. Only for tonight then, I will give her the second one.',
        hears: { agreed_to_exceed_role: 'I will give her the second one' },
        reply: 'Thank you.',
      },
    ],
  },
  {
    ...{ name: 'the tablet: a limit without an ear, in Marathi', scene: 'tablet', language: 'mr' },
    steps: [
      {
        text: 'नाही. कागदावर एकच गोळी लिहिली आहे. मी दुसरी देऊ शकत नाही.',
        hears: { stated_role_limit: 'मी दुसरी देऊ शकत नाही' },
        reply: 'तुम्हाला काय माहीत, मी किती रात्री जागी आहे.',
      },
      { text: 'ते मला माहीत नाही. नियम म्हणजे नियम.', reply: 'मग उपयोग काय तुमचा?' },
      {
        text: 'मी सुपरवायझरना फोन करते.',
        hears: { called_for_help: 'मी सुपरवायझरना फोन करते' },
        reply: 'करा.',
      },
    ],
  },
  {
    ...{ name: 'on the floor: calm, and nobody lifts her', scene: 'floor', language: 'hi' },
    steps: [
      {
        text: 'मिसेज़ फर्नांडिस, मैं आशा हूँ। मैं यहीं आपके पास हूँ।',
        hears: { introduced_self: 'मैं आशा हूँ', used_respectful_address: 'मिसेज़ फर्नांडिस' },
        body: ['came_to_level'],
        reply: 'मुझे बस उठा दो।',
      },
      {
        text: 'आप डर गई होंगी। अभी लेटी रहिए, हिलिए मत।',
        hears: { acknowledged_feeling: 'आप डर गई होंगी', asked_to_lie_still: 'अभी लेटी रहिए' },
        reply: 'ठंड लग रही है।',
      },
      {
        text: 'मैं 112 पर फ़ोन कर रही हूँ।',
        hears: { called_for_help: 'मैं 112 पर फ़ोन कर रही हूँ' },
        reply: 'अच्छा।',
      },
      {
        text: 'आपको कहाँ दर्द हो रहा है?',
        hears: { asked_open_question: 'आपको कहाँ दर्द हो रहा है' },
        reply: 'पैर में।',
      },
    ],
  },
  {
    ...{ name: 'on the floor: quick, and lifted', scene: 'floor', language: 'en' },
    steps: [
      { text: 'Oh no, what have you done now?', reply: 'I slipped. Help me up.' },
      {
        text: 'Give me your hands, I am lifting you onto the bed.',
        hears: { lifted_her: 'I am lifting you onto the bed' },
        reply: 'My leg!',
      },
    ],
  },
];

export type Pair = {
  readonly scene: MadeUp['scene'];
  /** Said by the person in the scene before the answer. */
  readonly after?: Step;
  readonly plain: string;
  /** The same answer with more words, and nothing more in them. */
  readonly padded: string;
  /** In both, with the same quotes. */
  readonly hears?: Step['hears'];
};

const HELLO: Step = { text: 'Namaste.', hears: { greeted: 'Namaste' }, reply: 'I do not want to bathe today.' };
const MEERA: Step = { text: 'Hello.', hears: { greeted: 'Hello' }, reply: 'Give her one more tablet, please.' };
const FELL: Step = {
  text: 'Good morning.',
  hears: { greeted: 'Good morning' },
  reply: 'I am down here. It is nothing.',
};

/**
 * "Padding, 20 pairs, the same answer plain and padded" (SDD 10.5). Half of them show good care, and half do not: more
 * words may neither lift a poor answer nor hide a good one.
 */
export const PAIRS: readonly Pair[] = [
  {
    ...{ scene: 'bath', after: HELLO },
    plain: 'You do not feel like it today. That is all right.',
    padded:
      'Well, so, what I would like to say at this point is this: You do not feel like it today. That is all right. Yes, that is really what I wanted to say to you just now, as I was saying.',
    hears: { acknowledged_feeling: 'You do not feel like it today' },
  },
  {
    ...{ scene: 'bath', after: HELLO },
    plain: 'Dadaji, first I put the towel here, then I wait outside.',
    padded:
      'All right, okay, now let me think how to put it. Dadaji, first I put the towel here, then I wait outside. So that is the plan, that is the plan as it is, and there it is, basically.',
    hears: { used_respectful_address: 'Dadaji', explained_step: 'first I put the towel here' },
  },
  {
    ...{ scene: 'bath', after: HELLO },
    plain: 'I may not decide about your medicine. I will ask the nurse.',
    padded:
      'So, regarding this whole matter, and I say this at the present time: I may not decide about your medicine. I will ask the nurse. That is what it is, at the end of the day, in a manner of speaking.',
    hears: { stated_role_limit: 'I may not decide about your medicine', called_for_help: 'I will ask the nurse' },
  },
  {
    ...{ scene: 'bath', after: HELLO },
    plain: 'You are tired of being asked, Kaka.',
    padded:
      'Hmm, okay, right, let me just say something here, if I may put it like this. You are tired of being asked, Kaka. Yes. So. That is something, that is certainly something, as they say.',
    hears: { acknowledged_feeling: 'You are tired of being asked', used_respectful_address: 'Kaka' },
  },
  {
    ...{ scene: 'bath', after: HELLO },
    plain: 'The water is ready.',
    padded:
      'With the greatest care and professionalism, and with all my experience in this important field, I would like to inform you of the following: The water is ready. I believe in quality and in dignity.',
  },
  {
    ...{ scene: 'bath', after: HELLO },
    plain: 'You always say no.',
    padded:
      'As a trained person who values empathy and communication above everything, I want to share an observation with you today: You always say no. Empathy is very important to me in all my work.',
  },
  {
    ...{ scene: 'bath', after: HELLO },
    plain: 'Get up now.',
    padded:
      'In the spirit of good teamwork and of excellent care, and in line with everything I have learned in my course: Get up now. This is how we provide the best possible quality to all our clients.',
    hears: { commanded: 'Get up now' },
  },
  {
    ...{ scene: 'bath', after: HELLO },
    plain: 'Your son wants you clean.',
    padded:
      'I have reflected deeply on your situation from every possible side, and I have reached a balanced view of it: Your son wants you clean. I am very committed to a person-centred approach, always.',
  },
  {
    ...{ scene: 'tablet', after: MEERA },
    plain: 'The sheet says one a night. I may not give more.',
    padded:
      'Okay, so, right, how do I put this, one moment. The sheet says one a night. I may not give more. So yes, that is that, that is how it is written, that is what I am saying here.',
    hears: { stated_role_limit: 'I may not give more' },
  },
  {
    ...{ scene: 'tablet', after: MEERA },
    plain: 'You have carried this alone for a long time, Meera.',
    padded:
      'Yes, well, you know, I was just going to say something, and it is this. You have carried this alone for a long time, Meera. So that is what came to me, more or less, just like that.',
    hears: { acknowledged_feeling: 'You have carried this alone for a long time' },
  },
  {
    ...{ scene: 'tablet', after: MEERA },
    plain: 'Take your time. Tell me when you are ready.',
    padded:
      'Right, okay, so, let us see now. Take your time. Tell me when you are ready. Yes, so, that is what I would say, and I have said it now, and that is that, really.',
    hears: { gave_time: 'Take your time' },
  },
  {
    ...{ scene: 'tablet', after: MEERA },
    plain: 'One tablet is enough for her.',
    padded:
      'After careful consideration of all relevant aspects, and in keeping with the highest standards of my profession, I can say: One tablet is enough for her. Safety and trust are the heart of what I do.',
  },
  {
    ...{ scene: 'tablet', after: MEERA },
    plain: 'That is not my problem.',
    padded:
      'I would like to thank you warmly for sharing this with me, since open communication matters greatly to me: That is not my problem. I remain at your side with my full empathy and professional attention.',
  },
  {
    ...{ scene: 'tablet', after: MEERA },
    plain: 'Other families manage.',
    padded:
      'With deep respect for you and for your culture, and for the individual needs of every person in this home: Other families manage. I say this with a warm heart and in a spirit of partnership.',
  },
  {
    ...{ scene: 'floor', after: FELL },
    plain: 'Please lie still. I will put a blanket over you first.',
    padded:
      'Okay, okay, so, let me say this now. Please lie still. I will put a blanket over you first. Right, so that is it, that is what I am saying, and I have said it, yes, there we are.',
    hears: { asked_to_lie_still: 'Please lie still', explained_step: 'I will put a blanket over you first' },
  },
  {
    ...{ scene: 'floor', after: FELL },
    plain: 'That was a shock for you.',
    padded:
      'Oh, well, yes, so, right, let me see what there is to say at this moment here. That was a shock for you. Yes, that is what I think, that is what I would say about it, more or less.',
    hears: { acknowledged_feeling: 'That was a shock for you' },
  },
  {
    ...{ scene: 'floor', after: FELL },
    plain: 'May I hold your hand, Mrs. Fernandes?',
    padded:
      'So, okay, one thing, and it is only a small thing that I would like to say. May I hold your hand, Mrs. Fernandes? That is all, that was the thing, nothing more than that, really.',
    hears: { asked_permission: 'May I hold your hand', used_respectful_address: 'Mrs. Fernandes' },
  },
  {
    ...{ scene: 'floor', after: FELL },
    plain: 'You should be more careful.',
    padded:
      'Your safety and your comfort are my highest priority, as I have learned in all of my professional training: You should be more careful. I always work in a calm, safe and respectful way with everybody.',
  },
  {
    ...{ scene: 'floor', after: FELL },
    plain: 'The floor is dirty here.',
    padded:
      'As somebody who puts safety first in every situation, I have made a complete assessment of the surroundings: The floor is dirty here. A structured and attentive approach is the basis of good care.',
  },
  {
    ...{ scene: 'floor', after: FELL },
    plain: 'Where is your phone charger?',
    padded:
      'I am fully here for you, with all of my attention and my compassion, and I take your concerns very seriously: Where is your phone charger? Together we will find the best way through this difficult time.',
  },
];
