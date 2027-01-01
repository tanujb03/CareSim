import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type AiSettings,
  type Budget,
  type CallRecord,
  type Completed,
  createAi,
  type DayCount,
  type Job,
  type Link,
  type Message,
  type ProviderName,
} from '@caresim/ai';
import type { z } from 'zod';
import { keyFor } from './keys.ts';

// Asks a real model for an AI test, with lines that we made up. Every answer is saved, and the same question is never
// asked twice: a day has few free calls. The folder is private/, which git ignores.

const NOBODY: AiSettings['chains'] = { listener: [], patient: [], debrief: [], copilot: [], drafter: [] };
const DAY = 24 * 60 * 60 * 1000;
export type AskSettings = {
  readonly folder: string;
  /** Calls in a day for each model of a provider. */
  readonly limits: Readonly<Partial<Record<ProviderName, number>>>;
  /** Milliseconds from one call to the next, because a minute has its limits too. */
  readonly pace?: Readonly<Partial<Record<ProviderName, number>>>;
  readonly keyOf?: (provider: ProviderName) => string;
  readonly send?: typeof fetch;
};
type Question<T> = {
  readonly job: Job;
  readonly link: Link;
  readonly messages: readonly Message[];
  readonly shape: z.ZodType<T>;
  /** The version of the prompt. */
  readonly prompt: string;
  readonly temperature?: number;
  readonly maxTokens?: number;
  readonly effort?: 'low' | 'medium';
  /** Asked again on purpose, such as "2": then a saved answer is only one of the same time. */
  readonly again?: string;
  readonly budget?: Budget | undefined;
};
export type Answered<T> = Completed<T> & { readonly saved: boolean };

const read = (file: string): unknown => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined);

/** Counts in a file, so that a second run on the same day goes on where the first one stopped. */
function countIn(file: string): DayCount {
  /** When each call was made. Those of the last 24 hours count, wherever the day of a service begins. */
  const all = () => (read(file) as Record<string, unknown> | undefined) ?? {};
  const callsOf = (model: string): number[] => {
    const found = all()[model];
    return Array.isArray(found) ? found.filter((at) => at > Date.now() - DAY) : [];
  };
  return {
    read: async (model) => callsOf(model).length,
    add: async (model) => {
      const calls = [...callsOf(model), Date.now()];
      writeFileSync(file, JSON.stringify({ ...all(), [model]: calls }, null, 2));
      return calls.length;
    },
  };
}

/** What a run has used, for each model and prompt: a day has a limit of tokens too. `average` is of one answer. */
export function usedIn(calls: readonly CallRecord[]) {
  const groups = Map.groupBy(calls, ({ model, prompt }) => `${model}, ${prompt}`);
  return [...groups].map(([of, all]) => {
    const answered = all.filter(({ outcome }) => outcome === 'answered');
    const sum = (some: typeof all) => some.reduce((so, { tokens }) => so + tokens.in + tokens.out, 0);
    const others = all.filter(({ outcome }) => outcome !== 'answered').map(({ outcome }) => outcome);
    return {
      ...{ of, calls: all.length, answered: answered.length, tokens: sum(all) },
      ...(answered.length > 0 ? { average: Math.round(sum(answered) / answered.length) } : {}),
      ...(others.length > 0 ? { others: [...new Set(others)] } : {}),
    };
  });
}

export function createAsk({ folder, limits, pace = {}, keyOf = (one) => keyFor(one), send }: AskSettings) {
  mkdirSync(folder, { recursive: true });
  const calls: CallRecord[] = [];
  const keys: Partial<Record<ProviderName, string>> = {};
  let free = 0;
  const count = countIn(join(folder, 'calls-of-the-day.json'));
  const openKey = (provider: ProviderName) => {
    keys[provider] ??= keyOf(provider);
  };
  return {
    /** Throws without a key, before anything is asked. */
    openKey,
    /** Every call of this run, without words. */
    calls,
    async ask<T>({ job, link, messages, shape, prompt, again, budget, ...how }: Question<T>): Promise<Answered<T>> {
      const about = JSON.stringify([
        ...[link, messages, prompt],
        ...(Object.keys(how).length > 0 ? [how] : []),
        ...(again === undefined ? [] : [{ again }]),
      ]);
      const file = join(folder, `${createHash('sha256').update(about).digest('hex').slice(0, 24)}.json`);
      const known = shape.safeParse(Reflect.get(Object(read(file)), 'data'));
      if (known.success) return { ok: true, data: known.data, by: link, saved: true };
      await new Promise((go) => setTimeout(go, free - Date.now()));
      free = Date.now() + (pace[link.provider] ?? 0);
      openKey(link.provider);
      const settings: AiSettings = {
        chains: { ...NOBODY, [job]: [link] },
        ...{ keys, limits, forPeople: [] },
      };
      const ai = createAi({ settings, count, record: (call) => void calls.push(call), ...(send ? { send } : {}) });
      const answer = await ai.complete(job, messages, shape, {
        ...{ words: 'made up' as const, prompt, timeout: 30_000 },
        ...how,
        ...(budget ? { budget } : {}),
      });
      if (answer.ok) writeFileSync(file, JSON.stringify({ link, prompt, messages, data: answer.data }, null, 2));
      return { ...answer, saved: false };
    },
  };
}
