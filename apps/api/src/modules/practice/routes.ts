import type { Handlers } from '../../http/router.ts';
import type { Practice } from './service.ts';

export const practiceRoutes = ({ start, move, library, attempts, turn, sharing }: Practice) =>
  ({
    'library.list': ({ session, signIn, query }) => library(session, signIn, query),
    'attempts.start': ({ session, signIn, body }) => start(session, signIn, body),
    'attempts.move': ({ session, signIn, params, body, audit }) => move(session, signIn, params.id, body, audit),
    'attempts.heartbeat': ({ session, params, device }) => attempts.heartbeat(session, params.id, device),
    'attempts.list': ({ session, query }) => attempts.list(session, query),
    'attempts.get': ({ session, signIn, params, device }) => attempts.get(session, params.id, device, signIn),
    'attempts.turn': ({ session, params, device, body, stream }) =>
      turn.take(session, params.id, device, body, {
        accepted: (turnId) => stream.send('accepted', { turnId }),
        cue: (cue) => stream.send('cue', cue),
        reply: (reply) => stream.send('reply', reply),
      }),
    'attempts.savedTurn': ({ session, params, device }) => turn.saved(session, params.id, params.turnId, device),
    'attempts.pause': ({ session, params, body, device }) =>
      body.emergency ? attempts.stop(session, params.id, device) : attempts.pause(session, params.id, device),
    'attempts.resume': ({ session, params, device }) => attempts.resume(session, params.id, device),
    'attempts.finish': ({ session, params, device }) => attempts.finish(session, params.id, device),
    'attempts.abandon': ({ session, params, device }) => attempts.abandon(session, params.id, device),
    'attempts.transcript': ({ session, params }) => attempts.transcript(session, params.id),
    'attempts.share': ({ session, params, audit }) => sharing.share(session, params.id, audit),
    'attempts.unshare': ({ session, params, audit }) => sharing.unshare(session, params.id, audit),
    'attempts.delete': ({ session, params, audit }) => sharing.remove(session, params.id, audit),
  }) satisfies Handlers;
