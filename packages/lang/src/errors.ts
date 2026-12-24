import type { ErrorCode } from '@caresim/contracts';
import type { Language } from './languages.ts';
import { loadMessages } from './load.ts';

/** What a person reads when a call fails, in their language. The words are in the packs, under "errors". */
export async function errorText(code: ErrorCode, language: Language): Promise<string> {
  const { errors }: { errors: Readonly<Record<ErrorCode, string>> } = await loadMessages(language);
  return errors[code];
}
