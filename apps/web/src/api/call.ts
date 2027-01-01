import type { AnswerOf, ErrorAnswer, ErrorCode, RequestOf } from '@caresim/contracts';
import { ADDRESSES, type Called } from './addresses.ts';
import { actingHeaders, callBegins, privateWords } from './heard.ts';

/** The API writes a line every 15 seconds while it works (API 5). After three that did not come, nobody is there. */
const LONGEST_SILENCE = 45_000;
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
/** Proves that this is the device a visit is on (API 2.3). It is in no address and in no error. */
export type DeviceKey = { readonly key: string; readonly no: number };
export type Extra = {
  device?: DeviceKey | undefined;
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
  const seconds = Number(res.headers.get('retry-after') ?? Number.NaN);
  const opensAt = Number.isFinite(seconds) ? new Date(Date.now() + seconds * 1000) : undefined;
  return failure(await res.json().catch(() => undefined), requestId, opensAt);
}
function failure(answer: unknown, requestId: string, opensAt?: Date): CallFailed {
  if (typeof answer !== 'object' || answer === null || !('code' in answer) || typeof answer.code !== 'string')
    return new CallFailed('UNREACHABLE', requestId);
  const { code, details } = answer as ErrorAnswer;
  privateWords.learn(details);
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

/** Sends it, and waits for the first of the answer. `alive` begins the wait again, and `over` ends it. */
async function begin<K extends Called>(id: K, sends: Sends<K>, extra: Extra) {
  // Somebody may have left while an earlier try was mended.
  extra.signal?.throwIfAborted();
  const [method] = ADDRESSES[id];
  const { path, body } = written(id, sends);
  const requestId = crypto.randomUUID();
  const headers = new Headers({ 'X-Request-Id': requestId, ...actingHeaders() });
  if (extra.antiForgery !== undefined) headers.set('X-Anti-Forgery', extra.antiForgery);
  if (extra.confirm !== undefined) headers.set('X-Confirm', extra.confirm);
  if (extra.device !== undefined) {
    headers.set('X-Device-Key', extra.device.key);
    headers.set('X-Device-No', String(extra.device.no));
  }
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  // By hand: AbortSignal.any is missing on iPhones before iOS 17.4, and we support 16.4 (SDD 3.2).
  const stop = new AbortController();
  const giveUp = () => stop.abort();
  let patience = setTimeout(giveUp, LONGEST);
  const alive = () => {
    clearTimeout(patience);
    patience = setTimeout(giveUp, LONGEST_SILENCE);
  };
  const over = () => {
    clearTimeout(patience);
    extra.signal?.removeEventListener('abort', giveUp);
  };
  extra.signal?.addEventListener('abort', giveUp, { once: true });
  try {
    const res = await fetch(path, { method, headers, signal: stop.signal, ...(body === undefined ? {} : { body }) });
    clearTimeout(patience);
    return { res, requestId, alive, over };
  } catch {
    over();
    // Taken back by the page itself: whoever did that wants to hear it. Everything else is a connection that failed.
    extra.signal?.throwIfAborted();
    throw new CallFailed('UNREACHABLE', requestId);
  }
}

async function ask<K extends Called>(id: K, sends: Sends<K>, extra: Extra): Promise<AnswerOf<K>> {
  const { res, requestId } = await begin(id, sends, extra);
  if (!res.ok) throw await failed(res, requestId);
  if (res.status === 204) return undefined as AnswerOf<K>;
  const answer: AnswerOf<K> | undefined = await res.json().catch(() => undefined);
  // A page of the hosting service can come with a good status too.
  if (answer === undefined) throw new CallFailed('UNREACHABLE', requestId);
  return answer;
}

/** The routes that answer with a stream (API 5). */
type Follows = Extract<Called, 'attempts.turn'>;
type EventsOf<K extends Follows> = Omit<AnswerOf<K>, 'error'>;
/** One event of a stream. An error is none: it is thrown. */
export type Heard<K extends Follows> = {
  [Name in keyof EventsOf<K>]: { readonly event: Name; readonly data: EventsOf<K>[Name] };
}[keyof EventsOf<K>];
/** With one of these the stream has said all that must be known. */
const LAST = ['reply', 'done'];

/** Calls a route that answers bit by bit, and gives each event as it comes. Cut off before the end: UNREACHABLE. */
export async function follow<K extends Follows>(
  id: K,
  sends: Sends<K>,
  extra: Extra,
  hear: (heard: Heard<K>) => void,
): Promise<void> {
  const ended = callBegins();
  try {
    const { res, requestId, alive, over } = await begin(id, sends, extra);
    try {
      if (!res.ok) throw await failed(res, requestId);
      let isWhole = false;
      for await (const { event, data } of eventsIn(res, alive)) {
        extra.signal?.throwIfAborted();
        if (event === 'error') throw failure(data, requestId);
        privateWords.learn(data);
        // Each event has passed its schema in the API, as the last step before sending.
        hear({ event, data } as Heard<K>);
        isWhole ||= LAST.includes(event);
      }
      extra.signal?.throwIfAborted();
      if (!isWhole) throw new CallFailed('UNREACHABLE', requestId);
    } finally {
      over();
    }
  } finally {
    ended();
  }
}

/** Reads server-sent events. A connection that breaks ends them, like the end itself. */
async function* eventsIn(res: Response, alive: () => void): AsyncGenerator<{ event: string; data: unknown }> {
  const reader = res.body?.pipeThrough(new TextDecoderStream()).getReader();
  if (!reader) return;
  let text = '';
  try {
    for (;;) {
      alive();
      const { done, value } = await reader.read().catch(() => ({ done: true, value: undefined }));
      if (done) return;
      text += value;
      const blocks = text.split('\n\n');
      // The last one is not whole yet.
      text = blocks.pop() ?? '';
      for (const block of blocks) {
        const [, event, data] = /^event: (.*)\ndata: (.*)$/.exec(block) ?? [];
        if (event !== undefined && data !== undefined) yield { event, data: JSON.parse(data) };
      }
    }
  } finally {
    // Whoever stops listening closes the connection too.
    reader.cancel().catch(() => {});
  }
}
