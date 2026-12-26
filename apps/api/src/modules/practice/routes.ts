import type { Handlers } from '../../http/router.ts';
import type { Practice } from './service.ts';

export const practiceRoutes = ({ start, attempts, turn }: Practice) =>
  ({
    'attempts.start': ({ session, signIn, body }) => start(session, signIn, body),
    'attempts.list': ({ session, query }) => attempts.list(session, query),
    'attempts.get': ({ session, params, device }) => attempts.get(session, params.id, device),
    'attempts.turn': ({ session, params, device, body, stream }) =>
      turn.take(session, params.id, device, body, {
        accepted: (turnId) => stream.send('accepted', { turnId }),
        cue: (cue) => stream.send('cue', cue),
        reply: (reply) => stream.send('reply', reply),
      }),
    'attempts.savedTurn': ({ session, params, device }) => turn.saved(session, params.id, params.turnId, device),
    'attempts.pause': ({ session, params, device }) => attempts.pause(session, params.id, device),
    'attempts.resume': ({ session, params, device }) => attempts.resume(session, params.id, device),
    'attempts.finish': ({ session, params, device }) => attempts.finish(session, params.id, device),
    'attempts.abandon': ({ session, params, device }) => attempts.abandon(session, params.id, device),
  }) satisfies Handlers;
