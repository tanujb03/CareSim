import type { RouteId } from '@caresim/contracts';
import type { Session, SignIn } from './session.ts';

/** A critical call as it arrived: the full address, and the exact bytes of its contents. */
export type CriticalCall = { readonly route: RouteId; readonly path: string; readonly bytes: Uint8Array };

export type UseConfirmation = {
  /** Uses the code up. Throws unless a person confirmed exactly this call, a moment ago (API 2.4). */
  use(session: Session, signIn: SignIn, call: CriticalCall, code: string): Promise<void>;
};
