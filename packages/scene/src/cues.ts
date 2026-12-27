/**
 * The names a scenario may use for what his body does: "cue" and "nudge" of its stages. Each is a pose he stays in, or
 * a gesture he makes once. A test looks through content/scenarios for names that are in neither list.
 */
import { GESTURES, type GestureName } from './gestures.ts';
import { POSES, type PoseName } from './poses.ts';

export const isPose = (cue: string): cue is PoseName => (POSES as readonly string[]).includes(cue);
export const isGesture = (cue: string): cue is GestureName => Object.hasOwn(GESTURES, cue);

/** Cues of people who have no figure yet: Meera and her mother, and Mrs. Fernandes. They come with S5-08. */
export const WAITS_FOR_S5_08: Readonly<Record<string, readonly string[]>> = {
  tablet: [
    'holds_out_the_strip',
    'looks_at_mother',
    'steps_closer',
    'turns_the_strip',
    'folds_her_arms',
    'turns_away',
    'sits_down',
    'rubs_her_eyes',
    'looks_down',
    'takes_mothers_hand',
    'watches_the_phone',
    'looks_at_you',
  ],
  floor: [
    'reaches_for_the_chair',
    'looks_for_you',
    'pushes_herself_up',
    'holds_the_chair',
    'lies_back',
    'holds_your_sleeve',
    'listens',
    'looks_at_the_photo',
  ],
};
