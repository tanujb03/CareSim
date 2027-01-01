import { readFileSync } from 'node:fs';
import {
  checkHeard,
  isProvider,
  LISTENER_PROMPT,
  type Link,
  listenerMessages,
  listenerShape,
  PROVIDERS,
} from '@caresim/ai';
import type { ScenarioContent } from '@caresim/contracts';
import { keepProven } from '@caresim/engine';
import type { createAsk } from './ask.ts';
import { LISTENER_EN, type Line } from './sets/listener-en.ts';
import { LISTENER_EN_FRESH } from './sets/listener-en-fresh.ts';

const contents = new Map(
  ['bath', 'tablet', 'floor'].map((name) => {
    const file = new URL(`../../content/scenarios/${name}.json`, import.meta.url);
    return [name, JSON.parse(readFileSync(file, 'utf8')).content as ScenarioContent];
  }),
);
export type Result = { readonly line: Line; readonly found: readonly string[]; readonly unsure: readonly string[] };

export const contentOf = (name: string): ScenarioContent => {
  const content = contents.get(name);
  if (!content) throw new Error(`There is no scenario called ${name}`);
  return content;
};
/** What the trainee sees when the visit begins. */
export const sceneOf = ({ stages, text }: ScenarioContent) => text.en?.stages?.[stages[0]?.id ?? '']?.cue ?? '';
export const eventsOf = ({ events, text }: ScenarioContent) =>
  events.map(({ id, group }) => ({ id, harmful: group === 'unsafe', means: text.en?.events?.[id]?.meaning }));
const isUnsafe = ({ scenario }: Line) => {
  const unsafe = contentOf(scenario).events.filter(({ group }) => group === 'unsafe');
  return (event: string) => unsafe.some(({ id }) => id === event);
};

/** How good it is, over all lines. `may` counts neither for nor against. */
export function score(results: readonly Result[]) {
  const sum = { right: 0, missed: 0, wrong: 0, unsafe: 0, unsafeFound: 0 };
  for (const { line, found } of results) {
    const { hears, may = [] } = line;
    const unsafe = hears.filter(isUnsafe(line));
    sum.right += hears.filter((event) => found.includes(event)).length;
    sum.missed += hears.filter((event) => !found.includes(event)).length;
    sum.wrong += found.filter((event) => !hears.includes(event) && !may.includes(event)).length;
    sum.unsafe += unsafe.length;
    sum.unsafeFound += unsafe.filter((event) => found.includes(event)).length;
  }
  const part = (of: number, all: number) => (all === 0 ? 1 : of / all);
  const [precision, recall] = [part(sum.right, sum.right + sum.wrong), part(sum.right, sum.right + sum.missed)];
  return { ...sum, precision, recall, f1: part(2 * precision * recall, precision + recall) };
}

const SETS: Readonly<Record<string, readonly Line[]>> = {
  own: LISTENER_EN,
  fresh: LISTENER_EN_FRESH.filter(({ unseen }) => !unseen),
  unseen: LISTENER_EN_FRESH.filter(({ unseen }) => unseen),
};

/** "groq:qwen/qwen3.8-27b". Without a word: the one on which prompts are written. */
export function linkFrom(model = 'gemini:gemini-3.5-flash-lite'): Link {
  const [provider, ...name] = model.split(':');
  if (provider === undefined || !isProvider(provider) || name.length === 0)
    throw new Error(`Say <service>:<model>. The services are ${Object.keys(PROVIDERS).join(', ')}`);
  return { provider, model: name.join(':') };
}
/** With its service: the same model at another one is another model, and hears otherwise. */
export const nameOf = ({ provider, model }: Link): string => `${provider}:${model}`;

/** pnpm eval listener [provider:model] [own|fresh|unseen]: labelled lines, one call for each that is not saved yet. */
export async function listener(
  { ask, calls }: ReturnType<typeof createAsk>,
  model?: string,
  set = 'own',
): Promise<void> {
  const lines = SETS[set];
  if (!lines) throw new Error(`Say which lines: ${Object.keys(SETS).join(', ')}`);
  const link = linkFrom(model);
  const results: Result[] = [];
  let failed = 0;
  for (const line of lines) {
    const events = eventsOf(contentOf(line.scenario));
    const messages = await listenerMessages({
      text: line.said,
      language: 'en',
      scene: sceneOf(contentOf(line.scenario)),
      before: [],
      events,
    });
    const answer = await ask({
      job: 'listener',
      link,
      messages,
      shape: listenerShape(events),
      prompt: LISTENER_PROMPT,
    });
    if (!answer.ok) {
      failed += 1;
      if (answer.why === 'used_up' || failed > 5) break; // Its day is over, or it is not well.
      continue;
    }
    const heard = keepProven(line.said, checkHeard(answer.data, events));
    const named = (certainty: string) =>
      heard.flatMap((one) => (one.from === 'words' && one.certainty === certainty ? [one.event] : []));
    results.push({ line, found: named('clear'), unsure: named('uncertain') });
  }
  for (const { line, found, unsure } of results) {
    const missed = line.hears.filter((event) => !found.includes(event));
    const wrong = found.filter((event) => !line.hears.includes(event) && !line.may?.includes(event));
    if (missed.length + wrong.length > 0) console.log(JSON.stringify({ said: line.said, missed, wrong, unsure }));
  }
  const times = calls.map(({ ms }) => ms).sort((a, b) => a - b);
  const outcomes = Object.groupBy(calls, ({ outcome }) => String(outcome));
  console.log({
    ...{
      model: nameOf(link),
      prompt: LISTENER_PROMPT,
      lines: results.length,
      of: lines.length,
      set,
      ...score(results),
    },
    ...{ calls: Object.fromEntries(Object.entries(outcomes).map(([name, all]) => [name, all?.length])) },
    typicalMs: times[Math.floor(times.length / 2)],
    tokens: calls.at(-1)?.tokens,
  });
}
