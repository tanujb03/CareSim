import type { Language } from './languages.ts';
import { loadMessages } from './load.ts';

type SetVisit = { readonly mode: 'guided' | 'independent'; readonly camera: 'off' | 'presence' | 'presence_photo' };

/**
 * What will be recorded on a visit that a trainer sets, a sentence each (design 5.4 and 13). The trainer reads it before
 * they open the visit, and the trainee before they go in, from this one place, so that both are told the same.
 */
export async function recordedText({ mode, camera }: SetVisit, language: Language): Promise<string[]> {
  const { recorded } = await loadMessages(language);
  return [
    recorded.words,
    recorded.device,
    ...(mode === 'independent' ? [recorded.typing] : []),
    ...(camera === 'off' ? [] : [recorded.people]),
    ...(camera === 'presence_photo' ? [recorded.photo] : []),
  ];
}
