import { CompleteContent, type ScenarioContent } from '@caresim/contracts';
import { ApiError } from '../../http/errors.ts';
import type { RunCheck } from './checks.ts';

type Field = { readonly field: string; readonly problem: string };

/** What a scenario must have before anybody judges it: the lower limits of SDD 6, and what a visit needs to be shown. */
export function mustBeComplete(content: ScenarioContent): void {
  const { error } = CompleteContent.safeParse(content);
  const needed = (path: string, value: unknown): Field[] =>
    value === undefined ? [{ field: `content.${path}`, problem: 'needed' }] : [];
  const fields: Field[] = [
    ...(error?.issues ?? []).map(({ path, message }) => ({ field: ['content', ...path].join('.'), problem: message })),
    ...needed('meta.setting', content.meta.setting),
    ...content.characters.flatMap(({ figure }, i) => needed(`characters.${i}.figure`, figure)),
    ...content.stages.flatMap(({ cue }, i) => needed(`stages.${i}.cue`, cue)),
  ];
  if (fields.length > 0)
    throw new ApiError('VALIDATION_FAILED', { details: { fields: fields.map((one) => ({ ...one })) } });
}

/**
 * Read by a model or by the author only, so they are written in English alone (B-142). Written answers are for a language
 * that no model speaks well enough, so no language has to have them.
 */
const ENGLISH_ONLY = new Set(['persona', 'direction', 'meaning', 'facts', 'rubric', 'answers']);

/** Where a line is, such as "stages.open.nudge". Prepared lines count as one: there may be more in one language. */
function placesIn(value: unknown, path = ''): string[] {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return [path];
  return Object.entries(value).flatMap(([name, inner]) =>
    ENGLISH_ONLY.has(name) ? [] : placesIn(inner, path ? `${path}.${name}` : name),
  );
}

/** The languages in which nothing is missing. Only these can be switched on (screen "Studio: words in each language"). */
export async function readyLanguages(content: ScenarioContent, check: RunCheck): Promise<string[]> {
  const all = Object.keys(content.text);
  const { findings } = await check(content, all);
  const wanted = placesIn(content.text.en);
  return all.filter((language) => {
    const there = new Set(placesIn(content.text[language]));
    const isWrong = findings.some(
      ({ level, place }) =>
        level === 'error' && (place.startsWith(`text.${language}.`) || place.endsWith(`.guardTerms.${language}`)),
    );
    return !isWrong && wanted.every((place) => there.has(place));
  });
}
