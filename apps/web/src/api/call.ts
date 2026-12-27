import type { AnswerOf, ErrorAnswer, ErrorCode, RequestOf } from '@caresim/contracts';
import { ADDRESSES, type Called } from './addresses.ts';
import { actingHeaders, callBegins, privateWords } from './heard.ts';

/** Longer than the free server needs to wake up. After this we say that nobody answers. */
const LONGEST = 90_000;

/** A call that did not work. UNREACHABLE: no answer came from the API itself, so there is no code of its own. */
export class CallFailed extends Error {
  readonly code: ErrorCode | 'UNREACHABLE';
  readonly requestId: string;
  readonly details: ErrorAnswer['details'];
  /** When it may be tried again, if the API said so. */
  readonly opensAt: Date | undefined;

  constructor(code: CallFailed['code'], requestId: string, details?: ErrorAnswer['details'], opensAt?: Date) {
    super(code);
    this.code = code;
    this.requestId = requestId;
    this.details = details;
    this.opensAt = opensAt;
  }
}

/** What one call sends. Parts that the route does not have are left out. */
type Parts<R> = { [P in keyof R as R[P] extends undefined ? never : P]: R[P] };
export type Sends<K extends Called> = Parts<RequestOf<K>>;
export type Extra = {
  antiForgery?: string | undefined;
  confirm?: string | undefined;
  signal?: AbortSignal | undefined;
};

function addressOf(path: string, params: object = {}, query: object = {}): string {
  const filled = path.replace(/:(\w+)/g, (_, name: string) => encodeURIComponent(String(Reflect.get(params, name))));
  const given = Object.entries(query).flatMap(([name, value]) => (value === undefined ? [] : [[name, String(value)]]));
  return given.length > 0 ? `${filled}?${new URLSearchParams(given)}` : filled;
}

/** A call just as it is sent: the full address, and the exact text of its contents. A critical one is confirmed with this. */
export function written<K extends Called>(id: K, sends: Sends<K>): { path: string; body: string | undefined } {
  const { params, query, body }: { params?: object; query?: object; body?: unknown } = sends;
  return {
    path: addressOf(ADDRESSES[id][1], params, query),
    body: body === undefined ? undefined : JSON.stringify(body),
  };
}

/** The API's own errors have a code. A page of the hosting service, or no answer at all, has none. */
async function failed(res: Response, requestId: string): Promise<CallFailed> {
  const answer: unknown = await res.json().catch(() => undefined);
  if (typeof answer !== 'object' || answer === null || !('code' in answer) || typeof answer.code !== 'string')
    return new CallFailed('UNREACHABLE', requestId);
  const { code, details } = answer as ErrorAnswer;
  privateWords.learn(details);
  const seconds = Number(res.headers.get('retry-after') ?? Number.NaN);
  const opensAt = Number.isFinite(seconds) ? new Date(Date.now() + seconds * 1000) : undefined;
  return new CallFailed(code, requestId, details, opensAt);
}

/** One call to the API. What it answers has passed the route's schema there, as the last step before sending. */
export async function call<K extends Called>(id: K, sends: Sends<K>, extra: Extra = {}): Promise<AnswerOf<K>> {
  const ended = callBegins();
  try {
    const answer = await ask(id, sends, extra);
    privateWords.learn(answer);
    return answer;
  } finally {
    ended();
  }
}

async function ask<K extends Called>(id: K, sends: Sends<K>, extra: Extra): Promise<AnswerOf<K>> {
  const [method] = ADDRESSES[id];
  const { path, body } = written(id, sends);
  const requestId = crypto.randomUUID();
  const headers = new Headers({ 'X-Request-Id': requestId, ...actingHeaders() });
  if (extra.antiForgery !== undefined) headers.set('X-Anti-Forgery', extra.antiForgery);
  if (extra.confirm !== undefined) headers.set('X-Confirm', extra.confirm);
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  // By hand: AbortSignal.any is missing on iPhones before iOS 17.4, and we support 16.4 (SDD 3.2).
  const stop = new AbortController();
  const giveUp = () => stop.abort();
  const patience = setTimeout(giveUp, LONGEST);
  extra.signal?.addEventListener('abort', giveUp, { once: true });
  let res: Response;
  try {
    res = await fetch(path, { method, headers, signal: stop.signal, ...(body === undefined ? {} : { body }) });
  } catch {
    // Taken back by the page itself: whoever did that wants to hear it. Everything else is a connection that failed.
    extra.signal?.throwIfAborted();
    throw new CallFailed('UNREACHABLE', requestId);
  } finally {
    clearTimeout(patience);
  }
  if (!res.ok) throw await failed(res, requestId);
  if (res.status === 204) return undefined as AnswerOf<K>;
  const answer: AnswerOf<K> | undefined = await res.json().catch(() => undefined);
  // A page of the hosting service can come with a good status too.
  if (answer === undefined) throw new CallFailed('UNREACHABLE', requestId);
  return answer;
}
