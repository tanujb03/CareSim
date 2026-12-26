import { NAMING } from './library.ts';
import { AUTO, type Scenario, type ScenarioRule } from './scenario.ts';
import { type FlagName, numberOf, type State } from './state.ts';
import { MOST_ROUNDS, orderRules } from './turn.ts';

// A second form of the engine, for the checker only. It plays single events many times faster than playEvent, because
// a whole situation is one or two whole numbers instead of an object. playEvent stays the truth: packed.test.ts
// plays 10,000 random scenarios with both and compares everything.

/** Where a part of the situation lies: in which whole number, and at which of its 32 bits. */
export type Field = { readonly word: number; readonly shift: number; readonly mask: number };

/** What a trainee can do in one step. Naming a hidden fact is one move for each fact. */
export type Move = { readonly event: string; readonly fact?: string };

/** A rule as whole numbers. Every list of them is flat: the parts of one entry follow each other. */
type PackedRule = {
  /** Its place in the scenario's own list. */
  readonly index: number;
  /** Numbers it looks at: word, shift, lowest, highest. */
  readonly ranges: Int32Array;
  /** Additions: which number, by how much, and the ceiling or floor (NO_LIMIT if none). */
  readonly adds: Int32Array;
  /** For each word: the bits it clears, and then those it sets. */
  readonly clears: Int32Array;
  readonly puts: Int32Array;
  /** The ending it reaches, counted from 1. 0 if none. */
  readonly ending: number;
};

/** The rules of one event, in the order of step 2. */
type RuleList = {
  readonly rules: readonly PackedRule[];
  /** For each rule and word: the bits the rule looks at, and what they must be. In one list, because it is read most. */
  readonly bits: Int32Array;
  /** Whether two of them could give the same number or the stage a value at equal priority (CHK-04). */
  readonly mayClash: boolean;
};

export type Packed = {
  readonly scenario: Scenario;
  /** How many whole numbers one situation takes. */
  readonly words: number;
  readonly start: Int32Array;
  /** The stages and endings by the number that stands for them. In a situation, endings count from 1. */
  readonly stages: readonly string[];
  readonly endings: readonly string[];
  readonly stage: Field;
  readonly ending: Field;
  readonly numbers: ReadonlyMap<string, Field>;
  readonly facts: ReadonlyMap<string, Field>;
  readonly fired: ReadonlyMap<string, Field>;
  readonly flags: ReadonlyMap<FlagName, Field>;
  readonly moves: readonly Move[];
  /**
   * For a move that names a hidden fact: where that fact is, if some rule listens for it or `Kept` asks for it. It can
   * be made only while the fact is locked, "before he has said so" (design, section 6). Whoever plays moves asks
   * `isPossible` first.
   */
  readonly lockOf: readonly (Field | undefined)[];
  /** The rules of each move. For one that names a fact: only those that can run for that fact. */
  readonly rulesOf: readonly RuleList[];
  /**
   * For each move, the first one with the same rules. Both always do the same, so only one of them needs to be played.
   * Two moves with a lock are not always possible together, so for those it is the first possible one that is played.
   */
  readonly twinOf: Int32Array;
  readonly autos: RuleList;
  /** For two places in the scenario's list of rules, 1 if they clash. */
  readonly clash: Int32Array;
};

/** What a situation holds. The rest is left out before walking. */
export type Kept = {
  readonly numbers: ReadonlySet<string>;
  readonly facts: ReadonlySet<string>;
  readonly flags: ReadonlySet<FlagName>;
  /** Whether it matters which facts can still be named, even those that no rule listens for. Then all are kept. */
  readonly allNaming?: boolean;
};

const NO_RULES: RuleList = { rules: [], bits: new Int32Array(0), mayClash: false };
const NO_LIMIT = -1;
/** A number from 0 to 10. */
const NUMBER_BITS = 4;
const WORD_BITS = 32;
const HIGHEST = 10;

/** An entry that is known to be there. The type of a list of numbers cannot say so. */
export function at(list: Int32Array, i: number): number {
  return list[i] as number;
}

export function readField(words: Int32Array, offset: number, { word, shift, mask }: Field): number {
  return (at(words, offset + word) >>> shift) & mask;
}

/** Whether a move can be made in a situation. */
export function isPossible({ lockOf }: Packed, move: number, words: Int32Array, offset = 0): boolean {
  const lock = lockOf[move];
  return lock === undefined || readField(words, offset, lock) === 0;
}

/** Everything the scenario has. */
export function keepAll(scenario: Scenario): Kept {
  return {
    numbers: new Set(scenario.vars.map((one) => one.id)),
    facts: new Set(scenario.facts.map((one) => one.id)),
    flags: new Set(['criticalUnsafe', 'repairOffered']),
  };
}

/**
 * The first saving of the design, section 8: only what some rule reads can change what happens later.
 *
 * What an "auto" rule changes stays too, even if nobody reads it. "auto" rules run until a round changes nothing, so a
 * number that keeps growing is a fault (CHK-05), and leaving it out would hide that. So does a fact that can be named
 * in one of the moves, if a rule listens for that fact: whether it is still locked decides whether it can be named.
 */
export function keepWhatCounts(scenario: Scenario, moves: readonly Move[]): Kept {
  const kept = { numbers: new Set<string>(), facts: new Set<string>(), flags: new Set<FlagName>() };
  for (const move of moves) {
    if (move.fact !== undefined && isHeard(scenario, move)) kept.facts.add(move.fact);
  }
  for (const rule of scenario.rules) {
    for (const condition of rule.when ?? []) {
      if ('var' in condition) kept.numbers.add(condition.var);
      if ('has' in condition) kept.facts.add(condition.has);
      if ('lacks' in condition) kept.facts.add(condition.lacks);
      if ('flag' in condition) kept.flags.add(condition.flag);
    }
    for (const effect of rule.do) {
      if ('flag' in effect && effect.flag === 'criticalUnsafe') kept.flags.add(effect.flag); // Read by CHK-07.
      if (rule.on !== AUTO) continue;
      if ('add' in effect) kept.numbers.add(effect.add);
      if ('set' in effect) kept.numbers.add(effect.set);
      if ('unlock' in effect) kept.facts.add(effect.unlock);
      if ('flag' in effect) kept.flags.add(effect.flag);
    }
  }
  return kept;
}

/** Whether some rule listens for this move, whatever else that rule asks for. */
export function isHeard({ rules }: Scenario, { event, fact }: Move): boolean {
  return rules.some((rule) => rule.on === event && canBeAbout(rule, fact));
}

/** Whether what a rule asks about the named fact can be true. `fact`: the one that was named, if any. */
function canBeAbout({ when = [] }: ScenarioRule, fact: string | undefined): boolean {
  return when.every((condition) => !('names' in condition) || condition.names === fact);
}

/**
 * Everything that can happen in one step. "quiet" is always one of them, because step 7 plays it whether the scenario
 * lists it or not. An event called "auto" can never happen: that is the word for rules without an event. Nor can a
 * hidden fact be named where there is none.
 */
export function movesOf(scenario: Scenario, hidden: readonly string[]): Move[] {
  const events = new Set([...scenario.events.map((one) => one.id), 'quiet']);
  events.delete(AUTO);
  return [...events].flatMap((event): Move[] =>
    event === NAMING ? hidden.map((fact) => ({ event, fact })) : [{ event }],
  );
}

/** Writes a scenario as whole numbers. Its rules must not be broken: ask `brokenRules` first. */
export function pack(scenario: Scenario, kept: Kept, moves: readonly Move[]): Packed {
  const first = scenario.stages[0];
  if (!first) throw new Error('A scenario without a stage cannot start');

  let word = 0;
  let used = 0;
  const newField = (bits: number): Field => {
    if (used + bits > WORD_BITS) {
      word++;
      used = 0;
    }
    const field = { word, shift: used, mask: 2 ** bits - 1 };
    used += bits;
    return field;
  };
  const fieldsFor = <T extends string>(names: Iterable<T>, bits: number) =>
    new Map([...new Set(names)].map((name) => [name, newField(bits)] as const));

  const stages = idsOf(scenario.stages);
  const endings = idsOf(scenario.endings);
  const stage = newField(bitsFor(stages.length));
  const ending = newField(bitsFor(endings.length + 1));
  const flags = fieldsFor(kept.flags, 1);
  const numbers = fieldsFor(kept.numbers, NUMBER_BITS);
  const facts = fieldsFor(kept.facts, 1);
  const fired = fieldsFor(
    scenario.rules.filter((rule) => rule.once).map((rule) => rule.id),
    1,
  );
  const words = word + 1;

  const start = new Int32Array(words);
  for (const { id, start: value } of scenario.vars) {
    const field = numbers.get(id);
    if (field) put(start, new Int32Array(words), field, value);
  }

  const numberNames = [...numbers.keys()];
  const packRule = (rule: ScenarioRule): { packed: PackedRule; bits: number[] } | undefined => {
    const looksAt = new Int32Array(words);
    const wants = new Int32Array(words);
    const clears = new Int32Array(words);
    const puts = new Int32Array(words);
    const limits = new Map<Field, { low: number; high: number }>();
    const adds: number[] = [];
    let end = 0;
    let possible = true;

    /** One more part that must be equal to a value. Two different values for one part can never both be true. */
    const must = (field: Field | undefined, value: number) => {
      if (!field) return;
      if (readField(looksAt, 0, field) !== 0 && readField(wants, 0, field) !== value) possible = false;
      put(wants, looksAt, field, value);
    };
    const mustBeWithin = (name: string, low: number, high: number) => {
      const field = numbers.get(name);
      if (!field) return;
      const now = limits.get(field) ?? { low: 0, high: HIGHEST };
      limits.set(field, { low: Math.max(now.low, low), high: Math.min(now.high, high) });
    };
    const change = (field: Field | undefined, value: number) => {
      if (field) put(puts, clears, field, value);
    };

    if (rule.once) must(fired.get(rule.id), 0);
    for (const condition of rule.when ?? []) {
      if ('stage' in condition) must(stage, stages.indexOf(condition.stage));
      else if ('atLeast' in condition) mustBeWithin(condition.var, condition.atLeast, HIGHEST);
      else if ('atMost' in condition) mustBeWithin(condition.var, 0, condition.atMost);
      else if ('has' in condition) must(facts.get(condition.has), 1);
      else if ('lacks' in condition) must(facts.get(condition.lacks), 0);
      else if ('flag' in condition) must(flags.get(condition.flag), condition.is ? 1 : 0);
      // "names" is settled before: only rules that can be about the named fact come here.
    }
    if (!possible) return undefined;

    if (rule.once) change(fired.get(rule.id), 1);
    for (const effect of rule.do) {
      if ('add' in effect) {
        const number = numberNames.indexOf(effect.add);
        const limit = effect.by > 0 ? effect.ceiling : effect.floor;
        if (number !== -1) adds.push(number, effect.by, limit ?? NO_LIMIT);
      }
      if ('set' in effect) change(numbers.get(effect.set), effect.to);
      if ('unlock' in effect) change(facts.get(effect.unlock), 1);
      if ('flag' in effect) change(flags.get(effect.flag), 1);
      if ('goTo' in effect) change(stage, stages.indexOf(effect.goTo));
      if ('end' in effect) end ||= endings.indexOf(effect.end) + 1;
    }
    const packed: PackedRule = {
      index: scenario.rules.indexOf(rule),
      ranges: Int32Array.from([...limits].flatMap(([field, { low, high }]) => [field.word, field.shift, low, high])),
      adds: Int32Array.from(adds),
      clears,
      puts,
      ending: end,
    };
    return { packed, bits: [...looksAt].flatMap((looked, w) => [looked, at(wants, w)]) };
  };

  const clash = findClashes(scenario);
  const listFor = (on: string, fact?: string): RuleList => {
    const about = scenario.rules.filter((rule) => rule.on === on && canBeAbout(rule, fact));
    const found = orderRules(about).flatMap((rule) => packRule(rule) ?? []);
    const rules = found.map((one) => one.packed);
    const mayClash = rules.some((a) => rules.some((b) => at(clash, a.index * scenario.rules.length + b.index) === 1));
    return { rules, bits: Int32Array.from(found.flatMap((one) => one.bits)), mayClash };
  };
  const lockOf = moves.map((move) => {
    const { fact } = move;
    if (fact === undefined || !(kept.allNaming || isHeard(scenario, move))) return undefined;
    const field = facts.get(fact);
    if (!field) throw new Error(`"${fact}" can be named, so it has to be kept`);
    return field;
  });
  // Each named fact has its own list. Facts that no rule tells apart share one, and then only one of them is played.
  const lists = new Map<string, RuleList>();
  const rulesOf = moves.map(({ event, fact }, move) => {
    const list = listFor(event, fact);
    const name = [event, lockOf[move] ? 'locked' : 'free', ...list.rules.map((rule) => rule.index)].join(' ');
    const same = lists.get(name) ?? list;
    lists.set(name, same);
    return same;
  });
  return {
    scenario,
    words,
    start,
    stages,
    endings,
    stage,
    ending,
    numbers,
    facts,
    fired,
    flags,
    moves,
    lockOf,
    rulesOf,
    twinOf: Int32Array.from(rulesOf, (list) => rulesOf.indexOf(list)),
    autos: listFor(AUTO),
    clash,
  };
}

/** Writes a state of the engine as whole numbers. What is not kept is left out. */
export function packState(packed: Packed, state: State): Int32Array {
  const words = new Int32Array(packed.words);
  const write = (field: Field | undefined, value: number) => {
    if (field) put(words, new Int32Array(packed.words), field, value);
  };
  write(packed.stage, packed.stages.indexOf(state.stage));
  write(packed.ending, state.ending === undefined ? 0 : packed.endings.indexOf(state.ending) + 1);
  for (const [name, field] of packed.numbers) write(field, numberOf(state, name));
  for (const fact of state.facts) write(packed.facts.get(fact), 1);
  for (const rule of state.fired) write(packed.fired.get(rule), 1);
  for (const flag of state.flags) write(packed.flags.get(flag), 1);
  return words;
}

/** Each ID once, and in the order of the scenario. */
export function idsOf(list: readonly { readonly id: string }[]): string[] {
  return [...new Set(list.map((one) => one.id))];
}

/** How many bits it takes to tell this many things apart. */
function bitsFor(count: number): number {
  return Math.max(1, WORD_BITS - Math.clz32(count - 1));
}

/** Writes a value into its bits, and marks those bits. */
function put(words: Int32Array, marks: Int32Array, { word, shift, mask }: Field, value: number): void {
  words[word] = (at(words, word) & ~(mask << shift)) | (value << shift);
  marks[word] = at(marks, word) | (mask << shift);
}

/** CHK-04: "Two rules of equal priority that set the same number, or both change stage, together". */
function findClashes({ rules }: Scenario): Int32Array {
  const clash = new Int32Array(rules.length ** 2);
  const given = rules.map((rule) =>
    rule.do.flatMap((effect) => ('set' in effect ? [effect.set] : 'goTo' in effect ? [STAGE] : [])),
  );
  rules.forEach((a, i) => {
    rules.forEach((b, j) => {
      const same = given[i]?.some((name) => given[j]?.includes(name)) ?? false;
      if (i !== j && a.on === b.on && (a.priority ?? 0) === (b.priority ?? 0) && same) clash[i * rules.length + j] = 1;
    });
  });
  return clash;
}
/** No number can have this name, so the stage is never taken for one. */
const STAGE = ' stage';

/**
 * Plays single events on one situation, `now`, which the caller fills in first. Steps 1 to 6 of the design, section
 * 7.3, in the same order as playEvent.
 */
export type Player = {
  /** Before a move: the situation it starts from. After it: the one it leads to, worth nothing after a fault. */
  readonly now: Int32Array;
  /**
   * Plays a move. False if "auto" rules do not settle. After an ending nothing happens any more.
   * `settled`: in this situation "auto" rules have already run until nothing changed. That is so in every situation
   * but the start. If the event changes nothing either, they need not run again.
   */
  readonly play: (move: number, settled?: boolean) => boolean;
  /** The same without any event: only what "auto" rules still have to do. */
  readonly settle: () => boolean;
  /** Rules whose conditions were true in the last move, in their order, by their place in the scenario. */
  readonly tried: Int32Array;
  readonly count: {
    tried: number;
    /** The first so many of them ran. The others are "auto" rules of the last round, which changed nothing. */
    ran: number;
    /** Where the last round begins. */
    lastRound: number;
  };
  /** Pairs of rules that clashed in the last move, one after the other. */
  readonly clashed: number[];
};

export function createPlayer(packed: Packed): Player {
  const { words, scenario, clash } = packed;
  const many = scenario.rules.length;
  const now = new Int32Array(words);
  const before = new Int32Array(words);
  const numbers = [...packed.numbers.values()];
  const totals = new Int32Array(numbers.length);
  const tried = new Int32Array(many * (MOST_ROUNDS + 1));
  const count = { tried: 0, ran: 0, lastRound: 0 };
  const clashed: number[] = [];
  // Steps 1 and 2 leave the rules of a round here: the first `inRound` of the list. Emptying a list costs more than
  // counting, and this is done millions of times.
  const round: PackedRule[] = [];
  let inRound = 0;

  const isWithin = ({ ranges }: PackedRule): boolean => {
    for (let r = 0; r < ranges.length; r += 4) {
      const value = (at(now, at(ranges, r)) >>> at(ranges, r + 1)) & 15;
      if (value < at(ranges, r + 2) || value > at(ranges, r + 3)) return false;
    }
    return true;
  };

  /** Steps 1 and 2. The list is in order already. */
  const collect = ({ rules, bits, mayClash }: RuleList): void => {
    inRound = 0;
    count.lastRound = count.tried;
    let bit = 0;
    each: for (let r = 0; r < rules.length; r++) {
      bit = r * words * 2;
      for (let w = 0; w < words; w++, bit += 2) if ((at(now, w) & at(bits, bit)) !== at(bits, bit + 1)) continue each;
      const rule = rules[r] as PackedRule;
      if (!isWithin(rule)) continue;
      round[inRound++] = rule;
      tried[count.tried++] = rule.index;
    }
    if (!mayClash) return;
    for (let i = 1; i < inRound; i++) {
      for (let j = 0; j < i; j++) {
        const first = (round[j] as PackedRule).index;
        const second = (round[i] as PackedRule).index;
        if (at(clash, first * many + second) === 1) clashed.push(first, second);
      }
    }
  };

  /** Step 3: every addition looks at the number as it stood before the round. */
  const applyAdditions = (): void => {
    totals.fill(0);
    let any = false;
    for (let r = 0; r < inRound; r++) {
      const { adds } = round[r] as PackedRule;
      for (let a = 0; a < adds.length; a += 3) {
        any = true;
        const number = at(adds, a);
        let by = at(adds, a + 1);
        const limit = at(adds, a + 2);
        if (limit !== NO_LIMIT) {
          const room = limit - readField(now, 0, numbers[number] as Field);
          by = by > 0 ? Math.min(by, Math.max(0, room)) : Math.max(by, Math.min(0, room));
        }
        totals[number] = at(totals, number) + by;
      }
    }
    if (!any) return;
    for (let n = 0; n < numbers.length; n++) {
      const { word, shift, mask } = numbers[n] as Field;
      const value = ((at(now, word) >>> shift) & mask) + at(totals, n);
      const kept = Math.min(HIGHEST, Math.max(0, value));
      now[word] = (at(now, word) & ~(mask << shift)) | (kept << shift);
    }
  };

  /** Step 4: the later rule wins, but the first ending stays. */
  const applyChanges = (): void => {
    const { word, shift, mask } = packed.ending;
    for (let r = 0; r < inRound; r++) {
      const { clears, puts, ending } = round[r] as PackedRule;
      for (let w = 0; w < words; w++) now[w] = (at(now, w) & ~at(clears, w)) | at(puts, w);
      if (ending !== 0 && ((at(now, word) >>> shift) & mask) === 0) now[word] = at(now, word) | (ending << shift);
    }
  };

  const hasEnded = () => readField(now, 0, packed.ending) !== 0;
  const isUnchanged = () => {
    for (let w = 0; w < words; w++) if (at(now, w) !== at(before, w)) return false;
    return true;
  };

  const play = (move: number, settled = false): boolean => playList(packed.rulesOf[move] as RuleList, settled);
  const settle = (): boolean => playList(NO_RULES, false);
  const playList = (list: RuleList, settled: boolean): boolean => {
    count.tried = 0;
    count.ran = 0;
    count.lastRound = 0;
    if (clashed.length > 0) clashed.length = 0;
    if (hasEnded()) return true;
    collect(list);
    count.ran = count.tried;
    if (inRound === 0) {
      if (settled) return true;
    } else {
      before.set(now);
      applyAdditions();
      applyChanges();
      if (hasEnded()) return true;
      if (settled && isUnchanged()) return true;
    }
    // Step 5.
    for (let i = 0; i < MOST_ROUNDS; i++) {
      collect(packed.autos);
      if (inRound === 0) return true;
      before.set(now);
      applyAdditions();
      applyChanges();
      if (isUnchanged()) return true;
      count.ran = count.tried;
      if (hasEnded()) return true;
    }
    return false;
  };
  return { now, play, settle, tried, count, clashed };
}
