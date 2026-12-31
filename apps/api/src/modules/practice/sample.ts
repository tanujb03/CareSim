import { randomInt } from 'node:crypto';

/** "For 1 in 10 attempts, AI results are hidden until the trainer has scored" (SDD 11.4). */
const ONE_IN = 10;

/** Drawn when the visit starts, and saved with it. So it is the same each time, and nobody can work it out before. */
export const isDrawn = (): boolean => randomInt(ONE_IN) === 0;
