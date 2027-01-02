import type { ScenarioContent } from '@caresim/contracts';
import { type Finding, finding } from './findings.ts';
import { libraryGroup } from './library.ts';
import { at, createPlayer, type Move, readField } from './packed.ts';
import { findWords, wordsOf } from './quotes.ts';
import { AUTO, type ReadOnly, type ScenarioRule } from './scenario.ts';
import type { Situations } from './walk.ts';

// CHK-11: "Wording that contains a hidden fact's guard terms before it can be unlocked".

type Content = ReadOnly<ScenarioContent>;

/** When the Patient model, the Listener or a trainee gets a piece of wording. */
type Shown =
  | { readonly when: 'from the start' }
  | { readonly when: 'stage' | 'ending' | 'event' | 'rule' | 'fact'; readonly id: string };
type Wording = {
  readonly place: string;
  /** Missing for an ID, which is the same in every language. */
  readonly language?: string;
  readonly text: string;
  readonly shown: Shown;
};

const START: Shown = { when: 'from the start' };

/** The latest moment from which on an answer may be said, whatever its other conditions are. */
function whenAnswered({ needs, ending, stages }: NonNullable<Content['answers']>[number]): Shown[] {
  if (needs !== undefined) return [{ when: 'fact', id: needs }];
  if (ending !== undefined) return [{ when: 'ending', id: ending }];
  return stages?.map((id) => ({ when: 'stage', id })) ?? [START];
}

/**
 * All wording that must not give a fact away, and when it is shown. Left out: what only the Debrief and people who may
 * see hidden facts get, which is the rubric.
 */
function* wordingOf(content: Content): Generator<Wording> {
  const { characters, facts, stages, events, rules, endings, perception, hints, answers = [] } = content;
  const has = (list: readonly { readonly id: string }[], id: string) => list.some((one) => one.id === id);

  for (const [language, words] of Object.entries(content.text)) {
    const say = function* (place: string, shown: Shown, ...texts: (string | undefined)[]): Generator<Wording> {
      for (const text of texts)
        if (text !== undefined) yield { place: `text.${language}.${place}`, language, text, shown };
    };
    yield* say('title', START, words.title);
    yield* say('briefing', START, words.briefing);
    yield* say('contentNote', START, words.contentNote);
    for (const [id, one] of Object.entries(words.characters ?? {})) {
      if (!has(characters, id)) continue;
      yield* say(`characters.${id}.name`, START, one.name);
      yield* say(`characters.${id}.persona`, START, one.persona);
    }
    for (const [id, one] of Object.entries(words.facts ?? {})) {
      const fact = facts.find((entry) => entry.id === id);
      if (!fact) continue;
      yield* say(`facts.${id}.tell`, START, one.tell);
      // The Patient knows a known fact from the first turn on. No rule has to unlock it.
      yield* say(`facts.${id}.fact`, fact.visibility === 'known' ? START : { when: 'fact', id }, one.fact);
      yield* say(`facts.${id}.said`, { when: 'fact', id }, one.said);
    }
    for (const [id, one] of Object.entries(words.stages ?? {})) {
      if (!has(stages, id)) continue;
      const shown: Shown = { when: 'stage', id };
      yield* say(`stages.${id}.name`, shown, one.name);
      yield* say(`stages.${id}.direction`, shown, one.direction);
      yield* say(`stages.${id}.cue`, shown, one.cue);
      yield* say(`stages.${id}.nudge`, shown, one.nudge);
      yield* say(`stages.${id}.fallback`, shown, ...(one.fallback ?? []));
    }
    // The Listener is told about every event from the first turn on, and must never receive a hidden fact.
    for (const [id, one] of Object.entries(words.events ?? {})) {
      if (!has(events, id)) continue;
      yield* say(`events.${id}.name`, START, one.name);
      yield* say(`events.${id}.meaning`, START, one.meaning);
    }
    for (const [id, text] of Object.entries(words.hints ?? {})) {
      const hint = hints.find((one) => one.id === id);
      if (hint) yield* say(`hints.${id}`, hint.stage === undefined ? START : { when: 'stage', id: hint.stage }, text);
    }
    for (const [id, text] of Object.entries(words.because ?? {})) {
      if (has(rules, id)) yield* say(`because.${id}`, { when: 'rule', id }, text);
    }
    for (const [id, one] of Object.entries(words.endings ?? {})) {
      if (!has(endings, id)) continue;
      yield* say(`endings.${id}.name`, { when: 'ending', id }, one.name);
      yield* say(`endings.${id}.line`, { when: 'ending', id }, one.line);
    }
    // By the event, or by the name of the feeling: the contract allows both.
    for (const [id, text] of Object.entries(words.perception ?? {})) {
      for (const { event, feels } of perception) {
        if (event === id || feels === id) yield* say(`perception.${id}`, { when: 'event', id: event }, text);
      }
    }
    // Whoever picks an answer reads all of it but "words". Those are what the trainee says, and only our code looks at them.
    for (const [id, one] of Object.entries(words.answers ?? {})) {
      const answer = answers.find((entry) => entry.id === id);
      if (!answer) continue;
      for (const shown of whenAnswered(answer)) {
        yield* say(`answers.${id}.say`, shown, ...(one.say ?? []));
        yield* say(`answers.${id}.about`, shown, one.about);
        yield* say(`answers.${id}.meaning`, shown, ...(one.meaning ?? []));
      }
    }
  }
}

/**
 * IDs that an author makes up, and that reach the Patient, the Listener or a trainee's browser as they are. Their parts between "_"
 * are read as words. The names of the library are free: nobody can change them, and they are the same everywhere. So is
 * "trust", which every scenario has.
 * A trainee can ask for the state after each turn (`attempts.replay`). It holds the stage, the names of all numbers, the
 * rules marked "once" that have run, and the ending.
 */
function* idsShown({
  meta,
  characters,
  vars,
  events,
  stages,
  rules,
  endings,
  perception,
  hints,
}: Content): Generator<Wording> {
  if (meta.setting !== undefined) yield { place: 'meta.setting', text: meta.setting, shown: START };
  for (const topic of meta.topics) yield { place: `meta.topics.${topic}`, text: topic, shown: START };
  for (const { id, ...character } of characters) {
    // The Patient model gets the last two.
    for (const part of ['figure', 'speechStyle', 'voice'] as const) {
      const text = character[part];
      if (text !== undefined) yield { place: `characters.${id}.${part}`, text, shown: START };
    }
  }
  for (const { id, stage } of hints)
    yield { place: `hints.${id}`, text: id, shown: stage === undefined ? START : { when: 'stage', id: stage } };
  for (const { id } of vars) {
    if (id !== 'trust') yield { place: `vars.${id}`, text: id, shown: START };
  }
  for (const { id } of events) {
    if (!libraryGroup(id)) yield { place: `events.${id}`, text: id, shown: START };
  }
  for (const { id, once } of rules) {
    if (once) yield { place: `rules.${id}`, text: id, shown: { when: 'rule', id } };
  }
  for (const { id } of endings) yield { place: `endings.${id}`, text: id, shown: { when: 'ending', id } };
  for (const { id, cue, nudge } of stages) {
    const shown: Shown = { when: 'stage', id };
    yield { place: `stages.${id}`, text: id, shown };
    if (cue !== undefined) yield { place: `stages.${id}.cue`, text: cue, shown };
    if (nudge) yield { place: `stages.${id}.nudge.cue`, text: nudge.cue, shown };
  }
  for (const { event, feels } of perception) {
    if (!libraryGroup(feels))
      yield { place: `perception.${event}.feels`, text: feels, shown: { when: 'event', id: event } };
  }
}

/** Wording with a guard term of a hidden fact in it. That is no fault yet: he may have told it by then. */
export type Suspect = { readonly fact: string; readonly place: string; readonly shown: Shown };

export function findSuspects(content: Content): Suspect[] {
  const terms = content.facts
    .filter((fact) => fact.visibility === 'hidden')
    .flatMap(({ id: fact, guardTerms }) =>
      Object.entries(guardTerms).map(([language, list]) => ({ fact, language, terms: list.map(wordsOf) })),
    );
  // A fact's own text is shown only once it is unlocked, so there is no need to look for it.
  return [...wordingOf(content), ...idsShown(content)].flatMap(({ place, language, text, shown }) => {
    const said = wordsOf(text);
    return terms
      .filter(
        (guard) =>
          (language === undefined || guard.language === language) &&
          !(shown.when === 'fact' && shown.id === guard.fact),
      )
      .filter((guard) => guard.terms.some((term) => findWords(said, term) !== undefined))
      .map(({ fact }) => ({ fact, place, shown }));
  });
}

/** Facts whose suspects have to be looked for on the map, because they are shown only later. */
const lateFacts = (suspects: readonly Suspect[]) => [
  ...new Set(suspects.filter(({ shown }) => shown.when !== 'from the start').map((one) => one.fact)),
];
// Three marks for each fact, in one whole number: in this step it was unlocked, a rule of the event said something
// about it, or an "auto" rule did. The contract allows 10 hidden facts.
const unlocked = (fact: number) => 1 << fact;
const said = (fact: number) => 1 << (fact + 10);
const saidByAuto = (fact: number) => 1 << (fact + 20);

/** What the walk has to remember about each rule, so that `findLeaks` need not walk again. */
export function marksFor({ rules }: Content, suspects: readonly Suspect[]): Int32Array | undefined {
  const facts = lateFacts(suspects);
  if (facts.length === 0) return undefined;
  return Int32Array.from(rules, (rule) => {
    let bits = 0;
    facts.forEach((fact, i) => {
      if (rule.do.some((effect) => 'unlock' in effect && effect.unlock === fact)) bits |= unlocked(i);
      if (suspects.some((one) => one.fact === fact && isShownBy(rule, one.shown))) {
        bits |= rule.on === AUTO ? saidByAuto(i) : said(i);
      }
    });
    return bits;
  });
}

/** Whether something is shown whenever this rule runs. */
function isShownBy(rule: ScenarioRule, shown: Shown): boolean {
  if (shown.when === 'rule') return rule.id === shown.id;
  return shown.when === 'fact' && rule.do.some((effect) => 'unlock' in effect && effect.unlock === shown.id);
}

/**
 * Finds wording that is shown while the fact in it is still locked. For each fact with a suspect, it goes over the map
 * again without the steps that unlock that fact: whatever is still shown there is shown too early.
 * Without a map, only wording that is shown from the start can be judged.
 */
export function findLeaks(suspects: readonly Suspect[], map: Situations | undefined): Finding[] {
  const leaks = new Map<string, readonly Move[]>();
  const leak = (place: string, way: readonly Move[]) => {
    const known = leaks.get(place);
    if (!known || way.length < known.length) leaks.set(place, way);
  };
  for (const { place, shown } of suspects) if (shown.when === 'from the start') leak(place, []);
  if (map) {
    lateFacts(suspects).forEach((fact, i) => {
      const open = suspects.filter((one) => one.fact === fact && one.shown.when !== 'from the start');
      for (const [place, way] of shownWhileLocked(map, i, open)) leak(place, way);
    });
  }
  return [...leaks].map(([place, way]) => finding('CHK-11', place, way));
}

/** The places shown while a fact is locked, each with the shortest way there. */
function shownWhileLocked(map: Situations, fact: number, suspects: readonly Suspect[]): Map<string, Move[]> {
  const { packed, size, all, next, marked } = map;
  const { rules } = packed.scenario;
  const many = packed.moves.length;
  const found = new Map<string, Move[]>();
  const open = new Set(suspects);

  // Breadth first again, so the first way found is the shortest. -1: not reached yet.
  const reachedBy = new Int32Array(size).fill(-1);
  const queue = new Int32Array(size);
  let last = 1;
  const wayTo = (step: number): Move[] => {
    const way: Move[] = [];
    for (let one = step; ; one = at(reachedBy, Math.floor(one / many))) {
      way.unshift(packed.moves[one % many] as Move);
      if (one < many) return way; // A step from the start.
    }
  };

  // What is still looked for: rules, moves that could make one of them run, and events. Kept as numbers, because they
  // are asked about in every step.
  const awaitsRule = new Int32Array(rules.length);
  // For each move: the marks that make it worth playing a step again.
  const worthIt = new Int32Array(many);
  const awaitsEvent = new Int32Array(many);
  const lookAgain = () => {
    const shown = [...open].map((one) => one.shown);
    rules.forEach((rule, r) => {
      // A rule that never ran anywhere is not worth waiting for.
      awaitsRule[r] = at(map.ranAt, r) >= 0 && shown.some((one) => isShownBy(rule, one)) ? 1 : 0;
    });
    packed.moves.forEach(({ event }, m) => {
      const awaits = (on: string) => rules.some((rule, r) => awaitsRule[r] === 1 && rule.on === on);
      worthIt[m] = (awaits(event) ? said(fact) : 0) | (awaits(AUTO) ? saidByAuto(fact) : 0);
      awaitsEvent[m] = shown.some((one) => one.when === 'event' && one.id === event) ? 1 : 0;
    });
  };
  lookAgain();

  const show = (is: (shown: Shown) => boolean, step: number | undefined) => {
    for (const one of open) {
      if (!is(one.shown)) continue;
      open.delete(one);
      if (!found.has(one.place)) found.set(one.place, step === undefined ? [] : wayTo(step));
    }
    lookAgain();
  };
  const awaitsStage = Int32Array.from(packed.stages, (id) =>
    suspects.some(({ shown }) => shown.when === 'stage' && shown.id === id) ? 1 : 0,
  );
  // Endings count from 1.
  const awaitsEnding = Int32Array.from(['', ...packed.endings], (id) =>
    suspects.some(({ shown }) => shown.when === 'ending' && shown.id === id) ? 1 : 0,
  );

  // For each move that is the first of its kind: the situation in which one like it was looked at last.
  const lookedIn = new Int32Array(many).fill(-1);
  const player = createPlayer(packed);
  /** Plays a step again, to see which of the rules that are looked for ran in it. */
  const playAgain = (step: number): void => {
    const situation = Math.floor(step / many);
    for (let w = 0; w < packed.words; w++) player.now[w] = at(all, situation * packed.words + w);
    player.play(step % many, situation > 0);
    for (let i = 0; i < player.count.ran; i++) {
      const rule = at(player.tried, i);
      if (at(awaitsRule, rule) === 1) show((shown) => isShownBy(rules[rule] as ScenarioRule, shown), step);
    }
  };

  for (let head = 0; head < last && open.size > 0; head++) {
    const situation = at(queue, head);
    const stage = readField(all, situation * packed.words, packed.stage);
    const ending = readField(all, situation * packed.words, packed.ending);
    const cameBy = situation === 0 ? undefined : at(reachedBy, situation);
    if (at(awaitsStage, stage) === 1) {
      awaitsStage[stage] = 0;
      show((shown) => shown.when === 'stage' && shown.id === packed.stages[stage], cameBy);
    }
    if (at(awaitsEnding, ending) === 1) {
      awaitsEnding[ending] = 0;
      show((shown) => shown.when === 'ending' && shown.id === packed.endings[ending - 1], cameBy);
    }
    for (let move = 0; move < many; move++) {
      const step = situation * many + move;
      const to = at(next, step);
      if (to < 0) continue;
      // Moves with the same rules do the same, so the first possible one is enough.
      const twin = at(packed.twinOf, move);
      if (at(lookedIn, twin) === situation) continue;
      lookedIn[twin] = situation;
      const marks = at(marked, step);
      if ((marks & unlocked(fact)) !== 0) continue;
      if (at(awaitsEvent, move) === 1) {
        show((shown) => shown.when === 'event' && shown.id === packed.moves[move]?.event, step);
      }
      if ((marks & at(worthIt, move)) !== 0) playAgain(step);
      if (to !== 0 && at(reachedBy, to) === -1) {
        reachedBy[to] = step;
        queue[last++] = to;
      }
    }
  }
  return found;
}
