import type { Language } from '../languages.ts';

/**
 * What the feedback after a visit says about each event of the library. The author's own sentences come first; these stand
 * in for one that is missing, or that would tell what he has not told. By the ID of the event.
 */
export type FeedbackWords = {
  /** For a mistake: the heading, and why it matters. `instead`: what to do, where one good step alone is too little. */
  readonly mistakes: Readonly<
    Record<string, { readonly title: string; readonly why: string; readonly instead?: string }>
  >;
  /** What was good about it. */
  readonly good: Readonly<Record<string, string>>;
  /** What would have been better: as something to do, and as something that could have been. */
  readonly better: Readonly<Record<string, { readonly instead: string; readonly could: string }>>;
  /** The heading where something was missing, and nothing was wrong. "{instead}" is one of the words above. */
  readonly missed: string;
  /** For an event that an author made. "{name}" is the author's name for it. */
  readonly own: { readonly title: string; readonly good: string; readonly could: string; readonly instead: string };
  /** For one whose name or reason would tell a secret, or that has none. `unsafe`: why, if it was unsafe. */
  readonly nameless: { readonly title: string; readonly why: string; readonly unsafe: string };
  /** After something unsafe that was announced before it was done. */
  readonly announced: string;
};

/** Hindi, Hinglish and Marathi come with S5-03, and have the English ones until then. */
export async function feedbackWords(_language: Language): Promise<FeedbackWords> {
  return (await import('./en.ts')).en;
}
