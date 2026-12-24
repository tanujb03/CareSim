import type { Language } from './languages.ts';
import { loadMessages } from './load.ts';
import type { Messages } from './messages/en.ts';

export type MessageKind = keyof Messages['message'];

/** One message in the reader's language. Values such as a name go in as they are, and are never read as words. */
export async function messageText(
  kind: MessageKind,
  values: Readonly<Record<string, string>>,
  language: Language,
): Promise<string> {
  const { message } = await loadMessages(language);
  return message[kind].replace(/\{(\w+)\}/g, (gap, name: string) => values[name] ?? gap);
}
