import type { ErrorAnswer } from '@caresim/contracts';
import type { Response } from 'express';
import type { z } from 'zod';

/** "A line every 15 seconds", so that nobody between the server and the browser takes the silence for the end (API 5). */
export const KEEP_ALIVE = 15_000;

/** What a route may send, by the name of the event. */
type Shapes = Readonly<Record<string, z.ZodType>>;

export type Stream<E extends Shapes = Shapes> = {
  /** Writes one event. The first one opens the stream; until then an error is an ordinary HTTP answer. */
  send<Name extends keyof E & string>(event: Name, data: z.input<E[Name]>): void;
};
/** For the router and the error handler only. */
export type OpenStream = Stream & { fail(answer: ErrorAnswer): void; end(): void };

/**
 * Server-sent events (API 5). If the browser is gone, nothing is written and nobody is told: the work goes on, and
 * the page asks for its result later.
 */
export function createStream(res: Response, shapes: Shapes, keepAlive = KEEP_ALIVE): OpenStream {
  let timer: NodeJS.Timeout | undefined;
  // At the end, after an error, and when the browser goes away. Asked for now, because it may leave before the first event.
  res.on('close', () => clearInterval(timer));
  const write = (text: string) => {
    if (!res.destroyed && !res.writableEnded) res.write(text);
  };
  const begin = () => {
    if (res.headersSent || res.destroyed) return;
    res.status(200).set({
      'Content-Type': 'text/event-stream; charset=utf-8',
      // "no-transform": whoever squeezes it holds lines back until there are enough of them.
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();
    timer = setInterval(() => write(': keep\n\n'), keepAlive);
  };
  const send = (event: string, data: unknown) => {
    const shape = shapes[event];
    if (!shape) throw new Error(`This route has no event "${event}"`);
    // The last gate, as for every answer: a field the contract does not name fails here, and reaches no browser.
    const checked = shape.parse(data);
    begin();
    write(`event: ${event}\ndata: ${JSON.stringify(checked)}\n\n`);
  };
  const end = () => {
    if (!res.writableEnded) res.end();
  };
  return {
    send,
    end,
    fail(answer) {
      send('error', answer);
      end();
    },
  };
}
