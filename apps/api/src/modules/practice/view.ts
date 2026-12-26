import type {
  AttemptElsewhere,
  AttemptStart,
  AttemptSummary,
  EndingKind,
  FullAttempt,
  LiveTurn,
  ScenarioContent,
} from '@caresim/contracts';
import type { State } from '@caresim/engine';
import type { z } from 'zod';
import type { AttemptDoc, TurnDoc } from '../../data/collections.ts';

/** A line in the language of the visit. In a draft it may still be missing there, and then the English one is shown. */
function inLanguage(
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
  return { cue, description: inLanguage(content, language, (words) => words.stages?.[id]?.cue), mood: moodOf(state) };
}

/** What his body does if nothing is said for a while. */
function nudgeOf(content: ScenarioContent, state: State, language: string) {
  const { id, nudge } = stageOf(content, state);
  if (!nudge) return {};
  return { nudge: { ...nudge, description: inLanguage(content, language, (words) => words.stages?.[id]?.nudge) } };
}

export const endedAs = ({ endings }: ScenarioContent, { ending }: State): z.infer<typeof EndingKind> | undefined =>
  endings.find(({ id }) => id === ending)?.kind;

/** The prepared lines of the moment he is in now. */
export const fallbackLines = ({ text }: ScenarioContent, { stage }: State, language: string): readonly string[] =>
  text[language]?.stages?.[stage]?.fallback ?? text.en?.stages?.[stage]?.fallback ?? [];

/** A saved turn, while the visit goes on: nothing about events, scores or reasons (API 6). */
export const turnView = (turn: TurnDoc, content: ScenarioContent, language: string): z.infer<typeof LiveTurn> => ({
  ...{ turnId: turn.turnId, n: turn.n, at: turn.at.toISOString(), cue: turn.cue },
  ...(turn.text === undefined ? {} : { text: turn.text }),
  ...(turn.body === undefined ? {} : { body: turn.body }),
  ...(turn.reply ? { reply: { text: turn.reply.text, language: turn.reply.language } } : {}),
  ...nudgeOf(content, turn.state, language),
});

/** What anyone may see of an attempt that is still open, on a device that is not the active one (INV-07). */
export const elsewhere = (doc: AttemptDoc): z.infer<typeof AttemptElsewhere> => ({
  ...{ id: doc._id, title: titleIn(doc.title, doc.language) },
  startedAt: doc.startedAt.toISOString(),
  elsewhere: true,
});

/** The attempt as its own trainee sees it. Who else sees what is S3-02.5. */
export function fullView(
  doc: AttemptDoc,
  content: ScenarioContent,
  turns: readonly TurnDoc[],
): z.infer<typeof FullAttempt> {
  const { state, language } = doc;
  const ended = endedAs(content, state);
  return {
    ...{ id: doc._id, kind: doc.kind, mode: doc.mode, status: doc.status, language, n: doc.n },
    ...{ mood: moodOf(state), cue: stageOf(content, state).cue, spokenTurns: doc.spokenTurns },
    ...nudgeOf(content, state, language),
    turns: turns.map((turn) => turnView(turn, content, language)),
    ...(ended ? { endedAs: ended } : {}),
  };
}

/** What the page needs to open the door: the room, who is in it, and his first line. */
export function startView(doc: AttemptDoc, content: ScenarioContent, deviceKey: string): AttemptStart {
  const { language } = doc;
  const view = fullView(doc, content, []); // The key is given only before the first turn.
  const [first] = content.stages;
  return {
    ...view,
    ...{ deviceKey, deviceNo: doc.device.no },
    briefing: inLanguage(content, language, (words) => words.briefing),
    opening: {
      text: inLanguage(content, language, (words) => first && words.stages?.[first.id]?.fallback?.[0]),
      cue: view.cue,
    },
    scene: { room: content.meta.setting ?? '', figures: content.characters.flatMap(({ figure }) => figure ?? []) },
  };
}

export const summaryOf = (doc: AttemptDoc): AttemptSummary => ({
  ...{ id: doc._id, kind: doc.kind, title: titleIn(doc.title, doc.language), status: doc.status },
  started: doc.startedAt.toISOString(),
  // Not during a visit: it would give hints (SDD 12.7).
  garland: doc.status === 'active' || doc.status === 'paused' ? [] : doc.garland,
  ...{ reviewed: doc.status === 'reviewed', shared: doc.shared },
});
