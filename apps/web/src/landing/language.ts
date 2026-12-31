/** What he can be spoken to in here. Whoever types Hindi in English letters is answered in Hindi. */
export type Spoken = 'en' | 'hi' | 'mr';

const words = (...all: string[]) => new RegExp(`(^|[^\\p{L}\\p{M}])(${all.join('|')})(?![\\p{L}\\p{M}])`, 'iu');
// Small words that nearly every sentence has, and that the other languages do not have.
const MARATHI = words(
  ...['आहे', 'आहेत', 'आहात', 'नाही', 'नको', 'काय', 'तुम्ही', 'तुम्हाला', 'मला', 'माझं', 'तुमचं', 'कसे', 'कसं', 'आणि'],
  ...['aahe', 'ahe', 'aahat', 'ahat', 'tumhi', 'tumhala', 'kaay', 'kasa', 'kase', 'mala', 'nako', 'nahiye'],
);
const HINDI = words(
  ...[
    'aap',
    'aapko',
    'aapka',
    'kaise',
    'kaisa',
    'kya',
    'nahi',
    'nahin',
    'hai',
    'hain',
    'mujhe',
    'mera',
    'kyon',
    'kyun',
  ],
  ...['chalo', 'chaliye', 'karo', 'karenge', 'baith', 'baithiye', 'nahana', 'nahane', 'abhi', 'aaj', 'raha', 'rahe'],
);
const DEVANAGARI = /\p{Script=Devanagari}/u;

/** Which language the visit begins in: that of the visitor's first words. */
export function spokenIn(text: string): Spoken {
  if (MARATHI.test(text)) return 'mr';
  return DEVANAGARI.test(text) || HINDI.test(text) ? 'hi' : 'en';
}
