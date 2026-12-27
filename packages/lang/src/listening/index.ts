import type { Language } from '../languages.ts';

export type ListeningWords = Readonly<
  Record<string, { readonly means: string; readonly yes: readonly string[]; readonly not: readonly string[] }>
>;

/** The examples in one language. Hindi, Hinglish and Marathi come with S5-03, and have the English ones until then. */
export async function listeningWords(_language: Language): Promise<ListeningWords> {
  return (await import('./en.ts')).en;
}
