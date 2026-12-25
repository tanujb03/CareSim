import { at, createPlayer, type Field, isPossible, type Move, type Packed, readField } from './packed.ts';

// Walks every situation that could occur, breadth first, and tries every move in each (design, section 8). Because it
// plays one event at a time, every possible turn is covered, whatever events come together in it.

/** The size limit of the design, section 8. */
export const MOST_SITUATIONS = 100_000;
/** How many situations are played between two reports of progress. */
const BATCH = 1_000;
const NOWHERE = -1;

/** A move in a situation, as one number: situation * number of moves + move. NOWHERE if it never happened. */
type Step = number;

/** Every situation, and where each move leads. Situation 0 is the start. */
export type Situations = {
  readonly packed: Packed;
  readonly size: number;
  /** The numbers of the situations that were given as `also`, in their order. */
  readonly also: readonly number[];
  /** There are more than the limit. The rest of the map is then not complete. */
  readonly tooMany: boolean;
  /** All situations one after the other, each `packed.words` whole numbers long. */
  readonly all: Int32Array;
  /** For each step: the situation it leads to. NOWHERE if it cannot be made, and where the rules do not settle. */
  readonly next: Int32Array;
  /** For each situation: the step by which it was first reached. The shortest way back to the start. */
  readonly reachedBy: Int32Array;
  /** For each rule: the first step in which its conditions were true. */
  readonly triedAt: Int32Array;
  /** The same, but only steps that led to a situation. */
  readonly ranAt: Int32Array;
  /** Rules that clashed (CHK-04), each pair once, with the first step. */
  readonly clashes: readonly { readonly rules: readonly [number, number]; readonly step: Step }[];
  /** "auto" rules that did not settle (CHK-05), with the rules of the last round. */
  readonly faults: readonly { readonly rules: readonly number[]; readonly step: Step }[];
  /** For each move: the first step in which it raised the watched number. */
  readonly raisedAt: Int32Array;
  /** For each step: the marks of all rules that ran in it. Empty if none were asked for. */
  readonly marked: Int32Array;
};

export type WalkOptions = {
  readonly most?: number;
  /** More situations to begin from. "auto" rules must have settled in them, as they have after every event. */
  readonly also?: readonly Int32Array[];
  /** A number to watch, for `raisedAt`. */
  readonly watch?: Field | undefined;
  /** For each rule: bits to remember for every step in which it runs, for `marked`. */
  readonly marks?: Int32Array | undefined;
};

/** Gives the number of situations found so far, now and then, and the whole map at the end. */
export function* walk(packed: Packed, options: WalkOptions = {}): Generator<number, Situations> {
  const { most = MOST_SITUATIONS, also = [], watch, marks } = options;
  const { words, moves, scenario, twinOf } = packed;
  const many = moves.length;
  const player = createPlayer(packed);
  const { now, tried, count, clashed } = player;

  const found = createStore(words, most);
  let next = new Int32Array(1024 * many);
  let marked = new Int32Array(marks ? next.length : 0);
  let reachedBy = new Int32Array(1024);
  const triedAt = new Int32Array(scenario.rules.length).fill(NOWHERE);
  const ranAt = new Int32Array(scenario.rules.length).fill(NOWHERE);
  const raisedAt = new Int32Array(many).fill(NOWHERE);
  const clashes = new Map<string, { rules: [number, number]; step: Step }>();
  const faults: { rules: number[]; step: Step }[] = [];
  const inFaults = new Set<number>();

  now.set(packed.start);
  found.add(now);
  const alsoAt = also.map(found.add);
  while (reachedBy.length < found.size()) reachedBy = longer(reachedBy);
  reachedBy.fill(NOWHERE, 0, found.size());

  // Where no rule waits for a move, nothing can happen. Only at the start may "auto" rules still have something to do.
  const isEmpty = Int32Array.from(packed.rulesOf, (list) => (list.rules.length === 0 ? 1 : 0));
  // Moves that name a hidden fact are possible only while it is locked. Of those with the same rules, the first possible
  // one is played, and the others do the same. For each move that is the first of its kind: in which situation one was
  // played last, and which.
  const isNaming = Int32Array.from(packed.lockOf, (lock) => (lock ? 1 : 0));
  const namedIn = new Int32Array(many).fill(NOWHERE);
  const namedBy = new Int32Array(many);

  /**
   * The watched number before the event of a step. At the start, "auto" rules may still have something to do, and
   * whatever they do there is not the work of the first event.
   */
  const levelBefore = (situation: number): number => {
    if (!watch) return 0;
    if (situation > 0) return readField(found.all(), situation * words, watch);
    now.set(packed.start);
    return readField(player.settle() ? now : packed.start, 0, watch);
  };

  /** Everything about one step that has to be remembered. */
  const note = (step: Step, settled: boolean): void => {
    for (let i = 0; i < count.tried; i++) {
      const rule = at(tried, i);
      if (triedAt[rule] === NOWHERE) triedAt[rule] = step;
      if (settled && ranAt[rule] === NOWHERE) ranAt[rule] = step;
    }
    for (let i = 0; i < clashed.length; i += 2) {
      const a = clashed[i] as number;
      const b = clashed[i + 1] as number;
      const name = `${Math.min(a, b)} ${Math.max(a, b)}`;
      if (!clashes.has(name)) clashes.set(name, { rules: [a, b], step });
    }
    if (settled) {
      if (!marks) return;
      let bits = 0;
      for (let i = 0; i < count.ran; i++) bits |= at(marks, at(tried, i));
      marked[step] = bits;
      return;
    }
    const rules = [...tried.subarray(count.lastRound, count.tried)];
    // Rules that go round in a circle are met in many situations, and at any point of the circle. It counts as another
    // fault only if its last round has a rule that ran in none of the faults before.
    if (rules.some((rule) => !inFaults.has(rule))) faults.push({ rules, step });
    for (const rule of tried.subarray(0, count.tried)) inFaults.add(rule);
  };

  /** Tries every move in the situations from one to another. Apart from the loop below, so that it runs fast. */
  const expand = (from: number, to: number): void => {
    for (let situation = from; situation < to; situation++) {
      const offset = situation * words;
      if (readField(found.all(), offset, packed.ending) !== 0) {
        next.fill(NOWHERE, situation * many, (situation + 1) * many);
        continue;
      }
      const level = levelBefore(situation);
      for (let move = 0; move < many; move++) {
        const step = situation * many + move;
        let twinMove = at(twinOf, move);
        if (at(isNaming, move) === 1) {
          if (!isPossible(packed, move, found.all(), offset)) {
            next[step] = NOWHERE;
            continue;
          }
          if (at(namedIn, twinMove) !== situation) {
            namedIn[twinMove] = situation;
            namedBy[twinMove] = move;
          }
          twinMove = at(namedBy, twinMove);
        }
        if (twinMove !== move) {
          const twin = situation * many + twinMove;
          next[step] = at(next, twin);
          if (marks) marked[step] = at(marked, twin);
          continue;
        }
        if (situation > 0 && at(isEmpty, move) === 1) {
          next[step] = situation;
          continue;
        }
        const all = found.all();
        for (let w = 0; w < words; w++) now[w] = at(all, offset + w);
        const settled = player.play(move, situation > 0);
        if (count.tried > 0) note(step, settled);
        if (!settled) {
          next[step] = NOWHERE;
          continue;
        }
        if (watch && raisedAt[move] === NOWHERE && readField(now, 0, watch) > level) raisedAt[move] = step;
        const size = found.size();
        const to = found.add(now);
        next[step] = to;
        if (to === NOWHERE) return;
        if (to === size) {
          if (to === reachedBy.length) reachedBy = longer(reachedBy);
          reachedBy[to] = step;
        }
      }
    }
  };

  let done = 0;
  while (done < found.size() && !found.isFull()) {
    const to = Math.min(done + BATCH, found.size());
    while (next.length < to * many) {
      next = longer(next);
      if (marks) marked = longer(marked);
    }
    expand(done, to);
    done = to;
    yield found.size();
  }
  return {
    packed,
    size: found.size(),
    also: alsoAt,
    tooMany: found.isFull(),
    all: found.all(),
    next,
    reachedBy,
    triedAt,
    ranAt,
    clashes: [...clashes.values()],
    faults,
    raisedAt,
    marked,
  };
}

function longer(list: Int32Array<ArrayBuffer>): Int32Array<ArrayBuffer> {
  const twice = new Int32Array(list.length * 2);
  twice.set(list);
  return twice;
}

/** Remembers situations, each once. A Map would need an object or a text for each. */
function createStore(words: number, most: number) {
  let all = new Int32Array(1024 * words);
  // Where to look for a situation: its number + 1, at a place worked out from its content. 0 is empty.
  let places = new Int32Array(4096);
  let size = 0;
  let full = false;

  const placeOf = (list: Int32Array, offset: number): number => {
    let mix = 0;
    for (let w = 0; w < words; w++) {
      mix = Math.imul(mix ^ at(list, offset + w), 0x9e3779b1);
      mix ^= mix >>> 15;
    }
    let place = mix & (places.length - 1);
    for (;;) {
      const there = at(places, place);
      if (there === 0) return place;
      let same = true;
      for (let w = 0; w < words && same; w++) same = at(all, (there - 1) * words + w) === at(list, offset + w);
      if (same) return place;
      place = (place + 1) & (places.length - 1);
    }
  };

  /** The number of a situation, new or known. NOWHERE if there is no room for a new one. */
  const add = (situation: Int32Array): number => {
    const place = placeOf(situation, 0);
    const there = at(places, place);
    if (there !== 0) return there - 1;
    if (size === most) {
      full = true;
      return NOWHERE;
    }
    if ((size + 1) * words > all.length) all = longer(all);
    all.set(situation, size * words);
    places[place] = ++size;
    if (size * 2 > places.length) {
      places = new Int32Array(places.length * 2);
      for (let i = 0; i < size; i++) places[placeOf(all, i * words)] = i + 1;
    }
    return size - 1;
  };
  return { add, all: () => all, size: () => size, isFull: () => full };
}

/** The moves that lead to a situation, by the shortest way. */
export function wayTo({ reachedBy, packed }: Situations, situation: number): Move[] {
  const way: Move[] = [];
  for (let step = at(reachedBy, situation); step !== NOWHERE; ) {
    way.unshift(moveOf(packed, step));
    step = at(reachedBy, Math.floor(step / packed.moves.length));
  }
  return way;
}

/** The moves up to and with a step. */
export function wayThrough(map: Situations, step: Step): Move[] {
  return [...wayTo(map, Math.floor(step / map.packed.moves.length)), moveOf(map.packed, step)];
}

function moveOf({ moves }: Packed, step: Step): Move {
  return moves[step % moves.length] as Move;
}

/**
 * Looks for the shortest way from the start to each ending, by a part of the moves. Each move has a price: 0 is free,
 * 1 counts, and undefined is not allowed. No way may cost more than `most`.
 * Gives the endings it reached, by their place in the scenario.
 */
export function waysToEndings(
  map: Situations,
  price: (move: Move) => 0 | 1 | undefined,
  most = 0,
): ReadonlyMap<number, readonly Move[]> {
  const { packed, size, next, all } = map;
  const many = packed.moves.length;
  const prices = Int32Array.from(packed.moves, (move) => price(move) ?? NOWHERE);
  // A point is a situation together with what the way to it has cost.
  const from = new Int32Array(size * (most + 1)).fill(NOWHERE);
  const by = new Int32Array(from.length);
  const queue = new Int32Array(from.length);
  const ways = new Map<number, readonly Move[]>();
  let last = 1;
  from[0] = 0;
  for (let head = 0; head < last; head++) {
    const point = at(queue, head);
    const situation = point % size;
    const ending = readField(all, situation * packed.words, packed.ending);
    if (ending !== 0) {
      if (!ways.has(ending - 1)) ways.set(ending - 1, trace(point));
      continue;
    }
    for (let move = 0; move < many; move++) {
      const to = at(next, situation * many + move);
      if (to === NOWHERE || prices[move] === NOWHERE) continue;
      const point2 = to + point - situation + at(prices, move) * size;
      if (point2 >= from.length || from[point2] !== NOWHERE) continue;
      from[point2] = point;
      by[point2] = move;
      queue[last++] = point2;
    }
  }
  return ways;

  function trace(end: number): Move[] {
    const way: Move[] = [];
    for (let point = end; point !== 0; point = at(from, point)) way.unshift(packed.moves[at(by, point)] as Move);
    return way;
  }
}

/** For each situation, 1 if some ending can still be reached from it. */
export function canStillEnd(map: Situations): Int32Array {
  return stepsToEnding(map, () => true).map((steps) => (steps === NOWHERE ? 0 : 1));
}

/**
 * For each situation, the fewest steps to one of the endings that are looked for, by the moves of this map. NOWHERE if
 * there is no way. `isWanted` gets an ending by its place in the scenario.
 */
export function stepsToEnding(
  { packed, size, next, all }: Situations,
  isWanted: (ending: number) => boolean,
): Int32Array {
  const many = packed.moves.length;
  // The steps into each situation, sorted by the situation they lead to.
  const begins = new Int32Array(size + 1);
  for (let step = 0; step < size * many; step++) {
    const to = at(next, step);
    if (to !== NOWHERE) begins[to + 1] = at(begins, to + 1) + 1;
  }
  for (let i = 0; i < size; i++) begins[i + 1] = at(begins, i + 1) + at(begins, i);
  const into = new Int32Array(at(begins, size));
  const filled = begins.slice();
  for (let step = 0; step < size * many; step++) {
    const to = at(next, step);
    if (to === NOWHERE) continue;
    into[at(filled, to)] = Math.floor(step / many);
    filled[to] = at(filled, to) + 1;
  }

  const steps = new Int32Array(size).fill(NOWHERE);
  const queue = new Int32Array(size);
  let last = 0;
  const reach = (situation: number, count: number) => {
    if (steps[situation] !== NOWHERE) return;
    steps[situation] = count;
    queue[last++] = situation;
  };
  for (let i = 0; i < size; i++) {
    const ending = readField(all, i * packed.words, packed.ending);
    if (ending !== 0 && isWanted(ending - 1)) reach(i, 0);
  }
  for (let head = 0; head < last; head++) {
    const situation = at(queue, head);
    for (let i = at(begins, situation); i < at(begins, situation + 1); i++) {
      reach(at(into, i), at(steps, situation) + 1);
    }
  }
  return steps;
}

/** Runs something that reports its progress to the end, without looking at it. */
export function finish<T>(work: Generator<unknown, T>): T {
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
  }
}
