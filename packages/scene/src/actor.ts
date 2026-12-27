/**
 * What Mr. Joshi is doing at any moment. No clock and no 3D here: whoever draws him tells the time, so a test can go
 * through every move he can make.
 */
import { TIME } from '@caresim/ui';
import { isGesture, isPose } from './cues.ts';
import { GESTURES, type GestureName } from './gestures.ts';
import { glance } from './movement.ts';
import { HEADS, isFolded, onTheWay, type Sits, STEPS, stepOf, type Towel, takeUp } from './poses.ts';
import { mix, mixTwo, type Stance } from './stance.ts';

interface Key {
  ms: number;
  stance: Stance;
  towel: Towel;
}
/** Moving the towel takes his hands a little longer than the light. */
const LONGER = 400;
/** When he is at each moment on the way, as a part of the whole time. */
const WHEN: Readonly<Record<number, readonly number[]>> = { 0: [], 1: [0.5], 2: [0.36, 0.68], 3: [0.27, 0.52, 0.76] };

function plan(from: Stance, towel: Towel, to: Sits): Key[] {
  const way = onTheWay(towel, to.towel);
  const all = TIME.mood + LONGER * way.length;
  return [
    { ms: 0, stance: from, towel },
    ...way.map((w, i) => ({ ...w, ms: all * (WHEN[way.length]?.[i] ?? 0.5) })),
    { ms: all, stance: to.stance, towel: to.towel },
  ];
}

/** A soft line through all moments: it starts and ends at rest, and does not stop on the way. */
function through(keys: readonly Key[], ms: number): { stance: Stance; towel: Towel } {
  const last = keys.at(-1);
  if (!last) throw new Error('A move needs an end');
  const i = keys.findIndex((k) => k.ms > ms) - 1;
  const a = keys[i];
  const b = keys[i + 1];
  if (!a || !b) return last;
  const before = keys[i - 1];
  const after = keys[i + 2];
  const long = b.ms - a.ms;
  const t = (ms - a.ms) / long;
  const leave = (t * (1 - t) * (1 - t) * long) / (b.ms - (before?.ms ?? a.ms));
  const arrive = (t * t * (t - 1) * long) / ((after?.ms ?? b.ms) - a.ms);
  const out = before ? leave : 0;
  const into = after ? arrive : 0;
  const s = t * t * (3 - 2 * t);
  const parts = [
    { stance: (before ?? a).stance, weight: -out },
    { stance: a.stance, weight: 1 - s - into },
    { stance: b.stance, weight: s + out },
    { stance: (after ?? b).stance, weight: into },
  ];
  return { stance: mix(parts), towel: a.towel };
}

export class Actor {
  private sits: Sits | undefined;
  private keys: Key[] = [];
  private started = 0;
  private gesture: { name: GestureName; started: number } | undefined;

  /**
   * Does what the cue says. Without one, his trust alone says how he sits. With a name he does not know, he stays as he
   * is: a scenario with a mistake in it must not break a visit.
   * "jump" is for people who asked for less movement: he is there at once.
   */
  cue(name: string | undefined, now: number, warmth: number, jump = false) {
    if (name && isGesture(name) && this.sits) {
      this.gesture = { name, started: now };
      return;
    }
    if (name && !isPose(name) && this.sits) return;
    const pose = name && isPose(name) ? name : STEPS[stepOf(warmth)];
    if (!pose) return;
    const next = takeUp(pose, this.sits, warmth);
    const shown = this.sits ? this.at(now) : { stance: next.stance, towel: next.towel };
    this.keys = plan(shown.stance, shown.towel, next);
    this.started = this.sits && !jump ? now : now - 1e6;
    this.gesture = name && isGesture(name) ? { name, started: now } : undefined;
    this.sits = next;
  }

  /** Is he on his way somewhere? Then he needs drawing at every picture. */
  moves(now: number) {
    const { gesture } = this;
    return (
      now - this.started < (this.keys.at(-1)?.ms ?? 0) ||
      (gesture !== undefined && now - gesture.started < GESTURES[gesture.name].ms)
    );
  }

  /** Is a gesture over? Without movement it is shown until rest() is called, so its last picture can fade out. */
  ended(now: number) {
    const { gesture } = this;
    return gesture !== undefined && now - gesture.started >= GESTURES[gesture.name].ms;
  }
  rest() {
    this.gesture = undefined;
  }

  /** Does he look away now and then? Only while he is wary and has nothing else to do. */
  glances(now: number) {
    return (this.sits?.body === 'wary' || this.sits?.body === 'glances_at_you') && !this.moves(now);
  }

  /** How he sits at this moment. "still" leaves out what he does by himself. */
  at(now: number, warmth = 1, still = false): { stance: Stance; towel: Towel; folded: boolean } {
    let { stance, towel } = through(this.keys, now - this.started);
    const { gesture } = this;
    if (gesture) {
      const { ms, play } = GESTURES[gesture.name];
      const u = (now - gesture.started) / ms;
      // Without movement, the middle of a gesture stands for all of it.
      if (still) stance = play(0.5, stance, towel);
      else if (u < 1) stance = play(u, stance, towel);
    }
    if (!still && this.glances(now)) {
      const { pose, part } = glance(now, warmth);
      if (part > 0) stance = mixTwo(stance, { ...stance, ...HEADS[pose] }, part);
    }
    return { stance, towel, folded: isFolded(towel) };
  }
}
