'use client';
import { createContext, type ReactNode, useContext } from 'react';

/**
 * The words the components say by themselves. Everything else comes in as a prop.
 * This package may not import packages/lang, so the app hands the words in, and TypeScript checks that none is missing.
 */
export const UI_WORDS = [
  'talk.hold',
  'talk.listening',
  'talk.letGo',
  'talk.listeningOn',
  'talk.pressAgain',
  'talk.type',
  'talk.break',
  'pin.name',
  'yourWords.region',
  'yourWords.fix',
  'yourWords.sending',
  'yourWords.otherHearings',
  'notice.demo',
  'toast.region',
] as const;

export type UiWord = (typeof UI_WORDS)[number];
export type Say = (word: UiWord, values?: Record<string, string | number>) => string;

const Words = createContext<Say | null>(null);

export function WordsProvider({ say, children }: { say: Say; children: ReactNode }) {
  return <Words value={say}>{children}</Words>;
}

export function useWords(): Say {
  const say = useContext(Words);
  if (!say) throw new Error('A component needs its words. Put a WordsProvider around the app');
  return say;
}
