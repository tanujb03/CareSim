import type { AttemptElsewhere, AttemptStart, AttemptSummary, FullAttempt, ScenarioContent } from '@caresim/contracts';
import type { State } from '@caresim/engine';
import type { z } from 'zod';
import type { AttemptDoc } from '../../data/collections.ts';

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

/** What anyone may see of an attempt that is still open, on a device that is not the active one (INV-07). */
export const elsewhere = (doc: AttemptDoc): z.infer<typeof AttemptElsewhere> => ({
  ...{ id: doc._id, title: titleIn(doc.title, doc.language) },
  startedAt: doc.startedAt.toISOString(),
  elsewhere: true,
});

/** The attempt as its own trainee sees it. Who else sees what is S3-02.5. */
export function fullView(doc: AttemptDoc, content: ScenarioContent): z.infer<typeof FullAttempt> {
  const { state, language } = doc;
  const { id, cue, nudge } = stageOf(content, state);
  const endedAs = content.endings.find((ending) => ending.id === state.ending)?.kind;
  return {
    ...{ id: doc._id, kind: doc.kind, mode: doc.mode, status: doc.status, language, n: doc.n },
    ...{ mood: moodOf(state), cue, spokenTurns: doc.spokenTurns },
    ...(nudge
      ? { nudge: { ...nudge, description: inLanguage(content, language, (words) => words.stages?.[id]?.nudge) } }
      : {}),
    turns: [], // No route saves a turn yet: S3-02.2.
    ...(endedAs ? { endedAs } : {}),
  };
}

/** What the page needs to open the door: the room, who is in it, and his first line. */
export function startView(doc: AttemptDoc, content: ScenarioContent, deviceKey: string): AttemptStart {
  const { language } = doc;
  const view = fullView(doc, content);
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
  garland: [], // One flower for each saved turn: S3-02.2.
  ...{ reviewed: doc.status === 'reviewed', shared: doc.shared },
});
