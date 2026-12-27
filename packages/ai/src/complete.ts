import { z } from 'zod';
import {
  type Answer,
  ask,
  type Failure,
  type Message,
  type ProviderName,
  type Shape,
  type Tokens,
} from './providers.ts';
import type { AiSettings, Job, Link } from './settings.ts';

const SECOND = 1000;
/** "A provider failing 5 times in a minute is skipped for 2 minutes" (SDD 10.2). */
const FAILS = { times: 5, within: 60 * SECOND, rest: 120 * SECOND };
/** "At 90% it moves to last place." */
const NEARLY = 0.9;
/** "After … two invalid answers", "Retry once, then the next provider" (SDD 10.2, 10.3). */
const TRIES = 2;
/** A model that is over its limit for the minute and does not say how long. */
const PAUSE = 60 * SECOND;

/** What is written down of each call (SDD 10.2). No word of the visit, and nothing that a service said. */
export type CallRecord = {
  readonly job: Job;
  readonly provider: ProviderName;
  readonly model: string;
  /** The version of the prompt. */
  readonly prompt: string;
  readonly ms: number;
  readonly tokens: Tokens;
  /** 1, or 2 when the first answer did not have the right shape. */
  readonly tried: number;
  readonly outcome: 'answered' | 'invalid' | 'timeout' | 'stopped' | Failure['why'];
};

/** Counts the calls of a day, for each model. In the database, so that a restart forgets nothing. */
export type DayCount = {
  /** One more. Gives the number with this one. */
  add(model: string): Promise<number>;
  read(model: string): Promise<number>;
};

export type Parts = {
  readonly settings: AiSettings;
  readonly count: DayCount;
  readonly record: (call: CallRecord) => void;
  /** For tests. */
  readonly send?: typeof fetch;
  readonly time?: () => number;
};

export type Options = {
  /**
   * Whose words are in the messages. A person's go only to providers that may not train with them (SDD 18). There is no
   * value for "not said", so that nobody forgets to think of it.
   */
  readonly words: 'of a person' | 'made up';
  readonly prompt: string;
  readonly signal?: AbortSignal;
  /** For one call, in milliseconds. */
  readonly timeout?: number;
  readonly maxTokens?: number;
  readonly temperature?: number;
};

export type Completed<T> =
  | { readonly ok: true; readonly data: T; readonly by: Link }
  /** `used_up`: no call is left today. `failing`: they were asked, or rest after failing. `none`: there is nobody to ask. */
  | { readonly ok: false; readonly why: 'used_up' | 'failing' | 'stopped' | 'none' };

const NO_TOKENS: Tokens = { in: 0, out: 0, cached: 0 };
const nameOf = ({ provider, model }: Link) => `${provider}:${model}`;

function schemaOf<T>(shape: Shape<T>): Record<string, unknown> {
  const { $schema: _, ...schema } = z.toJSONSchema(shape, { target: 'draft-7' });
  return schema;
}

/** The one way to an AI service, for every job (SDD 10.2). */
export function createAi({ settings, count, record, send = fetch, time = Date.now }: Parts) {
  const failed = new Map<ProviderName, readonly number[]>();
  /** Until when somebody is left alone: a provider that keeps failing, or a model over its limit for the minute. */
  const rests = new Map<string, number>();
  const isResting = (name: string) => (rests.get(name) ?? 0) > time();

  function noteFailure(provider: ProviderName): void {
    const lately = [...(failed.get(provider) ?? []), time()].filter((at) => at > time() - FAILS.within);
    failed.set(provider, lately);
    if (lately.length < FAILS.times) return;
    rests.set(provider, time() + FAILS.rest);
    failed.delete(provider);
  }

  /** Whoever has nearly used up the day comes last, and whoever has used it up is not asked. */
  async function inOrder(links: readonly Link[]): Promise<Link[]> {
    const used = await Promise.all(
      links.map(async (link) => {
        const limit = settings.limits[link.provider] ?? 0;
        return { link, limit, calls: limit > 0 ? await count.read(nameOf(link)) : 0 };
      }),
    );
    const left = used.filter(({ calls, limit }) => calls < limit);
    const isLow = ({ calls, limit }: (typeof used)[number]) => calls >= limit * NEARLY;
    return [...left.filter((one) => !isLow(one)), ...left.filter(isLow)].map(({ link }) => link);
  }

  async function complete<T>(
    job: Job,
    messages: readonly Message[],
    shape: Shape<T>,
    options: Options,
  ): Promise<Completed<T>> {
    const { words, prompt, signal, timeout = 10 * SECOND, maxTokens = 1024, temperature = 0 } = options;
    const allowed = settings.chains[job].filter(
      ({ provider }) => words === 'made up' || settings.forPeople.includes(provider),
    );
    if (allowed.length === 0) return { ok: false, why: 'none' };
    const links = await inOrder(allowed);
    if (links.length === 0) return { ok: false, why: 'used_up' };
    const schema = schemaOf(shape);
    let isUsedUp = true;

    for (const link of links) {
      const { provider, model } = link;
      const key = settings.keys[provider];
      for (let tried = 1; tried <= TRIES; tried++) {
        if (signal?.aborted) return { ok: false, why: 'stopped' };
        if (key === undefined || isResting(provider) || isResting(nameOf(link))) {
          isUsedUp = false;
          break;
        }
        // Counted before it is sent, so that of many at once none goes over the limit (INV-18).
        if ((await count.add(nameOf(link))) > (settings.limits[provider] ?? 0)) break;
        isUsedUp = false;

        const start = time();
        const late = AbortSignal.timeout(timeout);
        const call = { provider, model, key, messages, shape: { name: job, schema }, maxTokens, temperature };
        const answer: Answer | Failure = await ask(call, signal ? AbortSignal.any([signal, late]) : late, send);
        const data = answer.ok ? shape.safeParse(answer.content) : undefined;
        const outcome: CallRecord['outcome'] = answer.ok
          ? data?.success
            ? 'answered'
            : 'invalid'
          : signal?.aborted
            ? 'stopped'
            : late.aborted
              ? 'timeout'
              : answer.why;
        const tokens = answer.ok ? answer.tokens : NO_TOKENS;
        record({ job, provider, model, prompt, ms: time() - start, tokens, tried, outcome });

        if (data?.success) return { ok: true, data: data.data, by: link };
        if (outcome === 'stopped') return { ok: false, why: 'stopped' };
        if (outcome === 'invalid') continue; // Once more, then the next one.
        if (!answer.ok && answer.why === 429) {
          // Over the limit for the minute or the day. That is no fault of the provider's other models.
          rests.set(nameOf(link), time() + (answer.waitSeconds === undefined ? PAUSE : answer.waitSeconds * SECOND));
        } else noteFailure(provider);
        break;
      }
    }
    return { ok: false, why: isUsedUp ? 'used_up' : 'failing' };
  }
  return { complete };
}
export type Ai = ReturnType<typeof createAi>;
