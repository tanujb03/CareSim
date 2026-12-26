import type { Language } from './languages.ts';
import { loadMessages } from './load.ts';
import type { Messages } from './messages/en.ts';

type SetVisit = { readonly mode: 'guided' | 'independent'; readonly camera: 'off' | 'presence' | 'presence_photo' };

/**
 * What will be recorded on a visit that a trainer sets, a sentence each (design 5.4 and 13). The trainer reads it before
 * they open the visit, and the trainee before they go in, from this one place, so that both are told the same.
 */
export const recordedOn = ({ mode, camera }: SetVisit): (keyof Messages['recorded'])[] => [
  'words',
  'device',
  ...(mode === 'independent' ? (['typing'] as const) : []),
  ...(camera === 'off' ? [] : (['people'] as const)),
  ...(camera === 'presence_photo' ? (['photo'] as const) : []),
];

export async function recordedText(visit: SetVisit, language: Language): Promise<string[]> {
  const { recorded } = await loadMessages(language);
  return recordedOn(visit).map((what) => recorded[what]);
}
