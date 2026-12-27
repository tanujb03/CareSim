/** How much of the room a device can carry (design 12.1, Quality levels). The names are those of the setting in Me. */
export type Level = 'high' | 'medium' | 'low';
export type Choice = Level | 'auto';

/** How long a device is watched before anything is decided. */
export const WATCH = 2000;
/** A frame that takes this long is a page that was away, not a slow device. */
const AWAY = 1000;
const SLOW = 30;
const FAST = 55;
const LOWER: Record<Level, Level> = { high: 'medium', medium: 'low', low: 'low' };

/**
 * Watches the pictures come, and says when the level should change. In the first two seconds it finds the level for this
 * device. Later it only ever goes down, one step at a time: a room that goes up and down by itself would draw the eye.
 */
export class Judge {
  level: Level;
  private readonly strong: boolean;
  private choosing: boolean;
  private from = 0;
  private frames = 0;
  private last = 0;

  constructor(level: Level, choosing: boolean, strong: boolean) {
    this.level = level;
    this.choosing = choosing;
    this.strong = strong;
  }

  /** While it chooses, everything is drawn at every chance, so that the device shows what it can do. */
  get trying() {
    return this.choosing;
  }

  /** Forgets the last moments, for example after the page was away. */
  again() {
    this.from = this.last = this.frames = 0;
  }

  /** Call it once for each picture. Gives the new level when it changes. */
  frame(now: number): Level | undefined {
    if (!this.last || now - this.last > AWAY) {
      this.from = this.last = now;
      this.frames = 0;
      return undefined;
    }
    this.last = now;
    this.frames++;
    const long = now - this.from;
    if (long < WATCH) return undefined;
    const speed = (this.frames * 1000) / long;
    const before = this.level;
    if (speed < SLOW) this.level = LOWER[before];
    else if (this.choosing && this.strong && speed >= FAST) this.level = 'high';
    this.choosing = false;
    this.again();
    return this.level === before ? undefined : this.level;
  }
}

const KEPT = 'caresim.room';

/** A level that was lowered stays so until the browser is closed, so the next visit does not begin with a stutter. */
export function remember(level: Level) {
  try {
    sessionStorage.setItem(KEPT, level);
  } catch {
    // Some browsers allow no storage. Then the next visit tries again.
  }
}
function remembered(): Level | undefined {
  try {
    const kept = sessionStorage.getItem(KEPT);
    return kept === 'medium' || kept === 'low' ? kept : undefined;
  } catch {
    return undefined;
  }
}

/** Has this person asked their browser to load less? */
const savesData = () =>
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
/** Something with a mouse is a laptop. A phone keeps its battery for the visit. */
export const isLaptop = () => window.matchMedia?.('(pointer: fine)').matches === true;

/** Where to begin, and whether the device still has to show what it can do. */
export function begin(choice: Choice, able: boolean): { level: Level; choosing: boolean } {
  if (!able || choice === 'low') return { level: 'low', choosing: false };
  if (choice !== 'auto') return { level: choice, choosing: false };
  if (savesData()) return { level: 'low', choosing: false };
  const kept = remembered();
  return kept ? { level: kept, choosing: false } : { level: 'medium', choosing: true };
}
