import type {
  AttemptElsewhere,
  AttemptStart,
  AttemptSummary,
  EndingKind,
  FullAttempt,
  LiveTurn,
  ScenarioContent,
  TurnView,
} from '@caresim/contracts';
import { type State, startState } from '@caresim/engine';
import type { z } from 'zod';
import type { AttemptDoc, TurnDoc } from '../../data/collections.ts';
import { ApiError } from '../../http/errors.ts';
import { EMERGENCY } from './stop.ts';
import { isTellingEvent } from './untold.ts';
import { maySee, maySeeLockedFacts, mustScoreFirst, type Viewer } from './who-sees.ts';

/** A line in the language of the visit. In a draft it may still be missing there, and then the English one is shown. */
export function lineIn(
  { text }: ScenarioContent,
  language: string,
  find: (words: ScenarioContent['text'][string]) => string | undefined,
): string {
  for (const words of [text[language], text.en]) {
    const line = words && find(words);
    if (line !== undefined) return line;
  }
  return '';
}

export const titleIn = (title: AttemptDoc['title'], language: string): string => title[language] ?? title.en ?? '';

export const titlesOf = ({ text }: ScenarioContent): AttemptDoc['title'] =>
  Object.fromEntries(Object.entries(text).flatMap(([language, { title }]) => (title ? [[language, title]] : [])));

/** Trust from 0 to 10 in five broad steps, so that nobody can read the exact number (SDD 12.1). */
export const moodOf = ({ vars }: State): number => Math.min(5, Math.floor((vars.trust ?? 0) / 2) + 1);

function stageOf({ stages }: ScenarioContent, { stage }: State) {
  const found = stages.find(({ id }) => id === stage);
  if (!found?.cue) throw new Error(`The stage "${stage}" is not there, or his body does nothing in it`);
  return { ...found, cue: found.cue };
}

/** What his body does after a turn, also in words, and the mood of the room (API 5.1). */
export function cueOf(content: ScenarioContent, state: State, language: string) {
  const { id, cue } = stageOf(content, state);
  return { cue, description: lineIn(content, language, (words) => words.stages?.[id]?.cue), mood: moodOf(state) };
}

/** What his body does if nothing is said for a while. */
function nudgeOf(content: ScenarioContent, state: State, language: string) {
  const { id, nudge } = stageOf(content, state);
  if (!nudge) return {};
  return { nudge: { ...nudge, description: lineIn(content, language, (words) => words.stages?.[id]?.nudge) } };
}

export const endedAs = ({ endings }: ScenarioContent, { ending }: State): z.infer<typeof EndingKind> | undefined =>
  endings.find(({ id }) => id === ending)?.kind;

/** The prepared lines of the moment he is in now. */
const fallbackLines = ({ text }: ScenarioContent, { stage }: State, language: string): readonly string[] =>
  text[language]?.stages?.[stage]?.fallback ?? text.en?.stages?.[stage]?.fallback ?? [];

/**
 * What is said when no reply of an AI can be used. If something comes out on this turn, it has to be told: the visit
 * counts it as told from now on. Whoever it belongs to says it. These lines are otherwise those of the first person.
 */
export function preparedLine(
  content: ScenarioContent,
  before: State,
  state: State,
  { language, n }: { readonly language: string; readonly n: number },
): { readonly text: string; readonly by: string | undefined } {
  const first = content.characters[0]?.id;
  const comesOut = state.facts.filter((id) => !before.facts.includes(id));
  const ready = comesOut.flatMap((id) => {
    const said = content.text[language]?.facts?.[id]?.said ?? content.text.en?.facts?.[id]?.said;
    return said === undefined ? [] : [{ id, said }];
  });
  const [one] = ready;
  if (one) {
    const owner = content.facts.find(({ id }) => id === one.id)?.character;
    return { text: ready.map(({ said }) => said).join(' '), by: owner ?? first };
  }
  const lines = fallbackLines(content, state, language);
  return { text: lines[n % lines.length] ?? '', by: first };
}

/** Without what is only for us: that a line was a prepared one. */
const replyOf = ({ text, language, by }: NonNullable<TurnDoc['reply']>) => ({ text, language, ...(by ? { by } : {}) });

/**
 * A saved turn for one viewer (API 6). During a visit that is nothing about events, scores or reasons. `before`: the
 * state the turn began with. `unlocked`: the facts he has told by the end of the visit. `isWithheld`: what an AI heard
 * in it waits until the trainer has scored.
 */
export function turnFor(
  viewer: Viewer,
  turn: TurnDoc,
  content: ScenarioContent,
  language: string,
  { before, unlocked, isWithheld = false }: { before: State; unlocked: readonly string[]; isWithheld?: boolean },
): TurnView {
  if (!maySee(viewer, 'words')) throw new ApiError('FORBIDDEN');
  const { events, ran } = turn;
  // That a guess was right gives away the fact he never told (API 6, "Hidden facts never unlocked"). So does the
  // sentence of every rule that ran for it. Those rules carry only the event, so all of them go if one guess has to.
  // An author's own event can do the same by its name, such as "said_that_he_fell".
  const isTelling = (event: (typeof events)[number]) =>
    !maySeeLockedFacts(viewer) &&
    ((event.from === 'system' && event.fact !== undefined && !unlocked.includes(event.fact)) ||
      isTellingEvent(content, unlocked, event.event));
  // Why a visit stopped at an emergency is the trainee's own affair, perhaps about their health (SDD 18). Everybody else
  // sees only that it stopped, also if a rule of the scenario ran for it.
  const isOwn = viewer === 'traineeDuring' || viewer === 'traineeAfter';
  const isHidden = (event: (typeof events)[number]) => isTelling(event) || (!isOwn && event.event === EMERGENCY);
  const hidden = new Set(events.filter(isHidden).map(({ event }) => event));
  const shown = events.filter((event) => !isHidden(event));
  const because = [...new Set(ran.flatMap(({ rule, event }) => (hidden.has(event) ? [] : [rule])))]
    .map((rule) => lineIn(content, language, (words) => words.because?.[rule]))
    .filter((line) => line !== '');
  return {
    ...{ turnId: turn.turnId, n: turn.n, at: turn.at.toISOString(), cue: turn.cue },
    ...(turn.text === undefined ? {} : { text: turn.text }),
    ...(turn.stop === 'emergency' && isOwn ? { wordsNotKept: true as const } : {}),
    ...(turn.body === undefined ? {} : { body: turn.body }),
    ...(turn.reply ? { reply: replyOf(turn.reply) } : {}),
    ...nudgeOf(content, turn.state, language),
    ...(maySee(viewer, 'events') && !isWithheld
      ? {
          events: shown.map((event) => ({
            event: event.event,
            ...(event.from === 'words' ? { quote: event.quote } : {}),
            certainty: event.from === 'words' ? event.certainty : ('clear' as const),
          })),
          moodChange: moodOf(turn.state) - moodOf(before),
          because,
        }
      : {}),
  };
}

/** A turn for whoever is in the visit now, also just after its last one. */
export const liveTurn = (turn: TurnDoc, content: ScenarioContent, language: string): z.infer<typeof LiveTurn> =>
  turnFor('traineeDuring', turn, content, language, { before: turn.state, unlocked: [] });

const isTheirOwn = (viewer: Viewer): boolean => viewer === 'traineeDuring' || viewer === 'traineeAfter';

/**
 * The turn with which a visit stopped is the trainee's own affair (SDD 18). Others see the visit without it, whatever the
 * reason was, so that none of it can be told from what is there or missing.
 */
const seenBy = (viewer: Viewer, turns: readonly TurnDoc[]): readonly TurnDoc[] =>
  isTheirOwn(viewer) ? turns : turns.filter(({ stop }) => stop === undefined);

/** How the visit was when it was over, or for others just before it stopped. Nothing in it may tell why it did. */
export function stateSeenBy(
  viewer: Viewer,
  { state, status }: Pick<AttemptDoc, 'state' | 'status'>,
  content: ScenarioContent,
  turns: readonly TurnDoc[],
): State {
  if (isTheirOwn(viewer) || status !== 'stopped') return state;
  return (
    seenBy(viewer, turns)
      .toSorted((a, b) => a.n - b.n)
      .at(-1)?.state ?? startState(content)
  );
}

/** All turns of a visit, in their order, for one viewer. */
export function turnsFor(
  viewer: Viewer,
  attempt: Pick<AttemptDoc, 'state' | 'language' | 'status' | 'scoresFirst' | 'spokenTurns'>,
  content: ScenarioContent,
  turns: readonly TurnDoc[],
): TurnView[] {
  const { language } = attempt;
  const state = stateSeenBy(viewer, attempt, content, turns);
  const isWithheld = mustScoreFirst(viewer, attempt);
  const inOrder = seenBy(viewer, turns).toSorted((a, b) => a.n - b.n);
  return inOrder.map((turn, i) =>
    turnFor(viewer, turn, content, language, {
      before: inOrder[i - 1]?.state ?? startState(content),
      unlocked: state.facts,
      isWithheld,
    }),
  );
}

/** What anyone may see of an attempt that is still open, on a device that is not the active one (INV-07). */
export const elsewhere = (doc: AttemptDoc, sameBrowser: boolean): z.infer<typeof AttemptElsewhere> => ({
  ...{ id: doc._id, title: titleIn(doc.title, doc.language) },
  startedAt: doc.startedAt.toISOString(),
  elsewhere: true,
  ...(sameBrowser ? { sameBrowser } : {}),
});

/** His first line, with which the door opens. It is said, though no turn holds it. */
export const openingOf = (content: ScenarioContent, language: string): string =>
  lineIn(content, language, ({ stages }) => stages?.[content.stages[0]?.id ?? '']?.fallback?.[0]);

/** What the page needs to open the door, also after a refresh: the room, who is in it, and his first line. */
function doorOf(content: ScenarioContent, language: string) {
  const { cue } = cueOf(content, startState(content), language);
  return {
    briefing: lineIn(content, language, (words) => words.briefing),
    opening: { text: openingOf(content, language), cue },
    scene: {
      room: content.meta.setting ?? '',
      figures: content.characters.flatMap(({ figure }) => figure ?? []),
      people: content.characters.map(({ id }) => ({
        id,
        name: lineIn(content, language, (words) => words.characters?.[id]?.name),
      })),
    },
  };
}

/** What only the trainee is told: a hint while the visit goes on, and who can read it. */
export type ForTrainee = { readonly hint?: string | undefined; readonly trainers?: readonly string[] | undefined };

/** The one function that prepares an attempt for a viewer (API 6). */
export function attemptFor(
  viewer: Viewer,
  doc: AttemptDoc,
  content: ScenarioContent,
  turns: readonly TurnDoc[],
  { hint, trainers }: ForTrainee = {},
): z.infer<typeof FullAttempt> {
  if (!maySee(viewer, 'words') || !maySee(viewer, 'mood')) throw new ApiError('FORBIDDEN');
  const { language } = doc;
  const isOwn = isTheirOwn(viewer);
  // Of a visit that stopped, others see how it was before that, and no ending: it would tell why it stopped.
  const isStopped = !isOwn && doc.status === 'stopped';
  const seen = seenBy(viewer, turns);
  const state = stateSeenBy(viewer, doc, content, turns);
  const [n, spokenTurns] = isStopped
    ? [seen.length, seen.filter(({ text }) => text !== undefined).length]
    : [doc.n, doc.spokenTurns];
  const ended = isStopped ? undefined : endedAs(content, state);
  const ending =
    viewer === 'traineeDuring' || isStopped
      ? ''
      : lineIn(content, language, (w) => w.endings?.[state.ending ?? '']?.line);
  return {
    ...{ id: doc._id, kind: doc.kind, mode: doc.mode, status: doc.status, language, n },
    ...cueOf(content, state, language),
    ...nudgeOf(content, state, language),
    ...(hint !== undefined && viewer === 'traineeDuring' ? { hint } : {}),
    ...{ spokenTurns, ...doorOf(content, language) },
    turns: turnsFor(viewer, doc, content, turns),
    ...(ended ? { endedAs: ended } : {}),
    ...(ending === '' ? {} : { ending }),
    // Of any visit that stopped, others get none: the last flower, or its absence, would hint at the reason.
    ...(isOpen(doc) || isStopped || !maySee(viewer, 'events') ? {} : { garland: doc.garland }),
    ...(trainers && isOwn ? { trainers: [...trainers] } : {}),
  };
}

/** The visit, and the key with which this device may act in it. */
export const startView = (
  doc: AttemptDoc,
  content: ScenarioContent,
  deviceKey: string,
  turns: readonly TurnDoc[],
  more: ForTrainee,
): AttemptStart => ({
  ...attemptFor('traineeDuring', doc, content, turns, more),
  ...{ deviceKey, deviceNo: doc.device.no },
});

const isOpen = ({ status }: Pick<AttemptDoc, 'status'>): boolean => status === 'active' || status === 'paused';

export const summaryOf = (doc: AttemptDoc): AttemptSummary => ({
  ...{ id: doc._id, kind: doc.kind, title: titleIn(doc.title, doc.language), status: doc.status },
  started: doc.startedAt.toISOString(),
  // Not during a visit: it would give hints (SDD 12.7).
  garland: isOpen(doc) ? [] : doc.garland,
  ...{ reviewed: doc.status === 'reviewed', shared: doc.shared },
});
