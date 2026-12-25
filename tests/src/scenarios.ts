import { readdirSync, readFileSync } from 'node:fs';
import { CompleteContent, Id, text } from '@caresim/contracts';
import { z } from 'zod';

// Reads the scenarios of the folder "content". Only for tests.

const CONTENT = new URL('../../content/', import.meta.url);
const read = (path: string): unknown => JSON.parse(readFileSync(new URL(path, CONTENT), 'utf8'));

/** A file in content/scenarios: the scenario itself, and what is said about it. */
const ScenarioFile = z.strictObject({
  about: z.string(),
  /** False until a qualified person has reviewed it (INV-20). */
  clinicallyReviewed: z.boolean(),
  /** The goals in it that are not from the official course. */
  goals: z.array(z.strictObject({ id: Id, text: text(300) })),
  content: CompleteContent,
});
export type ScenarioFile = z.infer<typeof ScenarioFile>;

export const SCENARIOS = readdirSync(new URL('scenarios/', CONTENT)).map((file): [name: string, file: ScenarioFile] => [
  file.replace('.json', ''),
  ScenarioFile.parse(read(`scenarios/${file}`)),
]);

export function scenario(name: string): ScenarioFile {
  const found = SCENARIOS.find(([one]) => one === name)?.[1];
  if (!found) throw new Error(`There is no scenario called "${name}"`);
  return found;
}

const Course = z.object({ units: z.array(z.object({ criteria: z.array(z.object({ id: Id, text: z.string() })) })) });
/** Every official criterion, by its ID. */
export const CRITERIA = new Map(
  Course.parse(read('frameworks/hss-q6002-2.0.json')).units.flatMap((unit) =>
    unit.criteria.map((one) => [one.id, one]),
  ),
);

/** Mr. Joshi's lines, as docs/04c-patient-voice.md has them, section 4.2. */
export const JOSHI_LINES = readFileSync(new URL('../docs/04c-patient-voice.md', CONTENT), 'utf8')
  .split('### 4.2')[1]
  ?.split('\n')
  .filter((row) => /^\| \d+ \|/.test(row))
  .map((row) => {
    const [, , mood = '', hi = '', mr = '', en = ''] = row.split('|').map((cell) => cell.trim());
    return { mood, hi, mr, en };
  });
