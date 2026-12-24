import { createHash } from 'node:crypto';
import type { AskConfirmation, Confirmation } from '@caresim/contracts';
import { ROUTES, type RouteEntry } from '@caresim/contracts';
import type { Db } from 'mongodb';
import type { z } from 'zod';
import { now } from '../../clock.ts';
import type { ConfirmationDoc } from '../../data/collections.ts';
import { system } from '../../data/repository.ts';
import type { UseConfirmation } from '../../http/confirmation.ts';
import { ApiError } from '../../http/errors.ts';
import type { Session, SignIn } from '../../http/session.ts';
import { isToken, keyed, newToken } from '../../keyed.ts';

const LASTS = 2 * 60_000; // API 2.4

/** One-time codes for critical actions: the second of the two locks (SDD 14.5, INV-10). */
export function createConfirmations(db: Db, key: string) {
  const codes = system(db, 'confirmations');
  const codeHash = (code: string) => keyed(key, 'confirmation', code);
  // The contents may hold a PIN, and a plain hash of so few digits can be guessed.
  const fingerprint = (bodyHash: string) => keyed(key, 'contents', bodyHash);

  const use: UseConfirmation['use'] = async (session, signIn, { route, path, bytes }, code) => {
    // Removed before it is looked at: of two calls at once, only one finds it.
    const found = isToken(code) ? await codes.findOneAndDelete({ _id: codeHash(code) }) : null;
    const fits =
      found &&
      found.expiresAt > now() &&
      found.userId === session.userId &&
      found.sessionId === signIn.id &&
      found.centreId === session.centreId &&
      found.action === route &&
      found.target === path &&
      found.fingerprint === fingerprint(createHash('sha256').update(bytes).digest('hex'));
    if (!fits) throw new ApiError('CONFIRMATION_INVALID');
  };

  return {
    use,
    async ask(
      { userId, centreId }: Session,
      { id: sessionId }: SignIn,
      { route, path, bodyHash }: z.infer<typeof AskConfirmation>,
    ): Promise<z.infer<typeof Confirmation>> {
      const known: Partial<Record<string, RouteEntry>> = ROUTES;
      if (!known[route]?.critical) {
        const fields = [{ field: 'route', problem: 'not_critical' }];
        throw new ApiError('VALIDATION_FAILED', { details: { fields } });
      }
      const code = newToken();
      const expiresAt = new Date(now().getTime() + LASTS);
      const doc: ConfirmationDoc = {
        _id: codeHash(code),
        userId,
        sessionId,
        ...(centreId === undefined ? {} : { centreId }),
        action: route,
        target: path,
        fingerprint: fingerprint(bodyHash),
        expiresAt,
      };
      await codes.insertOne(doc);
      return { code, expiresAt: expiresAt.toISOString() };
    },
  };
}
