import type { Handlers } from '../../http/router.ts';
import type { createRuns } from './runs.ts';

export const copilotRoutes = ({ start, step, stop, list }: ReturnType<typeof createRuns>) =>
  ({
    'copilot.start': ({ session, body, stream }) => start(session, body, (event, data) => stream.send(event, data)),
    'copilot.step': ({ session, params, body, stream }) =>
      step(session, params.id, body, (event, data) => stream.send(event, data)),
    'copilot.stop': ({ session, params, body }) => stop(session, params.id, body),
    'copilot.runs': ({ session, query }) => list(session, query),
  }) satisfies Handlers;
