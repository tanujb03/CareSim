import type { Purpose, RouteId } from '@caresim/contracts';
import type { Session } from './session.ts';

/** Throws CONSENT_REQUIRED unless this person agrees now, to the words of today. Asked again for every call. */
export type MustConsent = (session: Session, purpose: Purpose) => Promise<void>;

/**
 * Routes that always use something a person must have agreed to. The router asks before it reads what was sent, so
 * nobody who builds such a route can forget it. `attempts.start` and `attempts.move` need one only when the
 * assignment asks for the camera, so those ask for themselves.
 */
export const NEEDS_CONSENT: { readonly [K in RouteId]?: Purpose } = {
  'speech.toText': 'voice',
  'attempts.photo': 'start_photo',
  'me.share': 'share_strengths',
};
