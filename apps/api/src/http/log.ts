import type { CallRecord } from '@caresim/ai';
import type { ErrorCode, RouteId } from '@caresim/contracts';
import { type DestinationStream, pino } from 'pino';
import type { Settings } from '../settings.ts';

type Finished = {
  readonly requestId: string;
  readonly route: RouteId | 'none';
  readonly roles: readonly string[];
  readonly ms: number;
  readonly status: number;
  readonly code?: ErrorCode | undefined;
  readonly cutOff?: boolean;
};

/**
 * Only the place where it happened, never the error's own words: a database error repeats the value it
 * refused, and a mistyped field name is something a person typed.
 */
export function whereItBroke(error: unknown): { name: string; at?: string[] } {
  if (!(error instanceof Error)) return { name: typeof error };
  const { name, message, stack = '' } = error;
  // Without its words in the stack we cannot tell them apart from the places, so nothing is kept.
  const end = stack.indexOf(message);
  if (end < 0) return { name };
  const places = stack.slice(end + message.length).split('\n');
  return { name, at: places.map((line) => line.trim()).filter((line) => line.startsWith('at ')) };
}

/** There is no way to log free text from a request: each kind of line has its own fixed fields (SDD 22). */
export type Log = {
  finished(request: Finished): void;
  broke(where: { readonly requestId?: string; readonly job?: string }, error: unknown): void;
  /** One call to an AI service: which job, whom, how long, and what came of it. Never a word of it (SDD 10.2). */
  asked(call: CallRecord): void;
  /** For fixed sentences about the server itself, never about a request. */
  server(event: string, numbers?: Readonly<Record<string, number>>): void;
};

export function createLog(level: Settings['LOG_LEVEL'], destination?: DestinationStream): Log {
  const logger = pino({ level, base: null }, destination);
  return {
    finished: ({ requestId, route, roles, ms, status, code, cutOff }) =>
      logger.info({ requestId, route, roles, ms, status, code, cutOff }),
    broke: ({ requestId, job }, error) => logger.error({ requestId, job, error: whereItBroke(error) }),
    asked: ({ job, provider, model, prompt, ms, tokens, tried, outcome }) =>
      logger.info({ job, provider, model, prompt, ms, tokens, tried, outcome }, 'An AI service was asked'),
    server: (event, numbers) => logger.info(numbers ?? {}, event),
  };
}
