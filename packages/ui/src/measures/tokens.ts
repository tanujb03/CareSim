/** Times the component READMEs and design section 15.1 give in words, in milliseconds. They have no design token. */
export const WAIT = {
  /** Waiting: under this, show nothing. */
  lamp: 1000,
  /** Waiting: over this, also say how long. */
  howLong: 10_000,
  /** Toast: how long it stays. */
  toast: 6000,
  /** CopilotSparrow: it waits so that the eye can catch up. */
  landed: 200,
} as const;
