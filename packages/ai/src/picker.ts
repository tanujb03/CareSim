import { z } from 'zod';
import type { Ai, Completed, Options } from './complete.ts';
import { LANGUAGE, type Speaking } from './patient.ts';
import { promptText } from './prompts.ts';
import type { Message } from './providers.ts';

// Chooses one of the lines that an author has written (SDD 10.1), for a language that no model speaks well enough. It writes
// nothing and changes nothing: its answer is a number, and whoever asks looks it up in the list they sent (INV-02).

export const PICKER_PROMPT = 'picker/1';
const LINES = 6;

/** From no trust at all to full trust, one for each step of the mood. */
const TRUST = [
  (name: string) => `${name} does not trust the carer at all, and wants them to go.`,
  (name: string) => `${name} does not trust the carer, and is on guard.`,
  (name: string) => `${name} is not sure about the carer yet.`,
  (name: string) => `${name} begins to trust the carer.`,
  (name: string) => `${name} trusts the carer.`,
] as const;

export type Picking = Pick<Speaking, 'language' | 'name' | 'persona' | 'direction' | 'lines'> & {
  /** 1 to 5. */
  readonly mood: number;
  /** What may be said, the best first. The lines are counted through all of them, from 1. */
  readonly answers: readonly {
    readonly about: string;
    readonly lines: readonly { readonly text: string; readonly meaning?: string | undefined }[];
  }[];
};

/** Not in an object: asked for one, the model sometimes gave no answer at all. */
export const pickerShape = z.int().min(0);
/** One try, and not for long: our own order has an answer ready. */
export const PICKER_HOW = { plain: true, temperature: 0, timeout: 2000 };

export async function pickerMessages(picking: Picking): Promise<Message[]> {
  const { language, name, persona, direction, mood, answers, lines } = picking;
  // As for the Patient: neither the marks nor a line of somebody else can be typed by a trainee.
  const plain = (one: string) => one.replace(/[<>\s\p{Cc}]+/gu, ' ').trim();
  let number = 0;
  const numbered = answers.map(({ about, lines: ready }) => {
    const each = ready.map(({ text, meaning }) => `${++number}. ${text}${meaning ? ` (${meaning})` : ''}`);
    return `If the carer ${about}:\n${each.join('\n')}`;
  });
  const nameOf = (line: Picking['lines'][number]) =>
    line.who === 'carer' ? 'carer' : plain('name' in line ? line.name : name);
  const said = lines.slice(-LINES).map((line) => `${nameOf(line)}: ${plain(line.text)}`);
  const now = [
    `Now: ${direction}`,
    (TRUST[mood - 1] ?? TRUST[0])(name),
    `The lines:\n${numbered.join('\n')}`,
    `<said_in_the_room>\n${said.join('\n')}\n</said_in_the_room>`,
    `They speak ${LANGUAGE[language]}. Which line does ${name} say next? Only its number.`,
  ];
  return [
    { role: 'system', content: `${await promptText(PICKER_PROMPT)}\n\nWho ${name} is:\n${persona}` },
    { role: 'user', content: now.join('\n\n') },
  ];
}

/** The number of a line, or 0 if none fits. It may be a number that no line has. */
export async function pick(ai: Ai, picking: Picking, options: Omit<Options, 'prompt'>): Promise<Completed<number>> {
  const more = { ...PICKER_HOW, budget: { left: 1 }, ...options, prompt: PICKER_PROMPT };
  return ai.complete('picker', await pickerMessages(picking), pickerShape, more);
}
