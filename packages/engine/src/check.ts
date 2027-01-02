import type { CheckReport, ScenarioContent } from '@caresim/contracts';
import { CHECKS, type Finding, type FindingCode, finding } from './findings.ts';
import { betterEvents, groupOf, libraryGroup, NAMING } from './library.ts';
import {
  createPlayer,
  idsOf,
  isPossible,
  type Kept,
  keepAll,
  keepWhatCounts,
  type Move,
  movesOf,
  pack,
  readField,
} from './packed.ts';
import { betterIfItEnds } from './path.ts';
import { wordsOf } from './quotes.ts';
import { ENGINE_VERSION } from './replay.ts';
import { AUTO, type BrokenRule, brokenRules, hiddenFacts, MOST_TURNS, type ReadOnly } from './scenario.ts';
import {
  canStillEnd,
  finish,
  MOST_SITUATIONS,
  type Situations,
  walk,
  waysToEndings,
  wayThrough,
  wayTo,
} from './walk.ts';
import { findLeaks, findSuspects, marksFor, type Suspect } from './wording.ts';

// The scenario checker: design, section 8. CHK-01 to CHK-23, each under the words of the table there.

type Content = ReadOnly<ScenarioContent>;

/** What the contract calls a CheckReport. The time is missing, because nothing in the engine may look at a clock. */
export type CheckResult = Omit<CheckReport, 'ms'>;

const FAR_AWAY = 20;
const TOO_EASY = 2;
const FULL_TRUST = 8;
const TRUST = 'trust';
const HELP = 'called_for_help';
const ENGLISH = 'en';

/**
 * Checks a scenario. Gives the number of situations found so far, now and then, and the result at the end, so that
 * whoever runs it can show progress and stop. `checkScenario` does the same in one go.
 * `approved`: the languages a reviewer has approved. That is not part of the scenario itself.
 */
export function* checkInSteps(content: Content, approved: readonly string[] = []): Generator<number, CheckResult> {
  const lost = findLost(content);
  const suspects = findSuspects(content);
  const moves = movesOf(content, hiddenFacts(content));
  const kept = keepForChecks(content, moves, suspects);
  const found = seenAtOnce(content, approved);
  let size = 0;

  if (lost.length > 0) {
    // It cannot be walked, so only what can be seen without walking is found.
    found.push(...findLeaks(suspects, undefined));
  } else {
    found.push(...findRepeats(content));
    const map = content.stages.length > 0 ? yield* walkAll(content, kept, moves, suspects) : undefined;
    size = map?.size ?? 0;
    if (map?.tooMany) {
      found.push(finding('TOO_COMPLEX', 'rules'), ...findLeaks(suspects, undefined));
    } else {
      found.push(...findLeaks(suspects, map), ...(map ? findOnMap(content, map) : findWithoutStart(content)));
    }
  }
  const order = Object.keys(CHECKS);
  const findings = found.toSorted((a, b) => order.indexOf(a.code) - order.indexOf(b.code));
  return {
    ok: findings.every((one) => one.level !== 'error'),
    findings,
    size,
    ignored: [
      ...idsOf(content.vars).filter((id) => !kept.numbers.has(id)),
      ...hiddenFacts(content).filter((id) => !kept.facts.has(id)),
    ],
    engine: ENGINE_VERSION,
  };
}

/** What can be seen without playing anything. */
const seenAtOnce = (content: Content, approved: readonly string[]): Finding[] => [
  ...findLost(content),
  ...findWithoutWalking(content, approved),
];

/**
 * A part of what the whole check finds, and in no time: whatever can be seen without walking. Finding nothing here says
 * nothing about the scenario, so nobody may call it checked. For wording, that is only what is shown from the start.
 */
export function quickFindings(content: Content, approved: readonly string[] = []): Finding[] {
  return [...seenAtOnce(content, approved), ...findLeaks(findSuspects(content), undefined)];
}

export function checkScenario(content: Content, approved?: readonly string[]): CheckResult {
  return finish(checkInSteps(content, approved));
}

/** What counts, and trust too if a poor event could raise it (CHK-14), even if no rule ever looks at trust. */
function keepForChecks(content: Content, moves: readonly Move[], suspects: readonly Suspect[]): Kept {
  const kept = keepWhatCounts(content, moves);
  const mayRaise = content.rules.some(
    ({ on, do: effects }) =>
      groupOf(content, on) === 'poor' &&
      effects.some((one) => ('add' in one && one.add === TRUST && one.by > 0) || ('set' in one && one.set === TRUST)),
  );
  const numbers = mayRaise ? new Set([...kept.numbers, TRUST]) : kept.numbers;
  // How naming feels may give a fact away (CHK-11). Then it counts whether a fact can still be named at that moment.
  if (!suspects.some(({ shown }) => shown.when === 'event' && shown.id === NAMING)) return { ...kept, numbers };
  const named = moves.flatMap((move) => move.fact ?? []);
  return { ...kept, numbers, facts: new Set([...kept.facts, ...named]), allNaming: true };
}

function* walkAll(
  content: Content,
  kept: Kept,
  moves: readonly Move[],
  suspects: readonly Suspect[],
): Generator<number, Situations> {
  const packed = pack(content, kept, moves);
  return yield* walk(packed, {
    most: MOST_SITUATIONS,
    watch: packed.numbers.get(TRUST),
    marks: marksFor(content, suspects),
  });
}

/** Where in the scenario the thing would be that a rule names. */
const PART_OF: { readonly [problem in BrokenRule['problem']]: string } = {
  no_such_stage: 'stages',
  no_such_number: 'vars',
  no_such_fact: 'facts',
  no_such_hidden_fact: 'facts',
  no_such_ending: 'endings',
  same_id: 'rules',
};

/** CHK-20: "A rule or a written answer that names something that is not there, or two things with the same ID". */
function findLost(content: Content): Finding[] {
  const places = brokenRules(content).map(({ rule, problem, name }) =>
    problem === 'same_id' ? `rules.${rule}` : `rules.${rule}, ${PART_OF[problem]}.${name}`,
  );
  const { stages, endings, facts, vars, events, characters, hints, answers = [] } = content;
  for (const [part, list] of Object.entries({ stages, endings, facts, vars, events, characters, hints, answers })) {
    const ids = list.map((one) => one.id);
    places.push(...ids.filter((id, i) => ids.indexOf(id) < i).map((id) => `${part}.${id}`));
  }
  for (const { id, answeredBy } of content.rules)
    if (answeredBy !== undefined && !characters.some((one) => one.id === answeredBy))
      places.push(`rules.${id}, characters.${answeredBy}`);
  for (const { id, stages: at = [], to = [], not = [], needs, lacks, ending } of answers) {
    const named = [
      ...at.filter((one) => !idsOf(stages).includes(one)).map((one) => `stages.${one}`),
      ...[...to, ...not].filter((one) => !idsOf(events).includes(one)).map((one) => `events.${one}`),
      ...[needs, lacks].flatMap((one) => (one === undefined || idsOf(facts).includes(one) ? [] : [`facts.${one}`])),
      ...(ending === undefined || idsOf(endings).includes(ending) ? [] : [`endings.${ending}`]),
    ];
    places.push(...named.map((one) => `answers.${id}, ${one}`));
  }
  return [...new Set(places)].map((place) => finding('CHK-20', place));
}

/** What can be seen in the scenario itself, before anything is played. */
function findWithoutWalking(content: Content, approved: readonly string[]): Finding[] {
  const { criteria, rubric, events, facts, stages, endings, text } = content;
  const found: Finding[] = [];
  const canHappen = new Set(movesOf(content, hiddenFacts(content)).map((move) => move.event));

  for (const id of idsOf(criteria)) {
    const shown = rubric.some((row) => row.criterionId === id && row.shownBy.some((event) => canHappen.has(event)));
    if (!shown) found.push(finding('CHK-08', `criteria.${id}`));
  }

  // English is always there. Another language is switched on once it is approved.
  for (const language of new Set([ENGLISH, ...approved])) {
    const words = Object.hasOwn(text, language) ? text[language]?.stages : undefined;
    for (const id of idsOf(stages)) {
      const lines = words && Object.hasOwn(words, id) ? words[id]?.fallback : undefined;
      if (!lines?.length) found.push(finding('CHK-10', `text.${language}.stages.${id}.fallback`));
    }
    for (const id of hiddenFacts(content)) {
      const guards = ({ guardTerms }: (typeof facts)[number]) => {
        const terms = Object.hasOwn(guardTerms, language) ? guardTerms[language] : undefined;
        return terms?.some((term) => wordsOf(term).length > 0) ?? false; // A term of signs only is never found.
      };
      if (!facts.some((fact) => fact.id === id && guards(fact))) {
        found.push(finding('CHK-22', `facts.${id}.guardTerms.${language}`));
      }
    }
  }
  for (const language of Object.keys(text)) {
    if (!approved.includes(language)) found.push(finding('CHK-15', `text.${language}`));
  }

  if (events.some((event) => event.id === AUTO)) found.push(finding('CHK-12', `events.${AUTO}`));

  if (endings.filter((ending) => ending.main).length !== 1) found.push(finding('CHK-18', 'endings'));

  for (const { id, own } of events) {
    const group = groupOf(content, id);
    if ((group !== 'poor' && group !== 'unsafe') || (!own && libraryGroup(id))) continue;
    const isThere = (better: string) => better !== id && (canHappen.has(better) || libraryGroup(better) !== undefined);
    if (!betterEvents(content, id).some(isThere)) found.push(finding('CHK-19', `events.${id}`));
  }

  // The path not taken would advise it, and whoever goes back and does it is not heard. Silence can always happen.
  const hasPartial = endings.some((ending) => ending.kind === 'partial');
  for (const id of canHappen) {
    const better = [...betterIfItEnds(content, id), ...(hasPartial ? betterIfItEnds(content, id, 'partial') : [])];
    if (better.some((one) => !canHappen.has(one))) found.push(finding('CHK-23', `events.${id}`));
  }
  found.push(...strangersIn(content).map((id) => finding('CHK-24', `text.${ENGLISH}.answers.${id}.meaning`)));
  return found;
}

/**
 * CHK-24: "A written answer with a name that stands nowhere else in the scenario", such as that of a wife who has
 * another name in a copy. A name is a word with a capital letter inside a sentence, so only English can show it.
 */
function strangersIn({ text }: Content): string[] {
  const { answers, ...others } = text[ENGLISH] ?? {};
  const known = new Set(wordsOf(JSON.stringify(others)));
  const isStranger = (word: string) =>
    /^\p{Lu}/u.test(word) && !/^I(?!\p{L})/u.test(word) && !wordsOf(word).every((one) => known.has(one));
  return Object.entries(answers ?? {}).flatMap(([id, { meaning = [] }]) => {
    const inside = meaning.flatMap((line) =>
      line.split(/[.!?…:“”"]+/u).flatMap((one) =>
        one
          .trim()
          .split(/[\s,–—-]+/u)
          .slice(1),
      ),
    );
    return inside.some(isStranger) ? [id] : [];
  });
}

/**
 * CHK-17: "Repeating one event reaches a `good` ending, or raises trust to 8 or more". One event that wins the first
 * time it happens is not repeated: that is CHK-16. Full trust after a single time is reported here, because no other
 * check would.
 */
function findRepeats(content: Content): Finding[] {
  if (content.stages.length === 0) return [];
  // With every number, because trust counts here even if no rule looks at it.
  const packed = pack(content, keepAll(content), movesOf(content, hiddenFacts(content)));
  const player = createPlayer(packed);
  const trust = packed.numbers.get(TRUST);
  const levelOf = () => (trust ? readField(player.now, 0, trust) : 0);
  const found = new Map<string, Finding>();
  // What "auto" rules do at the start is not the work of the first event.
  player.now.set(packed.start);
  if (!player.settle()) player.now.set(packed.start);
  const atStart = levelOf();

  packed.moves.forEach((move, i) => {
    player.now.set(packed.start);
    for (let times = 1; times <= MOST_TURNS; times++) {
      const before = times === 1 ? atStart : levelOf();
      if (!isPossible(packed, i, player.now) || !player.play(i)) return;
      const ending = content.endings.find(
        (one) => one.id === packed.endings[readField(player.now, 0, packed.ending) - 1],
      );
      const wins = ending?.kind === 'good' && times > 1;
      const isTrusted = levelOf() >= FULL_TRUST && levelOf() > before;
      if ((wins || isTrusted) && !found.has(move.event)) {
        const path = Array.from({ length: times }, () => move);
        found.set(move.event, finding('CHK-17', `events.${move.event}`, path));
      }
      if (ending || wins || isTrusted) return;
    }
  });
  return [...found.values()];
}

/** Without a stage a visit cannot begin, so nothing in it can happen. */
function findWithoutStart(content: Content): Finding[] {
  return [
    ...hiddenFacts(content).map((id) => finding('CHK-03', `facts.${id}`)),
    finding('CHK-06', 'endings'),
    ...content.rules.map((rule) => finding('CHK-12', `rules.${rule.id}`)),
    ...content.endings.map((ending) => finding('CHK-21', `endings.${ending.id}`)),
    ...(content.meta.safetyCritical ? [finding('CHK-09', `events.${HELP}`)] : []),
  ];
}

/** What only the map of all situations shows. */
function findOnMap(content: Content, map: Situations): Finding[] {
  const { packed, size, all, next } = map;
  const { rules } = content;
  const many = packed.moves.length;
  const found: Finding[] = [];
  const add = (code: FindingCode, place: string, path?: readonly Move[]) => found.push(finding(code, place, path));

  const stageAt = (situation: number) => readField(all, situation * packed.words, packed.stage);
  /** Counted from 1. 0 while the visit goes on. */
  const endingAt = (situation: number) => readField(all, situation * packed.words, packed.ending);
  const unsafe = packed.flags.get('criticalUnsafe');
  const kinds = packed.endings.map((id) => content.endings.find((one) => one.id === id)?.kind);
  const isGood = (ending: number) => kinds[ending] === 'good';
  const placeOf = (indexes: readonly number[]) => [...new Set(indexes)].map((i) => `rules.${rules[i]?.id}`).join(', ');

  const seenStages = new Set<number>();
  const seenEndings = new Set<number>();
  const unsafeEndings = new Set<number>();
  // In the order in which they were reached, so the first one of each kind has the shortest way.
  for (let situation = 0; situation < size; situation++) {
    const stage = stageAt(situation);
    const ending = endingAt(situation);
    seenStages.add(stage);
    seenEndings.add(ending);
    if (isGood(ending - 1) && unsafe && readField(all, situation * packed.words, unsafe) === 1) {
      if (!unsafeEndings.has(ending)) add('CHK-07', `endings.${packed.endings[ending - 1]}`, wayTo(map, situation));
      unsafeEndings.add(ending);
    }
  }
  packed.stages.forEach((id, i) => {
    if (!seenStages.has(i)) add('CHK-01', `stages.${id}`);
  });
  packed.endings.forEach((id, i) => {
    if (!seenEndings.has(i + 1)) add('CHK-21', `endings.${id}`);
  });
  for (const { stage, step } of deadEnds()) {
    add('CHK-02', `stages.${packed.stages[stage]}`, step === undefined ? [] : wayThrough(map, step));
  }

  for (const id of hiddenFacts(content)) {
    const opens = rules.some(
      (rule, i) => (map.ranAt[i] ?? -1) >= 0 && rule.do.some((one) => 'unlock' in one && one.unlock === id),
    );
    if (!opens) add('CHK-03', `facts.${id}`);
  }
  for (const clash of map.clashes) add('CHK-04', placeOf(clash.rules), wayThrough(map, clash.step));
  for (const fault of map.faults) add('CHK-05', placeOf(fault.rules), wayThrough(map, fault.step));
  rules.forEach((rule, i) => {
    if ((map.triedAt[i] ?? -1) < 0) add('CHK-12', `rules.${rule.id}`);
  });

  // Good and body events count alike, as in the prototype. Otherwise sitting down twice and one kind word would be
  // "fewer than 2 good events", and scenario 1 itself would fail.
  const counts = ({ event }: Move) => ['good', 'body'].includes(groupOf(content, event) ?? '');
  const goodWays = waysToEndings(map, (move) => (counts(move) ? 0 : undefined));
  if (![...goodWays.keys()].some(isGood)) add('CHK-06', 'endings');
  for (const [ending, way] of goodWays) {
    if (way.length > FAR_AWAY) add('CHK-13', `endings.${packed.endings[ending]}`, way);
  }
  // Any other event is free, so waiting in silence three times and one kind word is still one good event.
  for (const [ending, way] of waysToEndings(map, (move) => (counts(move) ? 1 : 0), TOO_EASY - 1)) {
    if (isGood(ending)) add('CHK-16', `endings.${packed.endings[ending]}`, way);
  }

  packed.moves.forEach(({ event }, i) => {
    const step = map.raisedAt[i] ?? -1;
    if (step >= 0 && groupOf(content, event) === 'poor') add('CHK-14', `events.${event}`, wayThrough(map, step));
  });

  if (content.meta.safetyCritical && !helpLeadsSomewhere()) add('CHK-09', `events.${HELP}`);
  return found;

  /**
   * CHK-02. Only where the way out is lost, and not every situation after that: for each stage, the first step that
   * leads into it from a situation that could still end. No step if there is no way out even at the start.
   */
  function deadEnds(): { stage: number; step?: number }[] {
    const canEnd = canStillEnd(map);
    if (canEnd[0] === 0) return [{ stage: stageAt(0) }];
    const first = new Map<number, number>();
    if (!canEnd.includes(0)) return [];
    for (let step = 0; step < size * many; step++) {
      const to = next[step] ?? -1;
      if (to < 0 || canEnd[to] === 1 || canEnd[Math.floor(step / many)] === 0) continue;
      if (!first.has(stageAt(to))) first.set(stageAt(to), step);
    }
    return [...first].map(([stage, step]) => ({ stage, step }));
  }

  /**
   * Calling for help leads somewhere if it can change the stage or end the visit, or if some ending cannot be reached
   * without it. A little more trust is not a way out of danger.
   */
  function helpLeadsSomewhere(): boolean {
    const help = packed.moves.findIndex((move) => move.event === HELP);
    if (help === -1) return false;
    // At the start, "auto" rules may change the stage whatever happens first. That is not the work of the call.
    const player = createPlayer(packed);
    player.now.set(packed.start);
    if (!player.settle()) player.now.set(packed.start);
    const first = [packed.stage, packed.ending].map((field) => readField(player.now, 0, field));
    for (let situation = 0; situation < size; situation++) {
      const to = next[situation * many + help] ?? -1;
      const [stage, ending] = situation === 0 ? first : [stageAt(situation), endingAt(situation)];
      if (to >= 0 && (stageAt(to) !== stage || endingAt(to) !== ending)) return true;
    }
    const withHelp = waysToEndings(map, () => 0);
    const without = waysToEndings(map, (move) => (move.event === HELP ? undefined : 0));
    return without.size < withHelp.size;
  }
}
