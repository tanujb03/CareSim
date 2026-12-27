import type { Language } from './languages.ts';

// What the Copilot says by itself, without a model. Only the server uses it, so no page loads it. In English only, like
// the changes between versions: Hindi, Hinglish and Marathi come with S5-03.

const en = {
  /** What was done, for the list of steps. {what}: the words on the control. */
  click: 'Pressed “{what}”',
  type: 'Typed “{value}” into “{what}”',
  choose: 'Chose “{value}” for “{what}”',
  /** How it ended. */
  worked: 'Done',
  failed: 'It did not work',
  changed: 'You changed something meanwhile',
  handover: 'Please press this yourself',
  health:
    'I can’t help with health, medicine or treatment. Please ask your care supervisor. If someone is in danger, call 112.',
  cannot: 'I can’t do that here.',
  finished: 'Done.',
  stopped: 'I stopped before it was finished.',
} as const;
export type CopilotWord = keyof typeof en;

export function copilotText(
  word: CopilotWord,
  _language: Language,
  values: Readonly<Record<string, string>> = {},
): string {
  return en[word].replace(/\{(\w+)\}/g, (gap, name: string) => values[name] ?? gap);
}
