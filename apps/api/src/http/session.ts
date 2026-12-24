import type { Role } from '@caresim/contracts';
import type { Request } from 'express';

/** Who is calling, as the server knows it. Read from the database, never from the request (API 2.5). */
export type Session = {
  readonly userId: string;
  /** The active centre. Someone who belongs to none, such as the operator, has none. */
  readonly centreId?: string;
  readonly roles: readonly Role[];
  /** Set for a guest: only this visit may see what it creates (INV-22). */
  readonly guestVisit?: string;
};

/** Finds the session of a request, or nothing. Signing in is chapter S1-05. */
export type FindSession = (req: Request) => Promise<Session | undefined>;
