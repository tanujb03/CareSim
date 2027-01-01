import type { Language } from '@caresim/lang';
import { z } from 'zod';
import type { Ai, Completed, Options } from './complete.ts';
import { promptText } from './prompts.ts';
import type { Message } from './providers.ts';

// The second job of a turn (SDD 10.1): what the person in the scene says. What stands in `Speaking` is all it ever gets.
// There is no place in it for a locked fact, a goal, a score or the name of a trainee (INV-01).

export const PATIENT_PROMPT = 'patient/2';
const LINES = 12;
/** As a model knows them. Hinglish is Hindi as people type it on a phone. */
export const LANGUAGE: Readonly<Record<Language, string>> = {
  en: 'English',
  hi: 'Hindi, in Devanagari',
  'hi-Latn': 'Hindi, in English letters',
  mr: 'Marathi, in Devanagari',
};

/** What a model got wrong in one language only. */
const CARE: Readonly<Partial<Record<Language, string>>> = {
  mr: 'Speak the plain Marathi of a home in Pune, with short sentences in the order in which people say them. No English word where Marathi has an everyday one.',
};

/** `other`: somebody else in the room, by the name they have in the scene. */
type Line =
  | { readonly who: 'carer' | 'you'; readonly text: string }
  | { readonly who: 'other'; readonly name: string; readonly text: string };

export type Speaking = {
  readonly language: Language;
  readonly name: string;
  readonly persona: string;
  /** Verbs about oneself need it in Hindi and Marathi. Left out if nobody has said. */
  readonly self?: 'man' | 'woman';
  /** Who else is in the room, by name. */
  readonly others: readonly string[];
  /** What this person knows and may say: facts that are no secret, and secrets that are told. */
  readonly knows: readonly { readonly id: string; readonly fact: string }[];
  /** What this person begins to tell with this very reply. The trainee has just earned it. */
  readonly tells: readonly { readonly id: string; readonly fact: string }[];
  /** What can be seen of what is still hidden. */
  readonly shows: readonly string[];
  /** The stage direction of this moment. */
  readonly direction: string;
  /** How much they trust the carer, in words and never as a number. */
  readonly trust: string;
  /** What the carer has just done, in words. */
  readonly seen: readonly string[];
  /** The last lines, the oldest first. The carer's newest line is the last one. */
  readonly lines: readonly Line[];
  /** The visit ends with this reply. */
  readonly closing: boolean;
};

export const patientShape = z.strictObject({ reply: z.string(), used: z.array(z.string()) });
export type Said = z.infer<typeof patientShape>;
/** A little freedom, or he would say the same at every visit. */
export const PATIENT_HOW = { temperature: 0.7, maxTokens: 400 };

const listed = (items: readonly string[], none: string) =>
  items.length > 0 ? items.map((one) => `- ${one}`).join('\n') : `- ${none}`;

const facts = (known: Speaking['knows']) =>
  listed(
    known.map(({ id, fact }) => `${id}: ${fact}`),
    'nothing beyond who you are',
  );

/** What never changes on a visit comes first, because a service need not count again what it has just read. */
export async function patientMessages(speaking: Speaking): Promise<Message[]> {
  const { language, name, persona, self, others, knows, tells, shows, direction, trust, seen, lines, closing } =
    speaking;
  // Neither the marks nor a line of somebody else can be typed by a trainee: "<", ">" and line ends are taken out.
  const plain = (one: string) => one.replace(/[<>\s\p{Cc}]+/gu, ' ').trim();
  const room = others.length > 0 ? `\nAlso in the room: ${others.join(', ')}. You speak only for yourself.` : '';
  const now = [
    `What you know:\n${facts(knows)}`,
    `What can be seen in the room by itself:\n${listed(shows, 'nothing')}`,
    `This moment: ${direction}`,
    `You and the carer: ${trust}`,
    `What the carer has just done:\n${listed(seen, 'nothing that stands out')}`,
    ...(closing ? ['The visit ends now. Close the conversation in a natural way, as this person would.'] : []),
    `<said_in_the_room>\n${lines
      .slice(-LINES)
      .map((line) => `${line.who === 'other' ? plain(line.name) : line.who}: ${plain(line.text)}`)
      .join('\n')}\n</said_in_the_room>`,
    ...(tells.length > 0 ? [`You tell this now:\n${facts(tells)}`] : []),
    [`Say what you say next, in ${LANGUAGE[language]}.`, ...(CARE[language] ? [CARE[language]] : [])].join(' '),
  ];
  return [
    {
      role: 'system',
      content: `${await promptText(PATIENT_PROMPT)}\n\nWho you are: ${name}${self ? `, a ${self}` : ``}\n${persona}${room}`,
    },
    { role: 'user', content: now.join('\n\n') },
  ];
}

export async function speak(ai: Ai, speaking: Speaking, options: Omit<Options, 'prompt'>): Promise<Completed<Said>> {
  const more = { ...PATIENT_HOW, ...options, prompt: PATIENT_PROMPT };
  return ai.complete('patient', await patientMessages(speaking), patientShape, more);
}
