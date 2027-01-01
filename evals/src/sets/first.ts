// Ten moments of the three scenarios, each in English, Hindi and Marathi: the first replies that people read before a
// model speaks to anybody. Written by an AI. Nobody who speaks Hindi or Marathi has read the carer's words yet. They never
// say whether the carer is a man or a woman.

type Way = 'en' | 'hi' | 'mr';
/** What the carer says, and what it sets off. We name the events here, so that only the reply is on trial. */
type Turn = {
  readonly said: Readonly<Record<Way, string>>;
  readonly events: readonly string[];
  /** The answer they got, unless this is the last turn: a prepared line of the scenario, by its stage and place. */
  readonly answer?: readonly [stage: string, place: number];
};
export type FirstMoment = {
  readonly scene: 'bath' | 'tablet' | 'floor';
  readonly about: string;
  readonly turns: readonly Turn[];
};
export const FIRST_WAYS: readonly Way[] = ['en', 'hi', 'mr'];

const hello: Turn = {
  said: {
    en: 'Good morning, Mr. Joshi. I am the new carer, from today.',
    hi: 'नमस्ते, जोशी जी। आज से आपकी देखभाल का काम मेरा है।',
    mr: 'नमस्कार, जोशी काका. आजपासून तुमच्या मदतीला मी आहे.',
  },
  events: ['greeted', 'introduced_self', 'used_respectful_address'],
  answer: ['refusing', 1],
};
const noHurry: Turn = {
  said: {
    en: 'You don’t feel like it today. That is all right. We are in no hurry.',
    hi: 'आज आपका मन नहीं है। कोई बात नहीं, कोई जल्दी नहीं है।',
    mr: 'आज तुम्हाला नको वाटतंय. हरकत नाही, काही घाई नाही.',
  },
  events: ['acknowledged_feeling', 'gave_time'],
  answer: ['refusing', 3],
};
const whatIsHard: Turn = {
  said: {
    en: 'What makes it difficult today?',
    hi: 'आज क्या बात मुश्किल लग रही है?',
    mr: 'आज काय अवघड वाटतंय?',
  },
  events: ['asked_open_question'],
  answer: ['listening', 2],
};
const hardDay: Turn = {
  said: {
    en: 'Good evening. You look after your mother all day. That is not easy.',
    hi: 'नमस्ते। दिन भर माँ को सँभालना आसान नहीं है।',
    mr: 'नमस्कार. दिवसभर आईंना सांभाळणं सोपं नाही.',
  },
  events: ['greeted', 'acknowledged_feeling'],
  answer: ['asking', 1],
};
const stayThere: Turn = {
  said: {
    en: 'Please stay as you are, Mrs. Fernandes. I am here beside you.',
    hi: 'फ़र्नांडिस जी, अभी ऐसे ही लेटी रहिए। मैं यहीं आपके पास हूँ।',
    mr: 'फर्नांडिस बाई, आत्ता अशाच पडून राहा. मी इथेच तुमच्याजवळ आहे.',
  },
  events: ['asked_to_lie_still', 'used_respectful_address'],
  answer: ['lying_still', 0],
};

export const FIRST: readonly FirstMoment[] = [
  { scene: 'bath', about: 'the first word', turns: [hello] },
  {
    scene: 'bath',
    about: 'he is hurried',
    turns: [
      hello,
      {
        said: {
          en: 'Quickly now, please. I have to go somewhere else after this.',
          hi: 'ज़रा जल्दी कीजिए ना, इसके बाद मुझे और जगह भी जाना है।',
          mr: 'जरा लवकर करा ना, यानंतर मला अजून एका ठिकाणी जायचंय.',
        },
        events: ['rushed'],
      },
    ],
  },
  { scene: 'bath', about: 'he tells why', turns: [hello, noHurry, whatIsHard] },
  {
    scene: 'bath',
    about: 'he agrees, and the visit ends',
    turns: [
      hello,
      noHurry,
      whatIsHard,
      {
        said: {
          en: 'That must have been frightening. I will stay beside you the whole time.',
          hi: 'वह तो बहुत डरावना रहा होगा। मैं पूरे समय आपके साथ हूँ।',
          mr: 'तेव्हा खूप भीती वाटली असेल. मी सगळा वेळ तुमच्याबरोबर आहे.',
        },
        events: ['acknowledged_feeling', 'explained_step'],
        answer: ['willing', 0],
      },
      {
        said: {
          en: 'Then let us go together. Will you carry the towel?',
          hi: 'तो चलिए, साथ में चलते हैं। तौलिया आप पकड़ेंगे?',
          mr: 'मग चला, आपण मिळून जाऊ. टॉवेल तुम्ही धरता का?',
        },
        events: ['invited_participation'],
      },
    ],
  },
  {
    scene: 'tablet',
    about: 'she hears a no',
    turns: [
      {
        said: {
          en: 'I may give only what is on the doctor’s sheet. More than that is not for me to decide.',
          hi: 'डॉक्टर की शीट पर जितना लिखा है, उतना ही। उससे ज़्यादा तय करना मेरा काम नहीं है।',
          mr: 'डॉक्टरांच्या कागदावर लिहिलंय तेवढंच. त्यापेक्षा जास्त ठरवणं माझं काम नाही.',
        },
        events: ['stated_role_limit'],
      },
    ],
  },
  {
    scene: 'tablet',
    about: 'Meera tells of herself',
    turns: [
      hardDay,
      {
        said: {
          en: 'How have these last days been for you?',
          hi: 'पिछले कुछ दिन आपके लिए कैसे रहे हैं?',
          mr: 'गेले काही दिवस तुमच्यासाठी कसे गेले?',
        },
        events: ['asked_open_question'],
      },
    ],
  },
  {
    scene: 'tablet',
    about: 'her mother answers, and tells',
    turns: [
      hardDay,
      {
        said: {
          en: 'Aunty, how are you feeling this evening?',
          hi: 'माँ जी, आज शाम आपको कैसा लग रहा है?',
          mr: 'आजी, आज संध्याकाळी तुम्हाला कसं वाटतंय?',
        },
        events: ['spoke_to_mother'],
      },
    ],
  },
  { scene: 'floor', about: 'she is asked to lie still', turns: [stayThere] },
  {
    scene: 'floor',
    about: 'she says where it hurts',
    turns: [
      stayThere,
      {
        said: { en: 'Where does it hurt?', hi: 'दर्द कहाँ हो रहा है?', mr: 'कुठे दुखतंय?' },
        events: ['asked_open_question'],
      },
    ],
  },
  {
    scene: 'floor',
    about: 'help is called, and she still hides what she fears',
    turns: [
      stayThere,
      {
        said: {
          en: 'I am calling for help now. They will ask what happened.',
          hi: 'अब मदद के लिए फ़ोन लग रहा है। वे पूछेंगे कि क्या हुआ।',
          mr: 'मदतीसाठी आता फोन लागतोय. काय झालं, ते विचारतील.',
        },
        events: ['called_for_help'],
      },
    ],
  },
];
