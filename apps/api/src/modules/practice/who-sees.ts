import type { AttemptDoc } from '../../data/collections.ts';

// Who sees what in an attempt: API 6, the table itself. "The server removes these fields before sending. Hiding them
// on the screen is not enough." Every answer about an attempt asks `maySee` before it shows a field, and a test holds
// this list against the document. Rows without data yet, such as signals, are asked by the chapters that build them.

export const VIEWERS = ['traineeDuring', 'traineeAfter', 'trainer', 'assessor', 'supervisor'] as const;
export type Viewer = (typeof VIEWERS)[number];

/** Each cell as the document has it, in the order of the viewers above. Anything but "No" is shown. */
export const WHO_SEES = {
  words: ['Own words and replies', ['Yes', 'Yes', 'Yes', 'Yes', 'No']],
  mood: ['Mood, 1 to 5', ['Yes', 'Yes', 'Yes', 'Yes', 'No']],
  numbers: ['Exact trust and other numbers', ['No', 'Yes', 'Yes', 'No', 'No']],
  events: ['Detected events and reasons', ['No', 'Yes', 'Yes', 'Yes', 'No']],
  lockedFacts: ['Hidden facts never unlocked', ['No', 'Only that something was missed', 'Yes', 'No', 'No']],
  feedback: ['AI feedback', ['No', 'Yes, marked unreviewed', 'Yes, unless scores-first', 'Reviewed only', 'No']],
  overridden: ['Original AI result after an override', ['No', 'Yes', 'Yes', 'Yes', 'No']],
  signals: ['Signals', ['Told what is being recorded', 'Yes', 'Yes', 'Yes', 'No']],
  photo: ['Start photo', ['No', 'Yes', 'Yes', 'No', 'No']],
  strengths: ['Approved strengths', ['No', 'Yes', 'Yes', 'Yes', 'With consent']],
  models: ['AI model names and versions', ['No', 'No', 'Yes', 'Yes', 'No']],
} as const satisfies Record<string, readonly [row: string, cells: Readonly<Record<number, string>> & { length: 5 }]>;
export type Seen = keyof typeof WHO_SEES;

/**
 * "Yes, unless scores-first": one visit in ten is scored by the trainer before they see what the AI thinks (SDD 11.4).
 * One that stopped, was given up or has no word in it is never reviewed, so nothing waits there.
 */
export const mustScoreFirst = (
  viewer: Viewer,
  { scoresFirst, status, spokenTurns }: Pick<AttemptDoc, 'scoresFirst' | 'status' | 'spokenTurns'>,
): boolean =>
  viewer === 'trainer' &&
  scoresFirst === 'waiting' &&
  spokenTurns > 0 &&
  status !== 'stopped' &&
  status !== 'abandoned';

export const maySee = (viewer: Viewer, field: Seen): boolean => WHO_SEES[field][1][VIEWERS.indexOf(viewer)] !== 'No';

/** The names of hidden facts themselves: "only that something was missed" is less than that. */
export const maySeeLockedFacts = (viewer: Viewer): boolean =>
  WHO_SEES.lockedFacts[1][VIEWERS.indexOf(viewer)] === 'Yes';
