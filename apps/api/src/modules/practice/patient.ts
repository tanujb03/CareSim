import type { Speaking } from '@caresim/ai';
import type { ScenarioContent } from '@caresim/contracts';
import type { State } from '@caresim/engine';
import type { Language } from '@caresim/lang';
import { moodOf } from './view.ts';

// The one place where a person in a scene is told anything (INV-01). It takes from a scenario only what stands here by
// name, so whatever is added to the format later stays out until somebody writes it down in this file.

/** Trust as a word, one for each step of the mood (SDD 10.1, 12.1). */
const TRUST = [
  'You do not trust the carer at all, and want them to go.',
  'You do not trust the carer. You are on your guard.',
  'You are not sure about the carer yet.',
  'You begin to trust the carer.',
  'You trust the carer.',
] as const;
/**
 * Our own code raised these. That a guess was right would give the secret away. And "quiet" is no silence: it stands for
 * words in which nothing was heard, such as small talk.
 */
export const UNSAID = ['named_hidden_fact', 'quiet'];

/** By the figure, as the page does it (web, `whoOf`). In Hindi and Marathi a verb about oneself shows it. */
const FIGURES: Readonly<Record<string, Speaking['self']>> = {
  joshi: 'man',
  ...{ meera: 'woman', mother: 'woman', fernandes: 'woman' },
};

const NAME_OF: Readonly<Record<Language, string>> = { en: 'English', hi: 'Hindi', 'hi-Latn': 'Hindi', mr: 'Marathi' };
/**
 * A persona may have sentences that begin with "In Hindi" or "In Marathi": how this person speaks in that language.
 * Those for another language than the visit's stay out, or their words turn up in the reply.
 */
const inThisLanguage = (persona: string, language: Language): string =>
  persona
    .replace(
      /(?<=^|[.!?]\s+|\n)In ((?:English|Hindi|Marathi)(?:(?:,| and|, and) (?:English|Hindi|Marathi))*)\b[^.!?\n]*[.!?]?[ \t]*/g,
      (sentence, names: string) => (names.includes(NAME_OF[language]) ? sentence : ''),
    )
    .trim();

export type Line = Speaking['lines'][number];
type Moment = {
  readonly language: Language;
  /** Who speaks, by the ID of the character. */
  readonly speaker: string;
  /** The events of this turn that counted. */
  readonly seen: readonly string[];
  /** The facts that were told before this turn began. */
  readonly toldBefore: readonly string[];
  readonly lines: readonly Line[];
  readonly closing: boolean;
};

/**
 * Who answers, when two people are in the room (SDD 6): whoever the first rule of this turn names that names
 * anybody, and otherwise the first person in the list. Rules run in the order of the trainee's words. The scenario
 * decides it, and never an AI.
 */
export function speakerOf({ characters, rules }: ScenarioContent, ran: readonly string[]): string {
  const named = ran.flatMap((id) => rules.find((one) => one.id === id)?.answeredBy ?? []);
  const speaker = named.find((id) => characters.some((one) => one.id === id)) ?? characters[0]?.id;
  if (speaker === undefined) throw new Error('A scenario without anybody in it cannot answer');
  return speaker;
}

/** The people of a scene are described to a model in English, whatever the language of the visit is. */
export function whatHeKnows(
  { characters, facts, text }: ScenarioContent,
  state: State,
  { language, speaker, seen, toldBefore, lines, closing }: Moment,
): Speaking {
  const words = text.en ?? {};
  const nameOf = (id: string) => words.characters?.[id]?.name ?? id;
  // Two people in a room have separate knowledge. What belongs to nobody, both know.
  const own = facts.filter(({ character }) => character === undefined || character === speaker);
  const isTold = ({ id, visibility }: (typeof facts)[number]) => visibility === 'known' || state.facts.includes(id);
  const isNew = ({ id }: (typeof facts)[number]) => state.facts.includes(id) && !toldBefore.includes(id);
  const worded = (which: (one: (typeof facts)[number]) => boolean) =>
    own.filter(which).flatMap(({ id }) => {
      const fact = words.facts?.[id]?.fact;
      return fact === undefined ? [] : [{ id, fact }];
    });
  const persona = inThisLanguage(words.characters?.[speaker]?.persona ?? '', language);
  const self = FIGURES[characters.find(({ id }) => id === speaker)?.figure ?? ''];
  return {
    ...{ language, lines, closing, name: nameOf(speaker), persona },
    ...(self ? { self } : {}),
    others: characters.flatMap(({ id }) => (id === speaker ? [] : [nameOf(id)])),
    knows: worded((one) => isTold(one) && !isNew(one)),
    tells: worded(isNew),
    shows: own.flatMap((one) => (isTold(one) ? [] : (words.facts?.[one.id]?.tell ?? []))),
    direction: words.stages?.[state.stage]?.direction ?? '',
    trust: TRUST[moodOf(state) - 1] ?? TRUST[0],
    seen: seen.flatMap((event) => (UNSAID.includes(event) ? [] : [event.replaceAll('_', ' ')])),
  };
}
