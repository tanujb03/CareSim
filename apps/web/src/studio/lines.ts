import type { ScenarioContent } from '@caresim/contracts';
import { type Path, pick } from './merge.ts';

/** The words of a scenario by what they are for, so that a page shows a few of them and not two hundred. */
export const GROUPS = ['prepared', 'about', 'moments', 'endings', 'reasons'] as const;
export type Group = (typeof GROUPS)[number];
/** What a line says about itself: a sentence of the pack, and what it is about. */
type Says =
  | { readonly is: 'title' | 'briefing' | 'contentNote' }
  | {
      readonly is: 'person' | 'preparedOne' | 'stageName' | 'cue' | 'nudge' | 'endingName' | 'endingLine' | 'byItself';
      readonly name: string;
    }
  /** "n": the second, third and so on about the same event. */
  | { readonly is: 'because' | 'feels' | 'event'; readonly event: string; readonly n?: number }
  | { readonly is: 'hint'; readonly n: number };
export type Line = {
  /** Inside the words of one language. */
  readonly path: Path;
  readonly says: Says;
  /** Several of them, said by turns. */
  readonly isMany?: true;
  /** A visit cannot do without it. Any other line is needed only where English has it. */
  readonly isNeeded?: true;
};

const plain = (id: string) => id.replaceAll('_', ' ');

/**
 * Every line that has to be there in each language. Left out is what only a model or the author reads, because it is
 * written in English alone: what somebody is like, facts, what happens in a moment, what an event means and the rubric.
 */
export function linesOf(content: ScenarioContent, group: Group): Line[] {
  const { characters, stages, endings, rules, events, perception, hints, text } = content;
  const { en } = text;
  const stage = (id: string) => en?.stages?.[id]?.name ?? plain(id);
  const ending = (id: string) => en?.endings?.[id]?.name ?? plain(id);
  const isNeeded = true;
  switch (group) {
    case 'prepared':
      return stages.map(({ id }) => ({
        ...{ path: ['stages', id, 'fallback'], isMany: true, isNeeded },
        says: { is: 'preparedOne', name: stage(id) },
      }));
    case 'about':
      return [
        { path: ['title'], says: { is: 'title' }, isNeeded },
        { path: ['briefing'], says: { is: 'briefing' }, isNeeded },
        { path: ['contentNote'], says: { is: 'contentNote' } },
        ...characters.map(
          ({ id }): Line => ({
            ...{ path: ['characters', id, 'name'], isNeeded },
            says: { is: 'person', name: en?.characters?.[id]?.name ?? plain(id) },
          }),
        ),
      ];
    case 'moments':
      return stages.flatMap(({ id, nudge }): Line[] => [
        { path: ['stages', id, 'name'], says: { is: 'stageName', name: stage(id) }, isNeeded },
        { path: ['stages', id, 'cue'], says: { is: 'cue', name: stage(id) }, isNeeded },
        ...(nudge ? [{ path: ['stages', id, 'nudge'], says: { is: 'nudge', name: stage(id) } } as const] : []),
      ]);
    case 'endings':
      return endings.flatMap(({ id }): Line[] => [
        { path: ['endings', id, 'name'], says: { is: 'endingName', name: ending(id) }, isNeeded },
        { path: ['endings', id, 'line'], says: { is: 'endingLine', name: ending(id) }, isNeeded },
      ]);
    case 'reasons':
      return [
        ...rules.flatMap(({ id, on }, at): Line[] => {
          const path = ['because', id];
          // What happens without the trainee is explained only where somebody wrote it.
          if (on === 'auto') return en?.because?.[id] ? [{ path, says: { is: 'byItself', name: plain(id) } }] : [];
          const n = rules.slice(0, at + 1).filter((one) => one.on === on).length;
          return [{ path, says: { is: 'because', event: on, ...(n > 1 ? { n } : {}) } }];
        }),
        // By the event or by the name of the feeling: the contract allows both, and one feeling may stand for several.
        ...perception
          .map(({ event, feels }) => ({ event, id: en?.perception?.[event] === undefined ? feels : event }))
          .filter(({ id }, at, all) => all.findIndex((one) => one.id === id) === at)
          .map(({ event, id }): Line => ({ path: ['perception', id], says: { is: 'feels', event } })),
        ...events
          .filter(({ own }) => own)
          .map(({ id }): Line => ({ path: ['events', id, 'name'], says: { is: 'event', event: id }, isNeeded })),
        ...hints.map(({ id }, at): Line => ({ path: ['hints', id], says: { is: 'hint', n: at + 1 } })),
      ];
  }
}

/** What stands there in one language. Several prepared lines are one text, each on a line of its own. */
export function wordsAt({ text }: ScenarioContent, language: string, { path }: Line): string {
  const found = pick(text, [language, ...path]);
  return Array.isArray(found) ? found.join('\n') : typeof found === 'string' ? found : '';
}
export const isMissing = (content: ScenarioContent, language: string, line: Line): boolean =>
  wordsAt(content, language, line) === '' && (line.isNeeded === true || wordsAt(content, 'en', line) !== '');

/** Every language in which this scenario is written, or in which somebody in it speaks. */
export const languagesOf = ({ text, characters }: ScenarioContent): string[] => [
  ...new Set(['en', ...Object.keys(text), ...characters.flatMap(({ languages }) => languages)]),
];
