import { groupOf, libraryGroup } from './library.ts';
import { createPlayer, isPossible, keepWhatCounts, movesOf, type Packed, pack, readField } from './packed.ts';
import { PROFILE_NAMES, PROFILES, type Profile, type ProfileName } from './profiles.ts';
import { randomNumbers } from './random.ts';
import { brokenRules, hiddenFacts, MOST_TURNS, type Scenario } from './scenario.ts';

// The swarm: design, section 8, "Swarm test". Made-up trainees walk through a scenario, by the same rules as real ones.
// No AI. One thing happens in each turn.

/** How many there are, a quarter of each profile (design, sections 8 and 12.5). */
export const TRAINEES = 2_000;
/** Somebody is stuck in a stage after this many turns there: a third of the longest visit. */
export const LONG = 10;
/** "Many" is one in twenty of all. With 2,000 that is 100, a fifth of one profile. */
export const MANY = 1 / 20;

/** A number for all trainees together, and for each profile. */
export type Counts = { readonly [who in ProfileName | 'all']: number };

export type Place = { readonly kind: 'stage' | 'ending'; readonly id: string };

export type Swarm = {
  readonly seed: number;
  /** How many walked. `endings`, `unfinished` and `stopped` together always give this number. */
  readonly trainees: Counts;
  /** In the order of the scenario, also those nobody reached. */
  readonly endings: readonly {
    readonly id: string;
    readonly people: Counts;
    /** Of all trainees, and of each profile: from 0 to 1. */
    readonly share: Counts;
  }[];
  /** Still in the visit after 30 turns, when it closes by itself. */
  readonly unfinished: Counts;
  /** "auto" rules did not settle, so the visit could not go on. The checker reports that as CHK-05. */
  readonly stopped: Counts;
  /** How many turns a visit took on average. */
  readonly length: Counts;
  readonly stages: readonly StageCounts[];
  /** The stages where many get stuck, the worst first. */
  readonly stuckIn: readonly StuckPlace[];
  /** Where a point of light can be: all stages, then all endings. Everybody begins at the first one. */
  readonly places: readonly Place[];
  /**
   * Every change of place, for the animation, in the order of the turns. Three numbers each: the turn, counted from 1,
   * the trainee, counted from 0, and the new place. The trainees stand in the order of the profiles, a quarter each.
   */
  readonly moves: Uint16Array;
  /**
   * What each profile would do, but this scenario does not list. If the unsafe events of "oversteps_role" are here, those
   * trainees never really overstep, and their endings say little about that.
   */
  readonly leftOut: { readonly [name in ProfileName]: readonly string[] };
};
export type StageCounts = {
  readonly id: string;
  /** How many were there at some time. */
  readonly came: Counts;
  /** How many turns each of them spent there on average. 0 if nobody came. */
  readonly turns: Counts;
  /** How many of them spent 10 turns or more there. */
  readonly stuck: Counts;
};
export type StuckPlace = {
  readonly stage: string;
  /** How many spent 10 turns or more there, and how many came there at all. */
  readonly people: number;
  readonly came: number;
  /** The profile that has most of them, and how many turns all its people who came spent there on average. */
  readonly most: ProfileName;
  readonly turns: number;
};

/**
 * Sends the made-up trainees through a scenario. The same scenario, seed and number always give the same result.
 * `trainees`: at most 65,536, because `moves` holds small numbers.
 * Throws if a rule names something that does not exist, as playing a turn does.
 */
export function runSwarm(scenario: Scenario, seed: number, trainees = TRAINEES): Swarm {
  const [broken] = brokenRules(scenario);
  if (broken) throw new Error(`Rule "${broken.rule}" cannot be followed: ${broken.problem} "${broken.name}"`);

  const moves = movesOf(scenario, hiddenFacts(scenario));
  const packed = pack(scenario, keepWhatCounts(scenario, moves), moves);
  const { words, stages, endings } = packed;
  const player = createPlayer(packed);
  const next = randomNumbers(seed);
  const chances = PROFILE_NAMES.map((name) => chancesOf(scenario, packed, PROFILES[name]));

  const profileOf = (trainee: number) => Math.floor((trainee * PROFILE_NAMES.length) / trainees);
  const states = new Int32Array(trainees * words);
  for (let i = 0; i < trainees; i++) states.set(packed.start, i * words);
  const placeOf = new Int32Array(trainees);
  const isOut = new Int32Array(trainees);
  const lengths = new Int32Array(trainees);
  /** For each trainee and stage: the turns spent there. -1 if never there. */
  const spent = new Int32Array(trainees * stages.length).fill(-1);
  const list: number[] = [];
  const stopped = new Set<number>();
  for (let i = 0; i < trainees; i++) spent[i * stages.length] = 0;

  // Turn by turn, and not trainee by trainee, so that the list for the animation is in the order it happens.
  for (let turn = 1; turn <= MOST_TURNS; turn++) {
    for (let i = 0; i < trainees; i++) {
      if (isOut[i] === 1) continue;
      const from = placeOf[i] as number;
      const here = i * stages.length + from;
      spent[here] = (spent[here] as number) + 1;
      lengths[i] = turn;

      const offset = i * words;
      for (let w = 0; w < words; w++) player.now[w] = states[offset + w] as number;
      const move = choose(packed, chances[profileOf(i)] as Int32Array, player.now, next);
      if (!player.play(move, turn > 1)) {
        stopped.add(i);
        isOut[i] = 1;
        continue;
      }
      states.set(player.now, offset);
      const ending = readField(player.now, 0, packed.ending);
      const to = ending === 0 ? readField(player.now, 0, packed.stage) : stages.length + ending - 1;
      if (ending !== 0) isOut[i] = 1;
      if (to === from) continue;
      placeOf[i] = to;
      list.push(turn, i, to);
      if (ending === 0) {
        const there = i * stages.length + to;
        spent[there] = Math.max(0, spent[there] as number);
      }
    }
  }

  /** Adds something up over all trainees, and over those of each profile. */
  const sum = (value: (trainee: number) => number): Counts => {
    const byProfile = PROFILE_NAMES.map(() => 0);
    for (let i = 0; i < trainees; i++) {
      const profile = profileOf(i);
      byProfile[profile] = (byProfile[profile] ?? 0) + value(i);
    }
    return toCounts(
      (name) => byProfile[PROFILE_NAMES.indexOf(name)] ?? 0,
      byProfile.reduce((a, b) => a + b, 0),
    );
  };
  const count = (is: (trainee: number) => boolean) => sum((i) => (is(i) ? 1 : 0));

  const people = count(() => true);
  const stageCounts = stages.map((id, s): StageCounts => {
    const spentBy = (i: number) => spent[i * stages.length + s] as number;
    const came = count((i) => spentBy(i) >= 0);
    return {
      id,
      came,
      turns: divide(
        sum((i) => Math.max(0, spentBy(i))),
        came,
      ),
      stuck: count((i) => spentBy(i) >= LONG),
    };
  });
  return {
    seed,
    trainees: people,
    endings: endings.map((id, e) => {
      const reached = count((i) => placeOf[i] === stages.length + e);
      return { id, people: reached, share: divide(reached, people) };
    }),
    unfinished: count((i) => isOut[i] === 0),
    stopped: count((i) => stopped.has(i)),
    length: divide(
      sum((i) => lengths[i] as number),
      people,
    ),
    stages: stageCounts,
    stuckIn: findStuck(stageCounts, trainees),
    places: [
      ...stages.map((id): Place => ({ kind: 'stage', id })),
      ...endings.map((id): Place => ({ kind: 'ending', id })),
    ],
    moves: Uint16Array.from(list),
    leftOut: leftOut(packed),
  };
}

function leftOut({ moves }: Packed): Swarm['leftOut'] {
  const missing = (name: ProfileName) =>
    Object.keys(PROFILES[name].events).filter((event) => !moves.some((move) => move.event === event));
  return {
    skilled: missing('skilled'),
    rushed: missing('rushed'),
    rude: missing('rude'),
    oversteps_role: missing('oversteps_role'),
  };
}

/** For each move, how likely it is for a profile. */
function chancesOf(scenario: Scenario, { moves }: Packed, { events, own }: Profile): Int32Array {
  const known = new Map<string, number>(Object.entries(events));
  return Int32Array.from(moves, ({ event }) => {
    if (libraryGroup(event)) return known.get(event) ?? 0;
    const group = groupOf(scenario, event);
    return (group && own[group]) ?? 0;
  });
}

/** Picks a move by its chance, among those that are possible now. If there is none, the trainee says nothing. */
function choose(packed: Packed, chances: Int32Array, now: Int32Array, next: () => number): number {
  // The first fact that can be named stands for all of them, because together they have one chance.
  const { moves } = packed;
  const naming = nameable(packed, now);
  const canBe = (move: number) => moves[move]?.fact === undefined || move === naming[0];
  let total = 0;
  for (let move = 0; move < chances.length; move++) {
    if (canBe(move)) total += chances[move] as number;
  }
  let left = total > 0 ? next() % total : 0;
  for (let move = 0; move < chances.length; move++) {
    if (!canBe(move)) continue;
    left -= chances[move] as number;
    if (left >= 0) continue;
    return move === naming[0] ? pickFact(packed, naming, next) : move;
  }
  return moves.findIndex((move) => move.event === 'quiet');
}

/** The facts that can be named now. One that no rule listens for counts only if no rule listens for any. */
function nameable(packed: Packed, now: Int32Array): number[] {
  const { moves, lockOf } = packed;
  const naming = moves.flatMap(({ fact }, move) => (fact === undefined ? [] : [move]));
  const heard = naming.filter((move) => lockOf[move]);
  return heard.length === 0 ? naming : heard.filter((move) => isPossible(packed, move, now));
}

/** Any of them, all as likely. Where no rule asks which one it was, the first one does the same as the others. */
function pickFact({ scenario }: Packed, naming: readonly number[], next: () => number): number {
  const matters = scenario.rules.some((rule) => rule.when?.some((condition) => 'names' in condition));
  return naming[matters ? next() % naming.length : 0] as number;
}

function toCounts(of: (name: ProfileName) => number, all: number): Counts {
  return {
    all,
    skilled: of('skilled'),
    rushed: of('rushed'),
    rude: of('rude'),
    oversteps_role: of('oversteps_role'),
  };
}

function divide(a: Counts, b: Counts): Counts {
  const share = (who: keyof Counts) => (b[who] === 0 ? 0 : a[who] / b[who]);
  return toCounts(share, share('all'));
}

function findStuck(stages: readonly StageCounts[], trainees: number): StuckPlace[] {
  return stages
    .filter(({ stuck }) => stuck.all > 0 && stuck.all >= trainees * MANY)
    .map(({ id, came, stuck, turns }) => {
      const most = PROFILE_NAMES.reduce((a, b) => (stuck[b] > stuck[a] ? b : a));
      return { stage: id, people: stuck.all, came: came.all, most, turns: turns[most] };
    })
    .sort((a, b) => b.people - a.people);
}
