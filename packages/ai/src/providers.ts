import type { z } from 'zod';

// The services that answer in the common chat format, and one call to one of them. Read on 27 December 2026:
// console.groq.com/docs/api-reference, /structured-outputs, /reasoning and /errors, and aistudio.google.com/docs/openai.
// Cloudflare: tried on 1 January 2027, with developers.cloudflare.com/workers-ai.

export type Message = { readonly role: 'system' | 'user' | 'assistant'; readonly content: string };
export type Tokens = {
  readonly in: number;
  readonly out: number;
  readonly cached: number;
  /** Cloudflare's own measure of what an answer took. Its free day is counted in these. */
  readonly neurons?: number;
};

type Provider = {
  /**
   * Whether somebody has read its terms and they allow what people type or say (SDD 10.2): no training with it, and use by
   * real users. The settings choose among those, and can add none.
   */
  readonly forPeople: boolean;
  /** `account`: whose account it is, for a service that wants it in the address. */
  readonly address: string | ((account: string) => string);
  /** What a model needs so that it thinks briefly and keeps its thoughts out of the answer. */
  readonly extras: (model: string, effort: Effort) => Readonly<Record<string, unknown>>;
};
/** How long a model thinks before it answers, if it can think in steps at all. */
export type Effort = 'low' | 'medium';

export const PROVIDERS = {
  groq: {
    forPeople: true,
    address: 'https://api.groq.com/openai/v1/chat/completions',
    extras: (model, effort) =>
      model.startsWith('openai/gpt-oss')
        ? { reasoning_effort: effort, include_reasoning: false }
        : { reasoning_effort: 'none', reasoning_format: 'hidden' },
  },
  // Its free plan may train with what it gets.
  gemini: {
    forPeople: false,
    address: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    extras: (_model, effort) => ({ reasoning_effort: effort }),
  },
  // For our own tests. Nobody has read its terms whole yet.
  cloudflare: {
    forPeople: false,
    address: (account) => `https://api.cloudflare.com/client/v4/accounts/${account}/ai/v1/chat/completions`,
    extras: (model, effort) =>
      model.startsWith('@cf/openai/gpt-oss')
        ? { reasoning_effort: effort }
        : { chat_template_kwargs: { enable_thinking: false } },
  },
} as const satisfies Record<string, Provider>;
export type ProviderName = keyof typeof PROVIDERS;
/** Whether it cannot be asked without the ID of an account. */
export const needsAccount = (name: ProviderName): boolean => typeof PROVIDERS[name].address === 'function';
/** It stands in an address, so nothing else may: with "../" the key would go somewhere else. */
export const isAccount = (text: string | undefined): text is string => /^[0-9a-f]{32}$/.test(text ?? '');
export const isProvider = (name: string): name is ProviderName => Object.hasOwn(PROVIDERS, name);

export type Call = {
  readonly provider: ProviderName;
  readonly model: string;
  readonly key: string;
  readonly account?: string | undefined;
  readonly messages: readonly Message[];
  /** Left out: the answer is one plain value, such as a number. */
  readonly shape?: { readonly name: string; readonly schema: Readonly<Record<string, unknown>> };
  readonly maxTokens: number;
  readonly temperature: number;
  readonly effort?: Effort;
};
/** Why there is no answer. A number is the status of the service. Never what it said: that may repeat our words. */
export type Failure = { readonly ok: false; readonly why: 'unreachable' | number; readonly waitSeconds?: number };
export type Answer = { readonly ok: true; readonly content: unknown; readonly tokens: Tokens };

const numberIn = (value: unknown, ...path: string[]): number => {
  const found = path.reduce<unknown>((at, name) => Reflect.get(Object(at), name), value);
  return typeof found === 'number' && Number.isFinite(found) ? found : 0;
};
/** JSON, or nothing: a model may write anything. */
function parsed(text: unknown): unknown {
  if (typeof text !== 'string') return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

const NO_TOKENS: Tokens = { in: 0, out: 0, cached: 0 };
/** Groq checks the shape itself. Its model answered, only wrongly: no fault of the service. */
const MISSED_SHAPE = 'json_validate_failed';
/** Only the short code of an error. Beside it stands what the model wrote, which may repeat our words. */
async function codeOf(answer: Response): Promise<unknown> {
  const said: unknown = await answer.json().catch(() => undefined);
  return Reflect.get(Object(Reflect.get(Object(said), 'error')), 'code');
}

/** One request to one model. Follows no redirect, because the key must reach nobody else. */
export async function ask(call: Call, signal: AbortSignal, send: typeof fetch): Promise<Answer | Failure> {
  const { address: written, extras }: Provider = PROVIDERS[call.provider];
  if (typeof written !== 'string' && !isAccount(call.account)) return { ok: false, why: 'unreachable' };
  const address = typeof written === 'string' ? written : written(call.account ?? '');
  const body = {
    ...{ model: call.model, messages: call.messages, temperature: call.temperature },
    ...{ max_completion_tokens: call.maxTokens, ...extras(call.model, call.effort ?? 'low') },
    ...(call.shape ? { response_format: { type: 'json_schema', json_schema: { ...call.shape, strict: true } } } : {}),
  };
  try {
    const answer = await send(address, {
      ...{ method: 'POST', redirect: 'error', signal, body: JSON.stringify(body) },
      headers: { authorization: `Bearer ${call.key}`, 'content-type': 'application/json' },
    });
    if (!answer.ok) {
      const wait = Number(answer.headers.get('retry-after'));
      if (answer.status === 400 && (await codeOf(answer)) === MISSED_SHAPE)
        return { ok: true, content: undefined, tokens: NO_TOKENS };
      await answer.body?.cancel().catch(() => undefined);
      return { ok: false, why: answer.status, ...(wait > 0 ? { waitSeconds: wait } : {}) };
    }
    const given: unknown = await answer.json();
    const choices: unknown = Reflect.get(Object(given), 'choices');
    const neurons = numberIn(given, 'usage', 'neurons');
    const message: unknown = Array.isArray(choices) ? Reflect.get(Object(choices[0]), 'message') : undefined;
    return {
      ok: true,
      content: parsed(Reflect.get(Object(message), 'content')),
      tokens: {
        in: numberIn(given, 'usage', 'prompt_tokens'),
        out: numberIn(given, 'usage', 'completion_tokens'),
        cached: numberIn(given, 'usage', 'prompt_tokens_details', 'cached_tokens'),
        ...(neurons > 0 ? { neurons } : {}),
      },
    };
  } catch {
    return { ok: false, why: 'unreachable' };
  }
}

export type Shape<T> = z.ZodType<T>;
