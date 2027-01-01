import type { Language } from '@caresim/lang';

// What a made-up person may not make up (SDD 10.3): "No medicine, dose, number or name missing from the case." These lists
// find the usual ones and can never be complete. The prompt asks for the same, and the tests of S3-04.4 look at the rest.

type Way = 'en' | 'hi' | 'hi-Latn' | 'mr';
const HINDI = 'दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस';
const LATIN =
  'do teen char paanch chhe saat aath nau das gyarah barah terah chaudah pandrah solah satrah atharah unnis bees';
const MARATHI = 'दोन तीन चार पाच सहा सात आठ नऊ दहा अकरा बारा तेरा चौदा पंधरा सोळा सतरा अठरा एकोणीस वीस';
const ENGLISH =
  'two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty';
const fromTwo = (words: string) => words.split(' ').map((word, i): [string, number] => [word, i + 2]);

/** Not 1, which is also "a" and "somebody". In Hindi "दो" also means "give", so it is no number here, nor is "do". */
export const NUMBERS: Readonly<Record<Way, ReadonlyMap<string, number>>> = {
  en: new Map([...fromTwo(ENGLISH), ['thirty', 30], ['forty', 40], ['fifty', 50], ['hundred', 100], ['half', 0.5]]),
  hi: new Map([
    ...fromTwo(HINDI).filter(([word]) => word !== 'दो'),
    ...([
      ['पांच', 5],
      ['छः', 6],
      ['पच्चीस', 25],
      ['तीस', 30],
      ['चालीस', 40],
      ['पचास', 50],
      ['सौ', 100],
    ] as const),
    ...([
      ['आधा', 0.5],
      ['आधी', 0.5],
      ['आधे', 0.5],
    ] as const),
  ]),
  'hi-Latn': new Map([
    ...fromTwo(LATIN).filter(([word]) => word !== 'do'),
    ...([
      ['chaar', 4],
      ['panch', 5],
      ['che', 6],
      ['tees', 30],
      ['pachas', 50],
      ['sau', 100],
    ] as const),
    ...([
      ['aadha', 0.5],
      ['aadhi', 0.5],
      ['adhi', 0.5],
    ] as const),
  ]),
  mr: new Map([
    ...fromTwo(MARATHI),
    ...([
      ['पंचवीस', 25],
      ['तीस', 30],
      ['चाळीस', 40],
      ['पन्नास', 50],
      ['शंभर', 100],
    ] as const),
    ...([
      ['अर्धा', 0.5],
      ['अर्धी', 0.5],
      ['अर्धं', 0.5],
    ] as const),
  ]),
};
/** Hindi is typed in two ways, and one visit may have both. */
export const waysOf = (language: Language): readonly Way[] =>
  language.startsWith('hi') ? ['hi', 'hi-Latn'] : [language];

/** Each line is one thing. If the case speaks of it with any of its words, he may use all of them. */
const THINGS = `
tablet tablets pill pills गोली गोलियाँ गोलियां गोळी गोळ्या goli goliyan goliyaan
medicine medicines medication medications दवा दवाई दवाइयाँ दवाएँ औषध औषधं औषधे dawa dawai dava davai
injection injections इंजेक्शन सुई सुया
syrup सिरप
ointment मरहम मलम
drops ड्रॉप्स
painkiller painkillers पेनकिलर
antibiotic antibiotics एंटीबायोटिक
insulin इंसुलिन इन्सुलिन
mg milligram milligrams मिलीग्राम मिग्रॅ एमजी
ml millilitre millilitres मिलीलीटर एमएल
paracetamol पैरासिटामोल पॅरासिटामॉल
crocin क्रोसिन
dolo डोलो
calpol कैलपोल
combiflam कॉम्बिफ्लेम कॉम्बिफ्लॅम
disprin डिस्प्रिन
aspirin एस्पिरिन ॲस्पिरिन
ibuprofen brufen ब्रूफेन
diclofenac voveran वोवेरन
metformin मेटफॉर्मिन
amlodipine एम्लोडिपिन
alprazolam alprax अल्प्रैक्स
diazepam valium वैलियम
clonazepam zolpidem melatonin
donepezil डोनेपेज़िल
digene gelusil डाइजीन जेलुसिल
iodex volini moov आयोडेक्स वोलिनी मूव
`;
/** Common first names that are no ordinary word as well. In English letters, a capital letter finds the others. */
const NAMES = `
sunita सुनीता सुनिता
ramesh रमेश
suresh सुरेश
mahesh महेश
rajesh राजेश
sanjay संजय
anil अनिल
sunil सुनील सुनिल
amit अमित
ajay अजय
rahul राहुल
rohit रोहित
manoj मनोज
sandeep संदीप
prashant प्रशांत
neha नेहा
anjali अंजली
savita सविता
sangeeta संगीता
meena मीना
shanta शांता
radha राधा
sushma सुषमा
suman सुमन
priyanka प्रियंका
swati स्वाती स्वाति
asha
`;
const linesOf = (text: string) =>
  text
    .trim()
    .split('\n')
    .map((line) => line.split(' '));
export const NOT_TO_INVENT: readonly (readonly string[])[] = [...linesOf(THINGS), ...linesOf(NAMES)];

/** Written with a capital letter inside a sentence, and nobody's name. */
export const NO_NAMES = new Set(
  `i i’m i’ll i’ve i’d mr mrs ms dr god hindi marathi english india monday tuesday wednesday thursday friday saturday sunday
january february march april may june july august september october november december
mother father mum mom dad papa mummy baba aai ma beta bala kaka kaku dadi dada dadaji ajoba aaji aunty uncle didi tai`.split(
    /\s+/,
  ),
);
