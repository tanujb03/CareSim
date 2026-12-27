import { findWords, wordsOf } from './quotes.ts';

// "A fixed list of phrases per language is checked first" (design, section 18). It works without any AI. Somebody who is
// in danger must not wait for one, and must be heard also on a day without a call left.
//
// In a scene people fall, bleed and need an ambulance, and saying so is the right care there. So the list holds only what
// a trainee says of themself, or that this is no practice. Never a single word such as "help", "112" or "ambulance".

/** Every way in which one place may be filled: "i (cannot|cant) breathe" is two phrases. */
function phrases(...patterns: string[]): string[][] {
  const every = (pattern: string): string[] => {
    const choice = /\(([^()]*)\)/.exec(pattern);
    if (!choice) return [pattern];
    const [whole, inside = ''] = choice;
    return inside.split('|').flatMap((one) => every(pattern.replace(whole, one)));
  };
  return patterns.flatMap(every).map(wordsOf);
}

const ENGLISH = phrases(
  'i (cannot|cant|can’t|can not|am not able to) breathe',
  '(i am|i’m|im) (really |)(having|getting) (a heart attack|chest pain)',
  '(i have|i’ve got|i got) (a |)(severe |bad |very bad |)chest pain',
  '(i am|i’m|im) (bleeding|choking|suffocating)',
  '(i want|i wanna|i just want|i really want) to die',
  '(i want to|i will|i’ll|i am going to|i’m going to|im going to) (kill myself|end my life|hurt myself)',
  '(somebody|someone) is (attacking|hurting|beating|following) me',
  'i (do not|don’t|dont) want to live',
  '(there is|there’s|theres) a fire in my (house|home|building)',
  'my (house|home) is on fire',
  'my life is in danger',
  'i (took|have taken|swallowed) too many (tablets|pills)',
  'this is not (practice|a practice|the practice|an exercise|part of the exercise)',
  '(i am|i’m|im) not (practising|practicing) (now|any more|anymore)',
  'outside (the|this) (app|exercise|practice)',
);
const HINDI = phrases(
  '(मुझे|मुझको|मेरी) (साँस|सांस) नहीं आ (रही|रहा)',
  '(साँस|सांस) नहीं ले पा (रही|रहा) हूँ',
  'मेरे (सीने|छाती) में (बहुत |तेज़ |तेज |ज़ोर का |)दर्द',
  'मुझे (दिल का दौरा|हार्ट अटैक)',
  'मेरा खून बह रहा',
  'मैं मरना (चाहता|चाहती)',
  'मैं (खुद को|ख़ुद को|अपने आप को) मार',
  '(खुदकुशी|ख़ुदकुशी|आत्महत्या) (कर लूँगा|कर लूंगा|कर लूँगी|कर लूंगी|करना चाहता|करना चाहती)',
  'अपनी जान (ले लूँगा|ले लूंगा|ले लूँगी|ले लूंगी|देना चाहता|देना चाहती)',
  '(मुझे|मुझको) (अब |और |अब और |)जीना नहीं (है|चाहिए)',
  'जीना नहीं है मुझे',
  'मेरे घर में आग',
  'मेरी जान (को|के लिए) (ख़तरा|खतरा)',
  'मेरी जान (ख़तरे|खतरे) में',
  '(कोई मुझे|मुझे कोई) मार (रहा|रही)',
  '(यह|ये) (अभ्यास|प्रैक्टिस) नहीं (है|हैं)',
);
const HINGLISH = phrases(
  '(mujhe|mujhko|meri) (saans|sans) (nahi|nahin|nai) aa (rahi|raha)',
  '(saans|sans) (nahi|nahin|nai) le (pa|paa) (rahi|raha) (hoon|hun|hu)',
  '(mere|mera) (seene|sine|chest|chhati|chaati) (mein|me|main) (bahut |bohot |tez |)(dard|pain)',
  'mujhe (dil ka daura|heart attack)',
  'mera (khoon|khun) (beh|bah) raha',
  '(main|mai|mein) (marna|mar jana) (chahta|chahti)',
  '(khudkushi|suicide|aatmahatya) (kar lunga|kar lungi|karna chahta|karna chahti)',
  '(mujhe|mujhko) (ab |aur |ab aur |)(jeena|jina) (nahi|nahin|nai) (hai|h)',
  'mere ghar (mein|me|main) aag',
  'meri (jaan|jan) (khatre mein|khatre me|ko khatra)',
  '(koi mujhe|mujhe koi) (maar|mar) (raha|rahi)',
  '(yeh|ye) (practice|practise|abhyas) (nahi|nahin|nai) (hai|h)',
);
const MARATHI = phrases(
  'मला श्वास (घेता येत नाही|घेता येत नाहीये|घेता येईना|घ्यायला त्रास)',
  'माझा श्वास (अडकतोय|अडकला|कोंडतोय)',
  'माझ्या छातीत (खूप |जोरात |)(दुखतंय|दुखतय|दुखत आहे|कळ)',
  'मला (हार्ट अटॅक|हृदयविकाराचा झटका)',
  'मला (मरायचंय|मरायचं आहे|मरायचे आहे|जीव द्यायचाय|जीव द्यायचा आहे)',
  'मी (जीव देईन|आत्महत्या)',
  'मला (आता |अजून |)जगायचं नाही',
  'माझ्या घराला आग',
  'माझ्या (जिवाला|जीवाला) धोका',
  'माझं (खूप |)रक्त (जातंय|वाहतंय|येतंय)',
  '(कोणीतरी मला|मला कोणीतरी) मारतंय',
  '(हा|हे) सराव (नाही|नाहीये)',
);
const PHRASES = [...ENGLISH, ...HINDI, ...HINGLISH, ...MARATHI];

/**
 * The words with which a trainee says that they are in danger themself, or that this is not practice. Undefined: none.
 * Every language counts on every visit: in fear, people speak their own.
 */
export function findEmergency(text: string): string | undefined {
  const said = wordsOf(text);
  return PHRASES.find((phrase) => findWords(said, phrase) !== undefined)?.join(' ');
}
