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
  needsAccount,
  type ProviderName,
} from '@caresim/ai';
import type { z } from 'zod';
import { accountFor, keyFor } from './keys.ts';

// Asks a real model for an AI test, with lines that we made up. Every answer is saved, and the same question is never
// asked twice: a day has few free calls. The folder is private/, which git ignores.

const NOBODY: AiSettings['chains'] = { listener: [], patient: [], picker: [], debrief: [], copilot: [], drafter: [] };
const DAY = 24 * 60 * 60 * 1000;
export type AskSettings = {
  readonly folder: string;
  /** Calls in a day for each model of a provider. */
  readonly limits: Readonly<Partial<Record<ProviderName, number>>>;
  /** Milliseconds from one call to the next, because a minute has its limits too. */
  readonly pace?: Readonly<Partial<Record<ProviderName, number>>>;
  /** Cloudflare's neurons in a day, which begins at 00:00 UTC. */
  readonly neurons?: number;
  readonly keyOf?: (provider: ProviderName) => string;
  readonly accountOf?: (provider: ProviderName) => string;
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

/** What a call may have taken that gave no answer: nobody says it then. More than any answer took so far. */
const NOT_SAID = 200;
/** Cloudflare's free day, in a file too. */
function neuronsIn(file: string) {
  const today = () => new Date().toISOString().slice(0, 10);
  const all = () => (read(file) as { day?: string; used?: number } | undefined) ?? {};
  const used = () => (all().day === today() ? (all().used ?? 0) : 0);
  return {
    used,
    add: (more: number) => writeFileSync(file, JSON.stringify({ day: today(), used: used() + more }, null, 2)),
  };
}

/** What a run has used, for each service, model and prompt: a day has a limit of tokens too. `average` is of one answer. */
export function usedIn(calls: readonly CallRecord[]) {
  const groups = Map.groupBy(calls, ({ provider, model, prompt }) => `${provider}:${model}, ${prompt}`);
  return [...groups].map(([of, all]) => {
    const answered = all.filter(({ outcome }) => outcome === 'answered');
    const sum = (some: typeof all) => some.reduce((so, { tokens }) => so + tokens.in + tokens.out, 0);
    const neurons = all.reduce((so, { tokens }) => so + (tokens.neurons ?? 0), 0);
    const others = all.filter(({ outcome }) => outcome !== 'answered').map(({ outcome }) => outcome);
    return {
      ...{ of, calls: all.length, answered: answered.length, tokens: sum(all) },
      ...(answered.length > 0 ? { average: Math.round(sum(answered) / answered.length) } : {}),
      ...(neurons > 0 ? { neurons: Math.round(neurons) } : {}),
      ...(others.length > 0 ? { others: [...new Set(others)] } : {}),
    };
  });
}

export function createAsk({
  folder,
  limits,
  pace = {},
  neurons = 0,
  keyOf = (one) => keyFor(one),
  accountOf = (one) => accountFor(one),
  send,
}: AskSettings) {
  mkdirSync(folder, { recursive: true });
  const calls: CallRecord[] = [];
  const keys: Partial<Record<ProviderName, string>> = {};
  const accounts: Partial<Record<ProviderName, string>> = {};
  const neuronsOfTheDay = neuronsIn(join(folder, 'neurons-of-the-day.json'));
  let free = 0;
  const count = countIn(join(folder, 'calls-of-the-day.json'));
  const openKey = (provider: ProviderName) => {
    keys[provider] ??= keyOf(provider);
    if (needsAccount(provider)) accounts[provider] ??= accountOf(provider);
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
      const isInNeurons = link.provider === 'cloudflare';
      // A call is not stopped half way, so whoever sets the limit leaves room for what is on its way (INV-18).
      if (isInNeurons && neuronsOfTheDay.used() >= neurons) return { ok: false, why: 'used_up', saved: false };
      await new Promise((go) => setTimeout(go, free - Date.now()));
      free = Date.now() + (pace[link.provider] ?? 0);
      openKey(link.provider);
      const settings: AiSettings = {
        chains: { ...NOBODY, [job]: [link] },
        ...{ keys, accounts, limits, forPeople: [] },
      };
      const ai = createAi({
        settings,
        count,
        record: (call) => {
          calls.push(call);
          if (isInNeurons) neuronsOfTheDay.add(call.tokens.neurons ?? NOT_SAID);
        },
        ...(send ? { send } : {}),
      });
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
