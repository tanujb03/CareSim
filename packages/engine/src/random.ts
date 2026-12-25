/**
 * Whole numbers from 0 to 2^32 - 1 that look random, and are always the same for the same seed (the "mulberry32"
 * method). Nothing in the engine may roll real dice: whoever calls it passes the seed in.
 */
export function randomNumbers(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mix = Math.imul(state ^ (state >>> 15), 1 | state);
    mix = (mix + Math.imul(mix ^ (mix >>> 7), 61 | mix)) ^ mix;
    return (mix ^ (mix >>> 14)) >>> 0;
  };
}
