import type { AttemptStart, MoveAttempt } from '@caresim/contracts';
import { now } from '../../clock.ts';
import type { AttemptDoc } from '../../data/collections.ts';
import { scoped, together } from '../../data/repository.ts';
import { createScopes } from '../../data/scope.ts';
import { attemptsThatAre } from '../../data/time.ts';
import { ApiError } from '../../http/errors.ts';
import type { AuditOfCall } from '../../http/router.ts';
import type { Session, SignIn } from '../../http/session.ts';
import { newId } from '../../ids.ts';
import { newToken } from '../../keyed.ts';
import { deviceMoved, hashOfKey, isClaimed, isOpen } from './attempts.ts';
import { createForTrainee } from './for-trainee.ts';
import type { PracticeParts } from './service.ts';
import { mustAllowCamera, SAME_REQUEST } from './start.ts';
import { startView } from './view.ts';

/** Each time, a turn was saved at that very moment. More than this cannot happen by chance. */
const MOST_TRIES = 5;

/**
 * "Continue here" (SDD 9.3). It takes the PIN or password again, so a friend with a second phone cannot do it. From then
 * on the old device can do nothing, and the turn it was working on cannot be saved. If the same browser only opens its
 * closed tab again, that turn is still saved: nobody can undo one that went badly by closing the tab.
 */
export function createMove({ client, db, identity }: Pick<PracticeParts, 'client' | 'db' | 'identity'>) {
  const scopes = createScopes(db);
  const attempts = scoped(db, 'attempts');
  const versions = scoped(db, 'scenarioVersions');
  const turns = scoped(db, 'turns');
  const signals = scoped(db, 'signals');
  const forTrainee = createForTrainee(db);

  /** The caller's own, and still going on. */
  async function openOne(caller: Session, id: string): Promise<AttemptDoc> {
    const doc = await attempts.get(scopes.self(caller), id);
    if (!isOpen(doc)) throw new ApiError('INVALID_STATE', { details: { status: doc.status } });
    return doc;
  }

  /**
   * The answer to the first one was lost, and nothing has happened since: the same key again, and not a second move.
   * Two tabs of one browser share a sign-in, so both can hold this key. The server cannot tell them apart. That only one
   * of them acts is the work of the lock in the browser.
   */
  const isSameRequest = ({ device, n, claim }: AttemptDoc, signIn: SignIn): boolean =>
    device.no > 1 &&
    device.signInId === signIn.id &&
    device.turn === n &&
    // His answer to what the closed tab said may still be on its way. That is nothing this key has done.
    claim?.device !== device.no &&
    now().getTime() - device.since.getTime() < SAME_REQUEST;

  async function begun(caller: Session, doc: AttemptDoc): Promise<AttemptStart> {
    const { content } = await versions.get(scopes.centre(caller), doc.versionId);
    const said = await turns.list(await scopes.attempt(caller, doc._id), { attemptId: doc._id });
    const key = identity.attemptKey(doc._id, doc.device.no, doc.device.chance);
    return startView(doc, content, key, said, await forTrainee(caller, doc, content, said));
  }

  return async function move(
    caller: Session,
    signIn: SignIn,
    id: string,
    { secret, reason }: MoveAttempt,
    audit: AuditOfCall,
  ): Promise<AttemptStart> {
    const mine = scopes.self(caller);
    const before = await openOne(caller, id);
    await identity.proveSecret(caller, signIn, secret);
    await mustAllowCamera(identity, caller, before.camera);
    const scope = await scopes.attempt(caller, id);
    for (let tries = 0; tries < MOST_TRIES; tries++) {
      const doc = await openOne(caller, id);
      if (isSameRequest(doc, signIn)) {
        audit.nothingChanged();
        return begun(caller, doc);
      }
      // Two devices asked at the same time, and the other one has it. A second press moves it here after all.
      if (doc.device.no !== before.device.no) throw deviceMoved(doc);
      const no = doc.device.no + 1;
      // Phones close tabs by themselves, so the same browser is no signal. The sign-in tells, never the reason sent.
      const how = doc.device.signInId === signIn.id ? 'reopened' : 'moved';
      const isUndone = how === 'moved' && isClaimed(doc);
      const chance = newToken();
      const hash = hashOfKey(identity.attemptKey(id, no, chance));
      const moved = await together(client, async (session) => {
        const time = now();
        const saved = await attempts.noteIf(
          mine,
          id,
          {
            $and: [
              { $or: [attemptsThatAre('active'), attemptsThatAre('paused')] },
              // With the claim that was read, so that Activity never says something else than what happened.
              { 'device.no': doc.device.no, n: doc.n, 'claim.token': doc.claim?.token ?? null },
            ],
          },
          { device: { no, hash, chance, signInId: signIn.id, since: time, turn: doc.n }, updatedAt: time },
          { session, without: how === 'moved' ? ['claim'] : [] },
        );
        if (!saved) return undefined;
        // "Signals recorded": device moves in guided visits, all in independent ones, none in free practice (SDD 5.4).
        if (how === 'moved' && saved.mode !== 'free')
          await signals.create(
            scope,
            { _id: newId(), attemptId: id, kind: 'device_move' },
            { count: 1, turn: saved.n, at: time, reason },
            { session },
          );
        const after = { how, reason, device: no, ...(isUndone ? { duringTurn: true } : {}) };
        await audit.record({ target: { kind: 'attempt', id }, after }, { session });
        return saved;
      });
      if (moved) return begun(caller, moved);
    }
    throw new Error('A visit changed again and again while it moved');
  };
}
