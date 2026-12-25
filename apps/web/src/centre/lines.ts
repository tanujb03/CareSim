import { LIMITS } from '@caresim/contracts';

/** Why a line cannot be used. Each has its words under "invite". */
export type Problem = 'digits' | 'notAName' | 'emailAsName' | 'notAnEmail' | 'tooLong' | 'twice';
/** "n" is the number of the line as the person sees it. */
export type Line = { n: number; text: string; name: string; email?: string; problem?: Problem };

/** Unseen marks that come along from phones and spreadsheets. The two joiners stay: Marathi needs them (र्‍य). */
const UNSEEN = /[\u00ad\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g;
/** "1.", "2)", "३." or a dash before the name, or the numbers of a column. */
const BEFORE = /^(?:[(]?\p{Nd}{1,3}[.):\]-]\s*|\p{Nd}{1,3}\s+|[-–—•*·▪]\s*)/u;
const AROUND = /^[\s,;"“”]+|[\s,;"“”]+$/g;
const EMAIL = /[^\s<>()[\],;:"“”]+@[^\s<>()[\],;:"“”]+/;
/** Only what is certainly wrong. The API has the last word. */
const LIKE_AN_EMAIL = /^[a-z0-9._%+'-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i;

const tidy = (text: string) => text.replace(AROUND, '').replace(/\s+/g, ' ');
const letters = new Intl.Segmenter();
const lengthOf = (text: string) => [...letters.segment(text)].length;

function nameProblem(name: string): Problem | undefined {
  if (name.includes('@')) return 'emailAsName';
  if (/\p{Nd}/u.test(name)) return 'digits';
  if (!/\p{L}/u.test(name)) return 'notAName';
  return lengthOf(name) > LIMITS.name ? 'tooLong' : undefined;
}

/** "rajesh.kale@example.org" is Rajesh Kale, if nobody says otherwise. */
const nameFrom = (email: string) =>
  tidy((email.split('@')[0] ?? '').replace(/[._+\d-]+/g, ' ')).replace(/(^|\s)\p{L}/gu, (first) => first.toUpperCase());

function read(text: string, staff: boolean): Omit<Line, 'n' | 'text'> {
  const given = tidy(text.replace(BEFORE, ''));
  if (!staff) {
    const problem = nameProblem(given);
    return { name: given, ...(problem ? { problem } : {}) };
  }
  const email = given.match(EMAIL)?.[0] ?? '';
  if (!LIKE_AN_EMAIL.test(email)) return { name: given, problem: 'notAnEmail' };
  const name = tidy(given.replace(email, ' ').replace(/[<>()[\]]/g, ' ')) || nameFrom(email) || email;
  const problem = email.length > LIMITS.email ? 'tooLong' : name === email ? undefined : nameProblem(name);
  return { name, email, ...(problem ? { problem } : {}) };
}

/** The people in a pasted list: a name on each line, or for staff an email address, with a name if there is one. */
export function readLines(text: string, staff: boolean): Line[] {
  const lines = text
    .normalize('NFC')
    // Many phones write ॲ, as in ॲलिस, in two parts, and fonts then show a gap in it.
    .replaceAll('\u0905\u0945', '\u0972')
    .replace(UNSEEN, '')
    .split(/\r\n|\r|\n/)
    .map((line, i) => ({ n: i + 1, text: tidy(line) }))
    .filter((line) => line.text !== '')
    .map((line): Line => ({ ...line, ...read(line.text, staff) }));
  const seen = new Set<string>();
  return lines.map((line) => {
    const login = line.email?.toLowerCase();
    if (login === undefined || line.problem) return line;
    if (seen.has(login)) return { ...line, problem: 'twice' };
    seen.add(login);
    return line;
  });
}
