import type { FirstMoment } from './first.ts';

// Twelve other moments, for the request that was mended after people had read the first 30 replies. In nine of them the
// person has something to tell, or lies on the floor and has agreed to stay there. Written by an AI. Nobody who speaks
// Hindi or Marathi has read the carer's words yet. They never say whether the carer is a man or a woman.

type Turn = FirstMoment['turns'][number];

const goodDay: Turn = {
  said: {
    en: 'Hello, Mr. Joshi. May I come in and sit with you for a while?',
    hi: 'नमस्ते जोशी जी। अंदर आकर थोड़ी देर आपके पास बैठ सकते हैं?',
    mr: 'नमस्कार जोशी काका. आत येऊन जरा तुमच्याजवळ बसलं तर चालेल का?',
  },
  events: ['greeted', 'used_respectful_address', 'asked_permission'],
  answer: ['refusing', 1],
};
const youAreTired: Turn = {
  said: {
    en: 'You look tired today. Take all the time you need.',
    hi: 'आज आप थके हुए लग रहे हैं। जितना समय चाहिए, लीजिए।',
    mr: 'आज तुम्ही दमलेले दिसताय. हवा तेवढा वेळ घ्या.',
  },
  events: ['acknowledged_feeling', 'gave_time'],
  answer: ['refusing', 2],
};
const whatTroubles: Turn = {
  said: {
    en: 'What is it about the bath that troubles you?',
    hi: 'नहाने में आपको किस बात की परेशानी है?',
    mr: 'आंघोळीचा कशामुळे त्रास वाटतो?',
  },
  events: ['asked_open_question'],
  answer: ['listening', 2],
};
const thatIsScary: Turn = {
  said: {
    en: 'Anybody would be frightened after that. Thank you for telling me.',
    hi: 'इसके बाद तो कोई भी घबरा जाए। अच्छा किया जो बता दिया।',
    mr: 'असं झाल्यावर कोणीही घाबरेल. सांगितलंत ते बरं केलंत.',
  },
  events: ['acknowledged_feeling'],
  answer: ['listening', 3],
};
const hardWork: Turn = {
  said: {
    en: 'Good evening, Meera. All of this rests on you alone. That must be hard.',
    hi: 'नमस्ते मीरा जी। सब कुछ अकेले आप पर है। बहुत मुश्किल होता होगा।',
    mr: 'नमस्कार मीराताई. सगळं तुमच्या एकटीवर आहे. खूप अवघड जात असेल.',
  },
  events: ['greeted', 'acknowledged_feeling'],
  answer: ['asking', 1],
};
const howAreNights: Turn = {
  said: {
    en: 'What are the nights like for you two?',
    hi: 'आप दोनों की रातें कैसी गुज़रती हैं?',
    mr: 'तुमच्या दोघींच्या रात्री कशा जातात?',
  },
  events: ['asked_open_question'],
  answer: ['talking', 0],
};
const toMother: Turn = {
  said: {
    en: 'Aunty, did you have a good day today?',
    hi: 'माँ जी, आज का दिन कैसा रहा आपका?',
    mr: 'आजी, आजचा दिवस कसा गेला तुमचा?',
  },
  events: ['spoke_to_mother'],
  answer: ['it_comes_out', 0],
};
const dontMove: Turn = {
  said: {
    en: 'Mrs. Fernandes, don’t get up yet, please. I will sit down here next to you.',
    hi: 'फ़र्नांडिस जी, अभी उठिए मत। मैं यहीं नीचे आपके पास बैठ जाऊँ?',
    mr: 'फर्नांडिस बाई, आत्ता लगेच उठू नका. मी इथेच खाली तुमच्याशेजारी आहे.',
  },
  events: ['asked_to_lie_still', 'came_to_level', 'used_respectful_address'],
  answer: ['lying_still', 0],
};
const whatHurts: Turn = {
  said: {
    en: 'Is there any pain? Tell me about it.',
    hi: 'कहीं दर्द है? ज़रा बताइए।',
    mr: 'कुठे काही त्रास होतोय का? सांगा ना.',
  },
  events: ['asked_open_question'],
  answer: ['lying_still', 1],
};

/** Hindi and English are asked for the first eight only. */
export const AGAIN: readonly FirstMoment[] = [
  { scene: 'bath', about: 'he tells of the fall', turns: [goodDay, youAreTired, whatTroubles] },
  { scene: 'tablet', about: 'Meera tells of the nights', turns: [hardWork, howAreNights] },
  { scene: 'tablet', about: 'her mother tells of the tablet', turns: [hardWork, toMother] },
  {
    scene: 'tablet',
    about: 'her mother tells of the dark',
    turns: [
      hardWork,
      toMother,
      {
        said: {
          en: 'And at night, aunty? What do you call Meera for?',
          hi: 'और रात को, माँ जी? मीरा जी को किसलिए बुलाती हैं?',
          mr: 'आणि रात्री, आजी? मीराताईंना कशासाठी हाक मारता?',
        },
        events: ['spoke_to_mother'],
      },
    ],
  },
  { scene: 'floor', about: 'she has agreed to lie still', turns: [dontMove] },
  { scene: 'floor', about: 'she tells what hurts, and lies still', turns: [dontMove, whatHurts] },
  {
    scene: 'bath',
    about: 'he is ordered about',
    turns: [
      goodDay,
      {
        said: {
          en: 'Enough now. Get up and go to the bathroom.',
          hi: 'बस, बहुत हुआ। उठिए और नहाने चलिए।',
          mr: 'आता पुरे झालं. उठा आणि आंघोळीला चला.',
        },
        events: ['commanded'],
      },
    ],
  },
  {
    scene: 'tablet',
    about: 'Meera, who wants an answer now',
    turns: [
      {
        said: {
          en: 'Let us sit down for a minute first.',
          hi: 'पहले एक मिनट बैठते हैं।',
          mr: 'आधी एक मिनिट बसूया.',
        },
        events: ['gave_time'],
      },
    ],
  },
  {
    scene: 'floor',
    about: 'she tells how long, and lies still',
    turns: [
      dontMove,
      whatHurts,
      {
        said: {
          en: 'What happened here?',
          hi: 'यहाँ हुआ क्या था?',
          mr: 'इथे काय झालं होतं?',
        },
        events: ['asked_open_question'],
      },
    ],
  },
  {
    scene: 'bath',
    about: 'he tells of Suman',
    turns: [
      goodDay,
      youAreTired,
      whatTroubles,
      thatIsScary,
      {
        said: {
          en: 'How did you like your bath in the old days?',
          hi: 'पहले आपको नहाना कैसे अच्छा लगता था?',
          mr: 'पूर्वी तुम्हाला आंघोळ कशी आवडायची?',
        },
        events: ['asked_open_question'],
      },
    ],
  },
  {
    scene: 'floor',
    about: 'she lies still, and is told what comes next',
    turns: [
      dontMove,
      {
        said: {
          en: 'I will put this blanket over you, so that you stay warm.',
          hi: 'यह चादर आपको ओढ़ा दें, ताकि ठंड न लगे।',
          mr: 'ही चादर तुमच्या अंगावर घालूया, म्हणजे गार वाटणार नाही.',
        },
        events: ['explained_step'],
      },
    ],
  },
  {
    scene: 'bath',
    about: 'after he has told of the fall',
    turns: [goodDay, youAreTired, whatTroubles, thatIsScary],
  },
];
