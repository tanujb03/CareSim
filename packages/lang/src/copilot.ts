import type { Language } from './languages.ts';

// What the Copilot says by itself, without a model. Only the server uses it, so no page loads it. In English only, like
// the changes between versions: Hindi, Hinglish and Marathi come with S5-03.

const en = {
  /** What was done, for the list of steps. {what}: the words on the control. */
  click: 'Pressed “{what}”',
  type: 'Typed “{value}” into “{what}”',
  choose: 'Chose “{value}” for “{what}”',
  /** The same as something still to do. */
  toClick: 'press “{what}”',
  toType: 'type “{value}” into “{what}”',
  toChoose: 'choose “{value}” for “{what}”',
  /** How it ended. */
  worked: 'Done',
  failed: 'That didn’t work',
  changed: 'You changed something meanwhile',
  handover: 'Please press this yourself',
  health:
    'I can’t help with health, medicine or treatment. Please ask your care supervisor. If someone is in danger, call 112.',
  /** Why it cannot. */
  cannot: 'I can’t do that here.',
  notOnPage: 'I can’t find that on this page.',
  onlyYou: 'Only you can do that.',
  notUnderstood: 'I didn’t understand what you’d like.',
  notInCareSim: 'That isn’t something I can do in CareSim.',
  /** What the server has saved, what was only seen on the page, and what is missing. */
  saved: 'Done: {list}.',
  seen: 'On the page, but not confirmed: {list}.',
  nothing: 'Nothing was changed.',
  left: 'Not done: {list}.',
  stopped: 'I stopped before it was finished.',
  replaced: 'I stopped, because you started something new.',
} as const;
export type CopilotWord = keyof typeof en;

export function copilotText(
  word: CopilotWord,
  _language: Language,
  values: Readonly<Record<string, string>> = {},
): string {
  return en[word].replace(/\{(\w+)\}/g, (gap, name: string) => values[name] ?? gap);
}
